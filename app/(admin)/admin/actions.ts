"use server";

import { revalidatePath } from "next/cache";
import { postReadingContent } from "@/lib/site/post-blocks";
import { automationEmailContent, automationSmsBody } from "@/lib/automation/content";
import { after } from "next/server";
import {
  AdminAccessError,
  AdminSessionUnavailableError,
  getAdminSession,
  requireAdmin,
} from "@/lib/admin/auth";
import { diffTags, recordSubscriberHistory } from "@/lib/admin/contact-statuses";
import { productPlacementKey } from "@/lib/site/product-placement";
import {
  catalogSlug,
  normalizeCatalogLinkMode,
  normalizeCustomLinkUrl,
  uniqueCatalogSlug,
  type CatalogLinkMode,
} from "@/lib/site/share-links";
import {
  serializeContactLinks,
  type SiteContactLink,
} from "@/lib/site/contact-links";
import { productPlacementLabel } from "@/lib/site/cta-placements";
import {
  nextProgramPlacementKey,
  programCardPlacementLabel,
} from "@/lib/site/program-cards";
import { parseStripeIdInput } from "@/lib/stripe/parse-stripe-id";
import { enrichStripePriceFromProduct } from "@/lib/stripe/sync-product";
import {
  getStripeCatalogForAdmin,
  refreshSiteProductFromStripe,
  siteProductRowFromStripeCatalog,
} from "@/lib/admin/stripe-catalog";
import type {
  StripeCatalogItem,
  StripePaymentLinkItem,
} from "@/lib/admin/stripe-product-types";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  sendEmail,
  scheduleEmail,
  lookupEmailJob,
  cancelEmailJob,
  notOpenedRecipientEmails,
  type RecipientRow,
} from "@/lib/worker/email";
import { sendSms, scheduleSms, cancelSmsJob } from "@/lib/worker/sms";
import {
  buildSmsBody,
  checkSmsCompose,
  normalizeTrackedLink,
} from "@/lib/sms/compose-validation";
import { runAutomations } from "@/lib/automation/send";
import { applyEnglishRecipientTag } from "@/i18n/subscriber-locale";
import { ensureSubscriberSegmentKeys } from "@/lib/segments/ensure";
import { fetchAllRows } from "@/lib/admin/stats-shared";
import { importSubscriberBatch } from "@/lib/admin/import-run";
import type { ImportSubscriberRow } from "@/lib/admin/import-subscribers";
import { buildBrandedEmail } from "@/lib/email/compose";
import { getEmailFooterConfig, invalidateEmailFooterCache } from "@/lib/email/footer-config";
import { footerConfigFromRow, normalizeHeaderSize } from "@/lib/email/footer-defaults";
import { resolveSignatureCatalogHrefs } from "@/lib/email/hydrate-signature-links";
import {
  parseSignatureLinks,
  type EmailSignatureLink,
} from "@/lib/email/signature-links";
import { buildEmailBodyForRecipient } from "@/lib/email/build-body";
import {
  campaignCtaRedirectUrl,
  isSafeCtaTarget,
  resolveCtaTarget,
} from "@/lib/email/cta-redirect";
import {
  filterSubscribedEmails,
  unsubscribeLinkForEmail,
} from "@/lib/email/unsubscribe";
import { cancelAutomationScheduledJobs } from "@/lib/automation/cancel";
import {
  syncAutomationDeliveries,
  syncDeliveries,
  type DeliverySyncResult,
} from "@/lib/automation/sync";
import {
  syncCampaignDeliveries,
  getCampaignClickCountsByEmail,
} from "@/lib/campaign/sync-deliveries";
import {
  aggregateJobReports,
  deriveCampaignStatus,
  parseWorkerJobIds,
  persistCampaignSync,
  persistSmsCampaignSync,
} from "@/lib/campaign/worker-sync";
import {
  renderEmailTemplate,
  SAMPLE_TEMPLATE_VARS,
  templateVarsFromSubscriber,
} from "@/lib/automation/template";
import { campaignRecipientMerge } from "@/lib/campaign/merge";
import { fullNameFromParts } from "@/lib/site/health-tags";
import { deriveNewSubscribersOnly } from "@/lib/automation/subscriber-origins";
import {
  normalizeAutomationTrigger,
  formSlugFromSource,
} from "@/lib/automation/triggers";
import {
  parseFormAnswerConditions,
  type FormAnswerCondition,
} from "@/lib/automation/form-conditions";
import {
  getAutomationDeliveries,
  getAutomationStats,
} from "@/lib/admin/automations-data";
import { getAutomationReport } from "@/lib/admin/automation-report-data";
import type { AutomationReport } from "@/lib/admin/automation-report";
import type {
  Automation,
  AutomationChannel,
  AutomationStats,
  SiteCtaPlacement,
  SiteSectionKey,
  SiteProduct,
} from "@/lib/supabase/types";
import { slugify, chunkArray } from "@/lib/utils";
import { remapFunnelBrandSegmentKeys } from "@/lib/integrations/funnel-brand-sync";
import { formatScheduledAt, parseScheduledAt, SCHEDULE_TIMEZONE } from "@/lib/datetime";
import type { AudienceInput, CampaignStatus, EmailHeaderSize, SmsCampaignStatus, Segment, SegmentGroup } from "@/lib/supabase/types";
import { mapWithConcurrency } from "@/lib/util/concurrency";
import { expandAudienceKeys, isDescendantGroup } from "@/lib/segments/hierarchy";
import {
  createImageUploadTicket,
  createPdfUploadTicket,
  type MediaUploadDescriptor,
  type MediaUploadTicket,
} from "@/lib/supabase/media";
import { MEDIA_FOLDERS, type MediaFolder } from "@/lib/media/folders";
import { parseYoutubeVideoId } from "@/lib/youtube";
import {
  getEngagementSummaryForEmails,
  getSubscriberEngagementDetail,
} from "@/lib/admin/engagement";
import type { FormField, FormSettings } from "@/lib/forms/types";
import { normalizeThankYouButton, thankYouButtonError, type ThankYouButton } from "@/lib/site/thank-you-button";
import { getFormPreset } from "@/lib/forms/presets";
import { forceEmailFieldsRequired, emailFieldCount } from "@/lib/forms/required-email";
import { formSlug as normalizeFormSlug } from "@/lib/forms/slug";
import { getFormSubmissions } from "@/lib/admin/forms-data";
import { publicFormInviteUrl } from "@/lib/forms/invite-url";
import { createFormInviteToken } from "@/lib/forms/form-invite-token";
import { invalidateMetaPixelCache } from "@/lib/meta/config";
import { sendMetaEvent } from "@/lib/meta/capi";
import { publicSiteOrigin } from "@/lib/site";
import { ACADEMY_CODES_ENABLED } from "@/lib/academy/product";
import { reportLaunchifyEmailUsage } from "@/lib/integrations/launchify-email-usage";

export type ActionResult = { ok: boolean; message?: string; id?: string; slug?: string };

/**
 * `requireAdmin`, but as a red message instead of a thrown error.
 *
 * A throw out of a Server Action blanks the whole panel through the error
 * boundary, and a session that failed to load used to read as "signed out".
 * Actions that the user triggers by hand should say what went wrong and leave
 * them exactly where they are.
 */
async function guardAction(
  screen?: Parameters<typeof requireAdmin>[0],
  audit?: Parameters<typeof requireAdmin>[1],
): Promise<ActionResult> {
  try {
    await requireAdmin(screen, audit);
    return { ok: true };
  } catch (err) {
    if (err instanceof AdminSessionUnavailableError) {
      return {
        ok: false,
        message:
          "Връзката с базата се разпадна. Опитай пак - не си излязъл от профила.",
      };
    }
    if (err instanceof AdminAccessError) {
      return {
        ok: false,
        message:
          err.message === "UNAUTHORIZED"
            ? "Сесията не можа да се потвърди. Презареди страницата."
            : err.message,
      };
    }
    throw err;
  }
}

function readingMinutes(content: string) {
  const words = postReadingContent(content).trim().split(/\s+/).length;
  return Math.max(1, Math.round(words / 200));
}

// ── Blog ────────────────────────────────────────────────────
export async function savePost(input: {
  id?: string;
  locale: "bg" | "en";
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  cover_image?: string;
  tags?: string;
  seo_title?: string;
  seo_description?: string;
  status: "draft" | "published";
  featured?: boolean;
}): Promise<ActionResult> {
  const guard = await guardAction("blog", { action: "save", summary: "Запази статия" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  const tags = (input.tags || "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  const slug = input.slug ? slugify(input.slug) : slugify(input.title);

  const row = {
    locale: input.locale,
    slug,
    title: input.title,
    excerpt: input.excerpt,
    content: input.content,
    cover_image: input.cover_image || null,
    tags,
    seo_title: input.seo_title || null,
    seo_description: input.seo_description || null,
    reading_minutes: readingMinutes(input.content),
    status: input.status,
    featured: input.featured ?? false,
    published_at:
      input.status === "published" ? new Date().toISOString() : null,
  };

  if (input.id) {
    const { error } = await supabase
      .from("blog_posts")
      .update(row)
      .eq("id", input.id);
    if (error) return { ok: false, message: error.message };
  } else {
    const { data, error } = await supabase
      .from("blog_posts")
      .insert(row)
      .select("id")
      .single();
    if (error) return { ok: false, message: error.message };
    revalidatePath(`/${input.locale}/blog`);
    return { ok: true, id: (data as { id: string }).id };
  }

  revalidatePath(`/${input.locale}/blog`);
  revalidatePath(`/${input.locale}/blog/${slug}`);
  return { ok: true };
}

export async function publishPost(id: string): Promise<ActionResult> {
  const guard = await guardAction("blog", { action: "publish", summary: "Публикува статия" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const { data: row, error: loadError } = await supabase
    .from("blog_posts")
    .select("locale, slug, title")
    .eq("id", id)
    .maybeSingle();

  if (loadError || !row) {
    return { ok: false, message: loadError?.message ?? "Post not found." };
  }

  const post = row as { locale: string; slug: string; title: string };
  if (!post.title?.trim()) {
    return { ok: false, message: "Add a title before publishing." };
  }

  const { error } = await supabase
    .from("blog_posts")
    .update({
      status: "published",
      published_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) return { ok: false, message: error.message };

  revalidatePath(`/${post.locale}/blog`);
  revalidatePath(`/${post.locale}/blog/${post.slug}`);
  revalidatePath("/admin/blog");
  return { ok: true };
}

export async function deletePost(id: string, locale: string): Promise<ActionResult> {
  const guard = await guardAction("blog", { action: "delete", summary: "Изтри статия" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const { error } = await supabase.from("blog_posts").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidatePath(`/${locale}/blog`);
  return { ok: true };
}

// ── Popup ───────────────────────────────────────────────────
export async function savePopup(input: {
  locale: "bg" | "en";
  enabled: boolean;
  title: string;
  message: string;
  cta_label: string;
  success_message: string;
  success_button?: ThankYouButton | null;
  checkout_button?: ThankYouButton | null;
  image_url?: string;
  segment_tag: string;
  delay_seconds: number;
}): Promise<ActionResult> {
  const guard = await guardAction("popup", { action: "save", summary: "Обнови popup" });
  if (!guard.ok) return guard;
  for (const [label, button] of [["След записване", input.success_button], ["След покупка", input.checkout_button]] as const) {
    const buttonError = thankYouButtonError(button);
    if (buttonError) return { ok: false, message: `${label}: ${buttonError}` };
  }
  const supabase = getAdminClient();
  const { error } = await supabase
    .from("popup_config")
    .update({
      enabled: input.enabled,
      title: input.title,
      message: input.message,
      cta_label: input.cta_label,
      success_message: input.success_message,
      success_button: normalizeThankYouButton(input.success_button),
      checkout_button: normalizeThankYouButton(input.checkout_button),
      image_url: input.image_url || null,
      segment_tag: input.segment_tag,
      delay_seconds: input.delay_seconds,
      updated_at: new Date().toISOString(),
    })
    .eq("locale", input.locale);
  if (error) return { ok: false, message: error.message };
  revalidatePath(`/${input.locale}`, "layout");
  return { ok: true };
}

// ── Site contact links ────────────────────────────────────────
export async function saveSiteContactConfig(input: {
  messenger_url: string;
  messenger_enabled: boolean;
  email: string;
  phone: string;
  phone_href: string;
  whatsapp_url: string;
  extra_links?: SiteContactLink[];
}): Promise<ActionResult> {
  const guard = await guardAction("website", { action: "save", summary: "Обнови контакти на сайта" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const { data: existing } = await supabase
    .from("site_contact_config")
    .select("id")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const payload = {
    messenger_url: input.messenger_url.trim(),
    messenger_enabled: input.messenger_enabled,
    email: input.email.trim(),
    phone: input.phone.trim(),
    phone_href: input.phone_href.trim(),
    whatsapp_url: input.whatsapp_url.trim(),
    extra_links: serializeContactLinks(input.extra_links ?? []),
    updated_at: new Date().toISOString(),
  };

  const { error } = existing?.id
    ? await supabase.from("site_contact_config").update(payload).eq("id", existing.id)
    : await supabase.from("site_contact_config").insert(payload);

  if (error) return { ok: false, message: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

// ── Email footer ──────────────────────────────────────────────
export async function saveEmailFooter(input: {
  locale: "bg" | "en";
  signature_enabled: boolean;
  signature_image_url?: string;
  signature_closing: string;
  signature_name: string;
  signature_title: string;
  signature_email: string;
  signature_phone: string;
  signature_links?: EmailSignatureLink[];
  brand_name: string;
  brand_color: string;
  website_url: string;
  footer_email: string;
  footer_phone: string;
  address_line1: string;
  address_line2: string;
  facebook_url?: string;
  youtube_url?: string;
  disclaimer: string;
  preferences_url?: string;
  header_enabled: boolean;
  header_title: string;
  header_tagline: string;
  header_subtitle: string;
  header_image_url?: string;
  header_image_full_width: boolean;
  header_size: EmailHeaderSize;
  header_bg_color: string;
  copyright_enabled: boolean;
}): Promise<ActionResult> {
  const guard = await guardAction("email-footer", { action: "save", summary: "Обнови email подпис" });
  if (!guard.ok) return guard;
  const resolvedLinks = (
    await resolveSignatureCatalogHrefs({
      ...footerConfigFromRow(null, input.locale),
      signature_links: parseSignatureLinks(input.signature_links),
    })
  ).signature_links;
  const supabase = getAdminClient();
  const { error } = await supabase
    .from("email_footer_config")
    .update({
      signature_enabled: input.signature_enabled,
      signature_image_url: input.signature_image_url?.trim() || null,
      signature_closing: input.signature_closing,
      signature_name: input.signature_name,
      signature_title: input.signature_title,
      signature_email: input.signature_email,
      signature_phone: input.signature_phone,
      signature_links: resolvedLinks,
      brand_name: input.brand_name,
      brand_color: input.brand_color || "#2563eb",
      website_url: input.website_url,
      footer_email: input.footer_email,
      footer_phone: input.footer_phone,
      address_line1: input.address_line1,
      address_line2: input.address_line2,
      facebook_url: input.facebook_url?.trim() || null,
      youtube_url: input.youtube_url?.trim() || null,
      disclaimer: input.disclaimer,
      preferences_url: input.preferences_url?.trim() || null,
      header_enabled: input.header_enabled,
      header_title: input.header_title,
      header_tagline: input.header_tagline,
      header_subtitle: input.header_subtitle,
      header_image_url: input.header_image_url?.trim() || null,
      header_image_full_width: input.header_image_full_width,
      header_size: normalizeHeaderSize(input.header_size),
      header_bg_color: input.header_bg_color || "#2D7A47",
      copyright_enabled: input.copyright_enabled,
      updated_at: new Date().toISOString(),
    })
    .eq("locale", input.locale);
  if (error) return { ok: false, message: error.message };
  invalidateEmailFooterCache(input.locale);
  return { ok: true };
}

// ── Automations ───────────────────────────────────────────────
type AutomationInput = {
  name: string;
  channel: "email" | "sms";
  trigger_event: Automation["trigger_event"];
  enabled: boolean;
  segment_keys: string[];
  group_ids: string[];
  audience_logic?: "any" | "all";
  exclude_group_ids?: string[];
  exclude_segment_keys?: string[];
  purchase_product_ids?: string[];
  signup_sources?: string[];
  subscriber_origins?: string[];
  new_subscribers_only: boolean;
  trigger_form_id?: string | null;
  form_answer_conditions?: FormAnswerCondition[];
  after_automation_id?: string | null;
  delay_days?: number;
  delay_minutes?: number;
  send_time?: string;
  send_date?: string | null;
  subject_bg: string;
  html_bg: string;
  subject_en: string;
  html_en: string;
  cta_label_bg: string;
  cta_url_bg: string;
  cta_label_en: string;
  cta_url_en: string;
  attachment_path_bg?: string;
  attachment_filename_bg?: string;
  attachment_path_en?: string;
  attachment_filename_en?: string;
  hero_image_url_bg?: string;
  hero_image_url_en?: string;
  sms_bg: string;
  sms_en: string;
  signature_enabled?: boolean;
  sort_order?: number;
};

function normalizeSendTime(value?: string): string {
  const m = (value ?? "09:00").trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return "09:00";
  const h = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

function normalizeSendDate(value?: string | null): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? trimmed : null;
}

function validatePurchaseAutomation(input: AutomationInput): string | null {
  if (input.trigger_event !== "purchase") return null;
  const ids = input.purchase_product_ids?.filter(Boolean) ?? [];
  if (ids.length === 0) {
    return "При автоматизация „След покупка“ избери поне един продукт или наръчник.";
  }
  return null;
}

function validateSegmentEntryAutomation(input: AutomationInput): string | null {
  if (input.trigger_event !== "segment_entry") return null;
  const hasInclude =
    (input.segment_keys?.filter(Boolean).length ?? 0) > 0 ||
    (input.group_ids?.filter(Boolean).length ?? 0) > 0;
  if (!hasInclude) {
    return "При „Влизане в група“ избери поне една група или сегмент във „Включване“.";
  }
  return null;
}

async function validateFormSubmitAutomation(
  input: AutomationInput,
): Promise<string | null> {
  if (input.trigger_event !== "form_submit") return null;
  const formId = input.trigger_form_id?.trim() || "";
  if (!formId) {
    return "При автоматизация „След форма“ избери форма.";
  }
  const supabase = getAdminClient();
  const { data } = await supabase
    .from("form_templates")
    .select("id, fields")
    .eq("id", formId)
    .maybeSingle();
  if (!data) return "Избраната форма не съществува.";
  const fields = ((data as { fields: FormField[] | null }).fields ?? []) as FormField[];
  if (emailFieldCount(fields) === 0) {
    return "Формата трябва да има задължително поле за имейл, преди да я ползваш като тригер.";
  }
  return null;
}

function validateAutomationContent(
  input: Pick<
    AutomationInput,
    "enabled" | "channel" | "subject_bg" | "subject_en" | "html_bg" | "html_en" | "sms_bg" | "sms_en"
  >,
): string | null {
  if (!input.enabled) return null;
  if (input.channel === "sms") {
    if (!input.sms_bg?.trim() && !input.sms_en?.trim()) {
      return "Включена SMS автоматизация трябва да има текст - иначе не се изпраща и следващите стъпки спират.";
    }
    return null;
  }
  const hasSubject = Boolean(input.subject_bg?.trim() || input.subject_en?.trim());
  const hasBody = Boolean(input.html_bg?.trim() || input.html_en?.trim());
  if (!hasSubject || !hasBody) {
    return "Включена автоматизация трябва да има заглавие (тема) и текст на имейла - иначе не се изпраща и следващите стъпки спират.";
  }
  return null;
}

/**
 * A step placed after itself or after one of its own later steps can never be
 * reached — nothing outside the loop leads into it.
 */
async function validateAutomationChain(
  id: string | null,
  afterId: string | null | undefined,
): Promise<string | null> {
  const parentId = afterId?.trim() || null;
  if (!parentId) return null;
  if (id && parentId === id) return "Стъпката не може да е след самата себе си.";

  const supabase = getAdminClient();
  const { data, error } = await supabase
    .from("automations")
    .select("id, after_automation_id");
  if (error) return `Неуспешна проверка на веригата: ${error.message}`;
  const parentOf = new Map(
    ((data as { id: string; after_automation_id: string | null }[] | null) ?? []).map(
      (row) => [row.id, row.after_automation_id],
    ),
  );
  if (!parentOf.has(parentId)) return "Стъпката, след която е поставена, вече я няма.";
  if (!id) return null;

  const seen = new Set<string>();
  let cur: string | null = parentId;
  while (cur && !seen.has(cur)) {
    if (cur === id) {
      return "Тази стъпка не може да е след своя следваща стъпка - веригата ще се затвори в кръг и няма да тръгне.";
    }
    seen.add(cur);
    cur = parentOf.get(cur) ?? null;
  }
  return null;
}

async function validateAutomationInput(
  input: AutomationInput,
  id: string | null = null,
): Promise<string | null> {
  return (
    validateAutomationContent(input) ||
    validatePurchaseAutomation(input) ||
    validateSegmentEntryAutomation(input) ||
    (await validateFormSubmitAutomation(input)) ||
    (await validateAutomationChain(id, input.after_automation_id))
  );
}

function automationFormPayload(input: AutomationInput) {
  if (input.trigger_event !== "form_submit") {
    return { trigger_form_id: null, form_answer_conditions: [] as FormAnswerCondition[] };
  }
  return {
    trigger_form_id: input.trigger_form_id?.trim() || null,
    form_answer_conditions: parseFormAnswerConditions(input.form_answer_conditions),
  };
}

function automationOriginsPayload(input: AutomationInput) {
  const subscriber_origins = input.subscriber_origins?.filter(Boolean) ?? [];
  return {
    subscriber_origins,
    new_subscribers_only: deriveNewSubscribersOnly(subscriber_origins),
  };
}

/**
 * A chain step switched on (or saved while on) also reaches people who are
 * already part-way through the sequence — otherwise only future signups got it.
 * Runs after the response; the daily cron picks up whatever this run misses.
 */
function catchUpChainStepLater(id: string) {
  after(async () => {
    try {
      const { catchUpAutomationChains } = await import("@/lib/automation/catch-up");
      await catchUpAutomationChains({ automationIds: [id] });
    } catch (err) {
      console.error(`[automation] catch-up ${id}:`, err);
    }
  });
}

export async function createAutomation(
  input: AutomationInput,
): Promise<ActionResult & { id?: string }> {
  const guard = await guardAction("automations", { action: "create", summary: "Създаде автоматизация" });
  if (!guard.ok) return guard;
  const validationErr = await validateAutomationInput(input);
  if (validationErr) return { ok: false, message: validationErr };
  const supabase = getAdminClient();
  const origins = automationOriginsPayload(input);
  const formPayload = automationFormPayload(input);
  const { data, error } = await supabase
    .from("automations")
    .insert({
      ...input,
      ...origins,
      ...formPayload,
      audience_logic: input.audience_logic === "all" ? "all" : "any",
      exclude_group_ids: input.exclude_group_ids ?? [],
      exclude_segment_keys: input.exclude_segment_keys ?? [],
      purchase_product_ids: input.purchase_product_ids ?? [],
      signup_sources: input.signup_sources ?? [],
      after_automation_id: input.after_automation_id || null,
      delay_days: Math.max(0, input.delay_days ?? 0),
      delay_minutes: Math.max(0, input.delay_minutes ?? 0),
      send_time: normalizeSendTime(input.send_time),
      send_date: normalizeSendDate(input.send_date),
      sort_order: input.sort_order ?? 0,
      signature_enabled: input.signature_enabled !== false,
      attachment_path_bg: input.attachment_path_bg?.trim() || null,
      attachment_filename_bg: input.attachment_filename_bg?.trim() || null,
      attachment_path_en: input.attachment_path_en?.trim() || null,
      attachment_filename_en: input.attachment_filename_en?.trim() || null,
      hero_image_url_bg: input.hero_image_url_bg?.trim() || null,
      hero_image_url_en: input.hero_image_url_en?.trim() || null,
    })
    .select("id")
    .single();
  if (error) return { ok: false, message: error.message };
  const createdId = (data as { id: string }).id;
  if (input.enabled && input.after_automation_id) catchUpChainStepLater(createdId);
  revalidatePath("/admin/automations");
  return { ok: true, id: createdId };
}

export async function updateAutomation(
  id: string,
  input: AutomationInput,
): Promise<ActionResult> {
  const guard = await guardAction("automations", { action: "update", summary: "Обнови автоматизация" });
  if (!guard.ok) return guard;
  const validationErr = await validateAutomationInput(input, id);
  if (validationErr) return { ok: false, message: validationErr };
  const supabase = getAdminClient();
  const origins = automationOriginsPayload(input);
  const formPayload = automationFormPayload(input);
  const { error } = await supabase
    .from("automations")
    .update({
      ...input,
      ...origins,
      ...formPayload,
      audience_logic: input.audience_logic === "all" ? "all" : "any",
      exclude_group_ids: input.exclude_group_ids ?? [],
      exclude_segment_keys: input.exclude_segment_keys ?? [],
      purchase_product_ids: input.purchase_product_ids ?? [],
      signup_sources: input.signup_sources ?? [],
      after_automation_id: input.after_automation_id || null,
      delay_days: Math.max(0, input.delay_days ?? 0),
      delay_minutes: Math.max(0, input.delay_minutes ?? 0),
      send_time: normalizeSendTime(input.send_time),
      send_date: normalizeSendDate(input.send_date),
      updated_at: new Date().toISOString(),
      signature_enabled: input.signature_enabled !== false,
      attachment_path_bg: input.attachment_path_bg?.trim() || null,
      attachment_filename_bg: input.attachment_filename_bg?.trim() || null,
      attachment_path_en: input.attachment_path_en?.trim() || null,
      attachment_filename_en: input.attachment_filename_en?.trim() || null,
      hero_image_url_bg: input.hero_image_url_bg?.trim() || null,
      hero_image_url_en: input.hero_image_url_en?.trim() || null,
    })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };
  if (input.enabled && input.after_automation_id) catchUpChainStepLater(id);
  revalidatePath("/admin/automations");
  return { ok: true };
}

/**
 * Copies an automation with all of its content, audience and timing. The copy is
 * always created disabled so nothing goes out before it has been reviewed, and
 * `after_automation_id` decides where in a chain it lands — that is what makes
 * "copy here, paste there" possible without rebuilding the step by hand.
 *
 * A new row cannot cycle the existing tree: nothing points at it yet. Blocking
 * "paste under the original's chain" was wrong and made the usual action
 * (copy a step, paste it later in the same sequence) fail.
 */
export async function duplicateAutomation(
  id: string,
  options?: { after_automation_id?: string | null; name?: string },
): Promise<ActionResult & { id?: string; name?: string }> {
  const guard = await guardAction("automations", { action: "duplicate", summary: "Дублира автоматизация" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  const { data: source, error: readError } = await supabase
    .from("automations")
    .select("*")
    .eq("id", id)
    .single();

  if (readError || !source) {
    return { ok: false, message: readError?.message || "Автоматизацията не е намерена." };
  }

  const original = source as Automation;

  let parent: Automation | null = null;
  if (options && options.after_automation_id) {
    const { data: parentRow } = await supabase
      .from("automations")
      .select("*")
      .eq("id", options.after_automation_id)
      .maybeSingle();
    if (!parentRow) {
      return { ok: false, message: "Стъпката, след която поставяш, вече я няма." };
    }
    parent = parentRow as Automation;
  }

  const after_automation_id =
    options?.after_automation_id === undefined
      ? original.after_automation_id
      : options.after_automation_id || null;

  const trigger_event = parent
    ? normalizeAutomationTrigger(parent.trigger_event)
    : normalizeAutomationTrigger(original.trigger_event);

  const purchase_product_ids =
    trigger_event === "purchase"
      ? (parent?.purchase_product_ids?.filter(Boolean).length
          ? parent.purchase_product_ids
          : original.purchase_product_ids ?? [])
      : original.purchase_product_ids ?? [];

  const { data, error } = await supabase
    .from("automations")
    .insert({
      name: options?.name?.trim() || `${original.name} (копие)`,
      channel: original.channel === "sms" ? "sms" : "email",
      trigger_event,
      enabled: false,
      segment_keys: original.segment_keys ?? [],
      group_ids: original.group_ids ?? [],
      audience_logic: original.audience_logic === "all" ? "all" : "any",
      exclude_group_ids: original.exclude_group_ids ?? [],
      exclude_segment_keys: original.exclude_segment_keys ?? [],
      purchase_product_ids,
      signup_sources: original.signup_sources ?? [],
      subscriber_origins: original.subscriber_origins ?? [],
      new_subscribers_only: original.new_subscribers_only,
      trigger_form_id:
        trigger_event === "form_submit"
          ? parent?.trigger_form_id || original.trigger_form_id || null
          : null,
      form_answer_conditions:
        trigger_event === "form_submit"
          ? parseFormAnswerConditions(
              parent?.form_answer_conditions ?? original.form_answer_conditions,
            )
          : [],
      after_automation_id,
      delay_days: Math.max(0, original.delay_days ?? 0),
      delay_minutes: Math.max(0, original.delay_minutes ?? 0),
      send_time: normalizeSendTime(original.send_time),
      send_date: normalizeSendDate(original.send_date),
      subject_bg: original.subject_bg ?? "",
      html_bg: original.html_bg ?? "",
      subject_en: original.subject_en ?? "",
      html_en: original.html_en ?? "",
      cta_label_bg: original.cta_label_bg ?? "",
      cta_url_bg: original.cta_url_bg ?? "",
      cta_label_en: original.cta_label_en ?? "",
      cta_url_en: original.cta_url_en ?? "",
      attachment_path_bg: original.attachment_path_bg,
      attachment_filename_bg: original.attachment_filename_bg,
      attachment_path_en: original.attachment_path_en,
      attachment_filename_en: original.attachment_filename_en,
      hero_image_url_bg: original.hero_image_url_bg,
      hero_image_url_en: original.hero_image_url_en,
      sms_bg: original.sms_bg ?? "",
      sms_en: original.sms_en ?? "",
      signature_enabled: original.signature_enabled !== false,
      sort_order: (parent?.sort_order ?? original.sort_order ?? 0) + 5,
    })
    .select("id, name")
    .single();

  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/automations");
  const created = data as { id: string; name: string };
  return { ok: true, id: created.id, name: created.name };
}

export async function deleteAutomation(id: string): Promise<ActionResult> {
  const guard = await guardAction("automations", { action: "delete", summary: "Изтри автоматизация" });
  if (!guard.ok) return guard;
  try {
    await cancelAutomationScheduledJobs(id);
  } catch {
    // Still delete the rule even if worker cancel fails.
  }
  const supabase = getAdminClient();
  const { data: doomed } = await supabase
    .from("automations")
    .select("after_automation_id")
    .eq("id", id)
    .maybeSingle();
  const grandparentId =
    (doomed as { after_automation_id: string | null } | null)?.after_automation_id ?? null;

  // Steps after this one move up to its parent. The foreign key alone would
  // turn them into chain starts that fire straight on the trigger.
  const { error: relinkError } = await supabase
    .from("automations")
    .update({ after_automation_id: grandparentId, updated_at: new Date().toISOString() })
    .eq("after_automation_id", id);
  if (relinkError) return { ok: false, message: relinkError.message };

  const { error } = await supabase.from("automations").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };

  // People already past the parent get the moved-up steps from their new parent.
  if (grandparentId) {
    const { data: moved } = await supabase
      .from("automations")
      .select("id")
      .eq("after_automation_id", grandparentId)
      .eq("enabled", true);
    for (const child of (moved as { id: string }[] | null) ?? []) {
      catchUpChainStepLater(child.id);
    }
  }
  revalidatePath("/admin/automations");
  return { ok: true };
}

export async function toggleAutomationEnabled(
  id: string,
  enabled: boolean,
): Promise<ActionResult> {
  const guard = await guardAction("automations", { action: "update", summary: "Превключи автоматизация" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  if (enabled) {
    // Same checks as saving: a step switched on with no text goes nowhere and
    // takes every step after it down with it.
    const { data: row, error: readError } = await supabase
      .from("automations")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (readError || !row) {
      return { ok: false, message: readError?.message || "Автоматизацията не е намерена." };
    }
    const automation = row as Automation;
    const validationErr = await validateAutomationInput(
      {
        ...automation,
        enabled: true,
        attachment_path_bg: automation.attachment_path_bg ?? undefined,
        attachment_filename_bg: automation.attachment_filename_bg ?? undefined,
        attachment_path_en: automation.attachment_path_en ?? undefined,
        attachment_filename_en: automation.attachment_filename_en ?? undefined,
        hero_image_url_bg: automation.hero_image_url_bg ?? undefined,
        hero_image_url_en: automation.hero_image_url_en ?? undefined,
      },
      id,
    );
    if (validationErr) return { ok: false, message: validationErr };
  } else {
    await cancelAutomationScheduledJobs(id);
  }
  const { error } = await supabase
    .from("automations")
    .update({
      enabled,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };
  if (enabled) catchUpChainStepLater(id);
  revalidatePath("/admin/automations");
  return { ok: true };
}

/**
 * Run the daily catch-up now: queue sequence steps people missed and retry
 * failed first emails. Every outcome lands on the delivery rows (report).
 */
export async function runAutomationCatchUpNow(): Promise<ActionResult> {
  const guard = await guardAction("automations", {
    action: "send",
    summary: "Навакса пропуснати стъпки от автоматизации",
  });
  if (!guard.ok) return guard;
  try {
    const { catchUpAutomationChains } = await import("@/lib/automation/catch-up");
    const r = await catchUpAutomationChains({ timeBudgetMs: 50_000 });
    revalidatePath("/admin/automations");
    if (r.notice) return { ok: false, message: r.notice };
    const parts = [
      `проверени ${r.candidates}`,
      `изпратени ${r.sent}`,
      `насрочени ${r.scheduled}`,
      `пропуснати ${r.skipped}`,
    ];
    if (r.failed > 0) parts.push(`неуспешни ${r.failed}`);
    if (r.errors > 0) parts.push(`грешки ${r.errors}`);
    return {
      ok: r.errors === 0 && r.failed === 0,
      message:
        `Наваксване: ${parts.join(" · ")}.` +
        (r.timedOut ? " Не стигна времето - пусни го отново за останалите." : "") +
        (r.skipped > 0 || r.failed > 0 ? " Причините са в отчета на всяка стъпка." : ""),
    };
  } catch (err) {
    return {
      ok: false,
      message: `Наваксването спря: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function diagnoseAutomationsForEmail(
  email: string,
  options?: {
    /** Override subscriber source for what-if (e.g. form:slug, purchase). */
    simulateSource?: string;
    /** Override isNew for what-if (e.g. re-signup of existing email). */
    simulateIsNew?: boolean;
  },
): Promise<
  | {
      ok: true;
      subscriberFound: boolean;
      diagnosis: import("@/lib/automation/run").AutomationDiagnosis;
    }
  | { ok: false; message: string }
> {
  await requireAdmin("automations");
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes("@")) {
    return { ok: false, message: "Въведи валиден имейл." };
  }

  const supabase = getAdminClient();
  const { data: sub } = await supabase
    .from("subscribers")
    .select("id, tags, locale, source, name, phone")
    .eq("email", normalized)
    .maybeSingle();

  const subscriber = sub as {
    id: string;
    tags: string[] | null;
    locale: string | null;
    source: string | null;
    name: string | null;
    phone: string | null;
  } | null;

  const { diagnoseAutomations } = await import("@/lib/automation/run");
  const subscriberFound = Boolean(subscriber);
  const source =
    options?.simulateSource?.trim() ||
    subscriber?.source ||
    "free-menu-banner";
  const isNew =
    options?.simulateIsNew !== undefined
      ? options.simulateIsNew
      : !subscriberFound;

  let formId: string | null = null;
  let formAnswers: Record<string, string | string[] | boolean> | undefined;
  const formSlug = formSlugFromSource(source);
  if (formSlug) {
    const { getFormTemplateBySlug } = await import("@/lib/admin/forms-data");
    const form = await getFormTemplateBySlug(formSlug, { includeDisabled: true });
    formId = form?.id ?? null;
    if (formId) {
      const { data: submission } = await supabase
        .from("form_submissions")
        .select("answers")
        .eq("form_id", formId)
        .eq("email", normalized)
        .order("submitted_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const answers = (submission as { answers?: Record<string, string | string[] | boolean> } | null)
        ?.answers;
      if (answers && typeof answers === "object") formAnswers = answers;
    }
  }

  const diagnosis = await diagnoseAutomations({
    email: normalized,
    name: subscriber?.name ?? null,
    phone: subscriber?.phone ?? null,
    locale: subscriber?.locale === "en" ? "en" : "bg",
    subscriberId: subscriber?.id ?? null,
    tags: subscriber?.tags ?? [],
    priorTags: subscriberFound ? (subscriber?.tags ?? []) : undefined,
    isNew,
    source,
    formId,
    formAnswers,
  });

  return { ok: true, subscriberFound, diagnosis };
}

/**
 * Per-rule counters for the list tab. Reads `automation_deliveries` only — no
 * worker traffic — and is called lazily, so opening the automations screen to
 * edit a rule costs one query on the `automations` table and nothing else.
 */
export async function getAutomationStatsMap(): Promise<
  Record<string, AutomationStats>
> {
  await requireAdmin("automations");
  return getAutomationStats();
}

function deliverySyncMessage(result: DeliverySyncResult): string {
  if (result.total === 0) return "Всичко е актуално - няма нови отваряния за проверка.";
  const left =
    result.remaining > 0 ? ` Остават ${result.remaining} - натисни „Обнови“ пак.` : "";
  return `Проверени ${result.total - result.remaining} получатели, обновени ${result.synced}.${left}`;
}

export async function syncAutomation(id: string): Promise<ActionResult> {
  const guard = await guardAction("automations", { action: "sync", summary: "Синхронизира автоматизация" });
  if (!guard.ok) return guard;
  const result = await syncAutomationDeliveries(id, { force: true, timeBudgetMs: 40_000 });
  return { ok: true, message: deliverySyncMessage(result) };
}

export async function syncAllAutomations(): Promise<ActionResult> {
  const guard = await guardAction("automations", { action: "sync", summary: "Синхронизира всички автоматизации" });
  if (!guard.ok) return guard;
  // One queue over every automation, oldest-checked first — a per-rule loop
  // spent the whole budget on the first big rule and never reached the rest.
  const result = await syncDeliveries(null, { force: true, timeBudgetMs: 40_000 });
  return { ok: true, message: deliverySyncMessage(result) };
}

/**
 * Local data only — answers in one round of queries. Fresh opens come from the
 * worker through `/api/admin/automations/sync`, which the screen calls right
 * after showing this; syncing first used to make the panel wait on hundreds of
 * worker calls and time out with nothing on screen.
 */
export async function getAutomationDeliveriesReport(
  automationId: string,
): Promise<
  { ok: true; report: AutomationReport } | { ok: false; message: string }
> {
  await requireAdmin("automations");

  const { data: row } = await getAdminClient()
    .from("automations")
    .select("channel")
    .eq("id", automationId)
    .maybeSingle();
  const channel = (row as { channel: AutomationChannel } | null)?.channel ?? "email";

  try {
    const report = await getAutomationReport(automationId, channel);
    return { ok: true, report };
  } catch (err) {
    console.error("[automation report]", err instanceof Error ? err.message : err);
    return { ok: false, message: "Статистиката не можа да се зареди." };
  }
}

export async function resendAutomationToNonOpeners(
  automationId: string,
): Promise<ActionResult> {
  const guard = await guardAction("automations", { action: "send", summary: "Препрати автоматизация към неотворили" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  const { data: row } = await supabase
    .from("automations")
    .select("*")
    .eq("id", automationId)
    .maybeSingle();

  const automation = row as Automation | null;
  if (!automation) {
    return { ok: false, message: "Automation not found." };
  }
  if (automation.channel !== "email") {
    return {
      ok: false,
      message: "Resend to non-openers is only available for email automations.",
    };
  }

  // Fresh opens matter here: whoever opened since the last check must not get it again.
  await syncAutomationDeliveries(automationId, { force: true, timeBudgetMs: 30_000 });
  const deliveries = await getAutomationDeliveries(automationId);

  const nonOpeners = deliveries.filter(
    (d) =>
      d.status === "sent" &&
      !d.opened_at &&
      d.recipient_status !== "bounced" &&
      d.recipient_status !== "opened" &&
      d.recipient_status !== "failed" &&
      d.recipient_status !== "complained",
  );

  if (nonOpeners.length === 0) {
    return {
      ok: false,
      message: "Everyone has opened (or bounced) - nobody to resend to.",
    };
  }

  const emails = await filterSubscribedEmails(nonOpeners.map((d) => d.email));
  if (emails.length === 0) {
    return {
      ok: false,
      message: "Everyone has opened (or bounced) - nobody to resend to.",
    };
  }

  // Chunked for the same reason as the filter above, and indexed by e-mail — a
  // linear `find` per recipient was quadratic over a few thousand non-openers.
  const localeByEmail = new Map<string, string>();
  for (const batch of chunkArray(emails, 200)) {
    const { data: subs } = await supabase
      .from("subscribers")
      .select("email, locale, name")
      .in("email", batch);
    for (const sub of (subs as { email: string; locale: string }[] | null) ?? []) {
      localeByEmail.set(sub.email.trim().toLowerCase(), sub.locale);
    }
  }

  const byLocale = new Map<"bg" | "en", string[]>();
  for (const email of emails) {
    const locale = localeByEmail.get(email) === "en" ? "en" : "bg";
    const list = byLocale.get(locale) ?? [];
    list.push(email);
    byLocale.set(locale, list);
  }

  for (const [locale, localeEmails] of byLocale) {
    const content = automationEmailContent(automation, locale);
    if (!content) continue;
    const subjectTpl = content.subject;
    const htmlTpl = content.html;
    const sampleEmail = localeEmails[0] ?? "";
    const subject = renderEmailTemplate(subjectTpl, {
      name: null,
      email: sampleEmail,
    }).slice(0, 250);
    const ctaLabel =
      locale === "en" ? automation.cta_label_en : automation.cta_label_bg;
    const ctaUrl = locale === "en" ? automation.cta_url_en : automation.cta_url_bg;

    await dispatchCampaign({
      subject,
      html: htmlTpl,
      cta_label: ctaLabel,
      cta_url: ctaUrl,
      locale,
      segment_tag: `${automation.name} · resend`,
      target_tags: automation.segment_keys.length
        ? automation.segment_keys
        : null,
      recipients: localeEmails,
      attachment_path:
        locale === "en"
          ? automation.attachment_path_en ?? undefined
          : automation.attachment_path_bg ?? undefined,
      attachment_filename:
        locale === "en"
          ? automation.attachment_filename_en ?? undefined
          : automation.attachment_filename_bg ?? undefined,
      hero_image_url:
        locale === "en"
          ? automation.hero_image_url_en ?? undefined
          : automation.hero_image_url_bg ?? undefined,
      signature_enabled: automation.signature_enabled,
    });
  }

  revalidatePath("/admin/automations");
  revalidatePath("/admin/campaigns");
  return {
    ok: true,
    message: `Resent to ${emails.length} non-opener(s). Track progress under Campaigns.`,
  };
}

// ── Manual "send now" for one automation step ───────────────
export type SendAutomationNowInput = {
  /** emails = typed addresses; audience = groups/segments; all = every subscriber. */
  mode: "emails" | "audience" | "all";
  emails?: string;
  segment_keys?: string[];
  group_ids?: string[];
  /** Only subscribers in this language (audience / all). */
  locale?: "bg" | "en" | "";
  /** Also people who already got (or have queued) this step. */
  resend?: boolean;
  /** Lay out the steps after this one, timed from now. */
  continueChain?: boolean;
  /** Minutes between two recipients; 0 = all now. */
  spacingMinutes?: number;
};

const MANUAL_SEND_MAX_TYPED = 500;
const MANUAL_SEND_CONCURRENCY = 6;
const MANUAL_SEND_BUDGET_MS = 45_000;
const MANUAL_SEND_MAX_SPACING_MINUTES = 60;

type ManualRecipient = {
  id: string | null;
  email: string;
  name: string | null;
  phone: string | null;
  locale: "bg" | "en";
  tags: string[];
  source: string | null;
};

type ManualSubscriberRow = {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  locale: string | null;
  tags: string[] | null;
  source: string | null;
};

function parseTypedEmails(raw: string): { valid: string[]; invalid: string[] } {
  const parts = uniqueNormalized(raw.split(/[\s,;]+/));
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const part of parts) (TEST_EMAIL_RE.test(part) ? valid : invalid).push(part);
  return { valid, invalid };
}

async function loadManualSubscribers(emails: string[]): Promise<Map<string, ManualSubscriberRow>> {
  const supabase = getAdminClient();
  const out = new Map<string, ManualSubscriberRow>();
  for (const batch of chunkArray(emails, 200)) {
    const { data, error } = await supabase
      .from("subscribers")
      .select("id, email, name, phone, locale, tags, source")
      .in("email", batch);
    if (error) throw new Error(error.message);
    for (const row of (data as ManualSubscriberRow[] | null) ?? []) {
      out.set(row.email.trim().toLowerCase(), row);
    }
  }
  return out;
}

/**
 * Who a manual send goes to. Typed addresses are taken as they are — someone
 * not (yet) on the list still gets it, in Bulgarian; an unsubscribed address
 * is skipped at send time. Groups and "all" are subscribed people only.
 */
async function resolveManualRecipients(
  input: SendAutomationNowInput,
): Promise<{ recipients: ManualRecipient[]; invalid: string[]; label: string } | { error: string }> {
  let emails: string[];
  let invalid: string[] = [];
  let label: string;

  if (input.mode === "emails") {
    const parsed = parseTypedEmails(input.emails ?? "");
    if (parsed.valid.length === 0) return { error: "Въведи поне един валиден имейл." };
    if (parsed.valid.length > MANUAL_SEND_MAX_TYPED) {
      return {
        error: `Най-много ${MANUAL_SEND_MAX_TYPED} адреса наведнъж - за повече избери група.`,
      };
    }
    emails = parsed.valid;
    invalid = parsed.invalid;
    label = emails.length === 1 ? emails[0] : `${emails.length} адреса`;
  } else {
    const segmentKeys = input.mode === "audience" ? input.segment_keys ?? [] : [];
    const groupIds = input.mode === "audience" ? input.group_ids ?? [] : [];
    if (input.mode === "audience" && segmentKeys.length === 0 && groupIds.length === 0) {
      return { error: "Избери поне една група или сегмент." };
    }
    const audience = await resolveAudience({
      mode: "segment",
      segment_keys: segmentKeys,
      group_ids: groupIds,
      locale: input.locale || "",
    });
    emails = audience.emails;
    label = input.mode === "all" ? "всички абонати" : audience.label;
  }

  const subscribers = await loadManualSubscribers(emails);
  const recipients = emails.map((email): ManualRecipient => {
    const sub = subscribers.get(email);
    return {
      id: sub?.id ?? null,
      email,
      name: sub?.name ?? null,
      phone: sub?.phone ?? null,
      locale: sub?.locale === "en" ? "en" : "bg",
      tags: sub?.tags ?? [],
      source: sub?.source ?? null,
    };
  });
  return { recipients, invalid, label };
}

async function emailsWithLiveDelivery(automationId: string, emails: string[]): Promise<Set<string>> {
  const supabase = getAdminClient();
  const out = new Set<string>();
  for (const batch of chunkArray(emails, 200)) {
    const { data, error } = await supabase
      .from("automation_deliveries")
      .select("email")
      .eq("automation_id", automationId)
      .in("status", ["sent", "scheduled"])
      .in("email", batch);
    if (error) throw new Error(error.message);
    for (const row of (data as { email: string }[] | null) ?? []) {
      out.add(row.email.trim().toLowerCase());
    }
  }
  return out;
}

/** Either language counts — each falls back to the other. */
function automationHasContent(automation: Automation): boolean {
  return automation.channel === "sms"
    ? Boolean(automationSmsBody(automation, "bg"))
    : Boolean(automationEmailContent(automation, "bg"));
}

async function loadAutomationForManualSend(
  id: string,
): Promise<{ automation: Automation } | { error: string }> {
  const { data, error } = await getAdminClient()
    .from("automations")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) return { error: error.message };
  const automation = data as Automation | null;
  if (!automation) return { error: "Автоматизацията не е намерена." };
  if (!automationHasContent(automation)) {
    return { error: `„${automation.name}“ няма текст - добави го и запази, преди да изпращаш.` };
  }
  return { automation };
}

/** Count for the dialog before anything goes out. */
export async function previewAutomationSendNow(
  automationId: string,
  input: SendAutomationNowInput,
): Promise<
  | { ok: true; total: number; already: number; invalid: string[]; label: string }
  | { ok: false; message: string }
> {
  await requireAdmin("automations");
  const loaded = await loadAutomationForManualSend(automationId);
  if ("error" in loaded) return { ok: false, message: loaded.error };
  try {
    const resolved = await resolveManualRecipients(input);
    if ("error" in resolved) return { ok: false, message: resolved.error };
    const live = await emailsWithLiveDelivery(
      automationId,
      resolved.recipients.map((r) => r.email),
    );
    return {
      ok: true,
      total: resolved.recipients.length,
      already: live.size,
      invalid: resolved.invalid,
      label: resolved.label,
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Send one step right now to whoever is picked — a person, a few typed
 * addresses, groups, or everyone. No trigger, no trigger or audience checks.
 * Every send is a delivery row of the step, so it shows in its report. A big
 * list that runs out of time is finished by pressing again: people who already
 * have the step are left out unless "resend" is on.
 */
export async function sendAutomationNow(
  automationId: string,
  input: SendAutomationNowInput,
): Promise<ActionResult & { remaining?: number }> {
  const guard = await guardAction("automations", {
    action: "send",
    summary: "Ръчно изпращане на автоматизация",
  });
  if (!guard.ok) return guard;

  const { isNotificationWorkerConfigured } = await import("@/lib/worker/config");
  if (!isNotificationWorkerConfigured()) {
    return { ok: false, message: "NOTIFICATION_WORKER_URL / API_KEY не са зададени - нищо не е изпратено." };
  }

  const loaded = await loadAutomationForManualSend(automationId);
  if ("error" in loaded) return { ok: false, message: loaded.error };
  const { automation } = loaded;

  const supabase = getAdminClient();
  let resolved: Awaited<ReturnType<typeof resolveManualRecipients>>;
  let segments: Segment[];
  let groups: SegmentGroup[];
  try {
    const [res, { data: segmentRows, error: segError }, { data: groupRows, error: groupError }] =
      await Promise.all([
        resolveManualRecipients(input),
        supabase.from("segments").select("*"),
        supabase.from("segment_groups").select("*"),
      ]);
    const loadError = segError ?? groupError;
    if (loadError) return { ok: false, message: loadError.message };
    resolved = res;
    segments = (segmentRows as Segment[]) ?? [];
    groups = (groupRows as SegmentGroup[]) ?? [];
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
  if ("error" in resolved) return { ok: false, message: resolved.error };
  if (resolved.recipients.length === 0) {
    return { ok: false, message: "Няма абонати в този избор." };
  }

  const { sendAutomationStepNow } = await import("@/lib/automation/run");
  const counts = { sent: 0, scheduled: 0, already: 0, skipped: 0, failed: 0 };

  // Left out up front, so a paced send gives its time slots only to people
  // who actually get it.
  let targets = resolved.recipients;
  if (!input.resend) {
    try {
      const live = await emailsWithLiveDelivery(automation.id, targets.map((r) => r.email));
      targets = targets.filter((r) => !live.has(r.email));
      counts.already = live.size;
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  const spacingMs =
    Math.min(MANUAL_SEND_MAX_SPACING_MINUTES, Math.max(0, Math.floor(input.spacingMinutes ?? 0))) *
    60_000;
  const startAt = Date.now();
  const deadline = startAt + MANUAL_SEND_BUDGET_MS;
  const queue = targets.map((r, slot) => ({ r, slot }));
  let attempted = 0;
  let lastAt = 0;

  async function worker() {
    while (queue.length > 0 && Date.now() < deadline) {
      const { r, slot } = queue.shift()!;
      attempted += 1;
      const at = startAt + slot * spacingMs;
      lastAt = Math.max(lastAt, at);
      try {
        const outcome = await sendAutomationStepNow(
          automation,
          {
            email: r.email,
            name: r.name,
            phone: r.phone,
            locale: r.locale,
            subscriberId: r.id,
            tags: r.tags,
            isNew: false,
            source: r.source ?? undefined,
          },
          {
            segments,
            groups,
            resend: Boolean(input.resend),
            continueChain: Boolean(input.continueChain),
            sendAt: slot > 0 && spacingMs > 0 ? new Date(at).toISOString() : undefined,
          },
        );
        counts[outcome] += 1;
      } catch (err) {
        counts.failed += 1;
        console.error(`[automation] manual send ${automation.name} ${r.email}:`, err);
      }
    }
  }
  await Promise.all(Array.from({ length: MANUAL_SEND_CONCURRENCY }, worker));

  const remaining = targets.length - attempted;
  const parts = [`изпратени сега ${counts.sent}`];
  if (counts.scheduled > 0) {
    const last = new Intl.DateTimeFormat("bg-BG", {
      timeZone: SCHEDULE_TIMEZONE,
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(lastAt));
    parts.push(
      spacingMs > 0
        ? `насрочени постепенно ${counts.scheduled} (последният ≈ ${last})`
        : `насрочени ${counts.scheduled}`,
    );
  }
  if (counts.already > 0) parts.push(`вече го имат ${counts.already}`);
  if (counts.skipped > 0) parts.push(`пропуснати ${counts.skipped}`);
  if (counts.failed > 0) parts.push(`неуспешни ${counts.failed}`);
  let message = `„${automation.name}“ → ${resolved.label}: ${parts.join(" · ")}.`;
  if (remaining > 0) {
    message += ` Остават ${remaining} - натисни „Изпрати“ пак за останалите${spacingMs > 0 ? " (темпото започва отначало от този момент)" : ""}.`;
  }
  if (counts.skipped > 0 || counts.failed > 0) message += " Причините са в отчета на стъпката.";
  if (resolved.invalid.length > 0) {
    message += ` Невалидни адреси (пропуснати): ${resolved.invalid.slice(0, 5).join(", ")}${resolved.invalid.length > 5 ? "…" : ""}.`;
  }

  revalidatePath("/admin/automations");
  return {
    ok: counts.failed === 0 && (counts.sent + counts.scheduled > 0 || counts.already > 0),
    message,
    remaining,
  };
}

// ── "Didn't receive" list (Statistics) ─────────────────────
export async function getDeliveryIssuesReport(
  period: number,
): Promise<
  | { ok: true; report: import("@/lib/admin/delivery-issues").DeliveryIssuesReport }
  | { ok: false; message: string }
> {
  await requireAdmin(["engagement", "automations"] as const);
  try {
    const { getDeliveryIssues } = await import("@/lib/admin/delivery-issues");
    const { parseStatsPeriod } = await import("@/lib/admin/stats-periods");
    return { ok: true, report: await getDeliveryIssues(parseStatsPeriod(String(period))) };
  } catch (err) {
    console.error("[delivery issues]", err instanceof Error ? err.message : err);
    return { ok: false, message: "Списъкът не можа да се зареди." };
  }
}

/** Hide (or show again) people from the "didn't receive" list of one step. */
export async function setDeliveryIssuesIgnored(input: {
  automationId: string;
  emails: string[];
  ignored: boolean;
}): Promise<ActionResult> {
  const guard = await guardAction(["engagement", "automations"], {
    action: "update",
    summary: input.ignored ? "Игнорира неполучили" : "Върна неполучили",
  });
  if (!guard.ok) return guard;
  const emails = uniqueNormalized(input.emails);
  if (emails.length === 0) return { ok: true };
  const supabase = getAdminClient();
  for (const batch of chunkArray(emails, 200)) {
    const { error } = input.ignored
      ? await supabase.from("delivery_issue_ignores").upsert(
          batch.map((email) => ({ automation_id: input.automationId, email })),
          { onConflict: "automation_id,email", ignoreDuplicates: true },
        )
      : await supabase
          .from("delivery_issue_ignores")
          .delete()
          .eq("automation_id", input.automationId)
          .in("email", batch);
    if (error) return { ok: false, message: error.message };
  }
  revalidatePath("/admin/engagement");
  return { ok: true };
}

// ── Subscribers ─────────────────────────────────────────────
export async function addSubscriber(input: {
  email: string;
  first_name?: string;
  last_name?: string;
  phone?: string;
  locale: "bg" | "en";
  tags?: string[];
}): Promise<ActionResult> {
  const guard = await guardAction("subscribers", { action: "create", summary: "Добави абонат" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const email = input.email.trim().toLowerCase();
  const firstName = input.first_name?.trim() || null;
  const lastName = input.last_name?.trim() || null;
  const name = fullNameFromParts(firstName ?? "", lastName ?? "");
  const locale = input.locale;
  const tags = applyEnglishRecipientTag(
    Array.from(
      new Set([
        "manual",
        ...(input.tags ?? []).map((t) => t.trim()).filter(Boolean),
      ]),
    ),
    locale,
  );
  await ensureSubscriberSegmentKeys(tags);

  const { data: existing } = await supabase
    .from("subscribers")
    .select("id, tags")
    .eq("email", email)
    .maybeSingle();

  const mergedTags = applyEnglishRecipientTag(
    existing
      ? Array.from(new Set([...(existing.tags as string[]), ...tags]))
      : tags,
    locale,
  );

  const { error } = await supabase.from("subscribers").upsert(
    {
      email,
      name,
      first_name: firstName,
      last_name: lastName,
      phone: input.phone || null,
      locale,
      source: "manual",
      tags: mergedTags,
      status: "subscribed",
    },
    { onConflict: "email" },
  );
  if (error) return { ok: false, message: error.message };

  const isNew = !existing;
  const { data: row } = await supabase
    .from("subscribers")
    .select("id")
    .eq("email", email)
    .maybeSingle();

  if (!isNew) {
    const { cancelIneligibleAutomationDeliveriesForSubscriber } = await import(
      "@/lib/automation/cancel"
    );
    await cancelIneligibleAutomationDeliveriesForSubscriber(email, mergedTags);
  }

  try {
    await runAutomations({
      email,
      name,
      phone: input.phone ?? null,
      locale: input.locale,
      subscriberId: (row as { id: string } | null)?.id ?? null,
      tags: mergedTags,
      priorTags: existing ? ((existing.tags as string[]) ?? []) : undefined,
      isNew,
      source: "manual",
    });
  } catch (err) {
    console.error("[addSubscriber] automations:", err);
  }

  revalidatePath("/admin/subscribers");
  return { ok: true };
}

export async function importSubscribers(input: {
  rows: ImportSubscriberRow[];
  mergeSegments?: boolean;
}): Promise<
  ActionResult & {
    created?: number;
    updated?: number;
    failed?: number;
    errors?: string[];
  }
> {
  const guard = await guardAction("subscribers", { action: "import", summary: "Импортира абонати" });
  if (!guard.ok) return guard;

  // Large files go through /api/admin/subscribers/import in batches — a server
  // action body is capped at 1 MB. This path stays for small, in-place imports.
  const result = await importSubscriberBatch(input.rows, {
    mergeSegments: input.mergeSegments !== false,
  });

  revalidatePath("/admin/subscribers");

  const total = result.created + result.updated;
  if (total === 0 && result.failed > 0) {
    return {
      ok: false,
      message: result.message ?? "Import failed.",
      created: result.created,
      updated: result.updated,
      failed: result.failed,
      errors: result.errors,
    };
  }

  return {
    ok: true,
    message: `Imported ${total} subscriber(s): ${result.created} new, ${result.updated} updated${
      result.failed ? `, ${result.failed} failed` : ""
    }.`,
    created: result.created,
    updated: result.updated,
    failed: result.failed,
    errors: result.errors.length ? result.errors : undefined,
  };
}

function normalizeSubscriberTags(tags: string[]): string[] {
  return Array.from(new Set(tags.map((t) => t.trim()).filter(Boolean)));
}

export type SubscriberAutomationPreviewItem = {
  id: string;
  name: string;
  channel: "email" | "sms";
  /** "Веднага", "След 2 дн. · 09:00"… */
  when: string;
  /** Set for a later step that is queued after another step in this list. */
  afterName: string | null;
};

/**
 * What saving these groups would start, without saving or sending anything.
 * Same check as the real run after `updateSubscriber`: only "Влизане в група"
 * automations for groups the person is entering now, plus the steps queued
 * after them. Steps the daily catch-up would send anyway are left out — the
 * admin's choice here does not change them.
 */
export async function previewSubscriberAutomations(input: {
  id: string;
  tags: string[];
}): Promise<
  | { ok: true; automations: SubscriberAutomationPreviewItem[] }
  | { ok: false; message: string }
> {
  const guard = await guardAction("subscribers");
  if (!guard.ok) return { ok: false, message: guard.message ?? "Няма достъп." };

  const supabase = getAdminClient();
  const { data: subRow, error: subError } = await supabase
    .from("subscribers")
    .select("email, tags, status, name, phone, locale")
    .eq("id", input.id)
    .maybeSingle();
  if (subError) return { ok: false, message: subError.message };
  const sub = subRow as {
    email: string;
    tags: string[] | null;
    status: string;
    name: string | null;
    phone: string | null;
    locale: string | null;
  } | null;
  if (!sub) return { ok: false, message: "Абонатът не е намерен." };
  // Saving never starts automations for someone who is unsubscribed.
  if (sub.status === "unsubscribed") return { ok: true, automations: [] };

  const { diagnoseAutomations } = await import("@/lib/automation/run");
  const diagnosis = await diagnoseAutomations({
    email: sub.email,
    name: sub.name,
    phone: sub.phone,
    locale: sub.locale === "en" ? "en" : "bg",
    subscriberId: input.id,
    tags: normalizeSubscriberTags(input.tags),
    priorTags: sub.tags ?? [],
    isNew: false,
    source: "system",
  });
  // Without the worker the real run sends nothing either.
  if (!diagnosis.workerConfigured || diagnosis.unsubscribed) {
    return { ok: true, automations: [] };
  }

  const starting = diagnosis.rules.filter(
    (rule) => rule.wouldSend && (rule.via === "trigger" || rule.via === "after_parent"),
  );
  if (starting.length === 0) return { ok: true, automations: [] };

  const { data: timingRows, error: timingError } = await supabase
    .from("automations")
    .select("id, send_date, send_time, delay_days, delay_minutes, after_automation_id")
    .in(
      "id",
      starting.map((rule) => rule.id),
    );
  if (timingError) return { ok: false, message: timingError.message };

  const { automationScheduleLabel } = await import("@/lib/automation/schedule-label");
  type TimingRow = Parameters<typeof automationScheduleLabel>[0] & { id: string };
  const timingById = new Map(
    ((timingRows as TimingRow[] | null) ?? []).map((row) => [row.id, row]),
  );
  const nameById = new Map(diagnosis.rules.map((rule) => [rule.id, rule.name]));

  return {
    ok: true,
    automations: starting.map((rule) => {
      const timing = timingById.get(rule.id);
      return {
        id: rule.id,
        name: rule.name,
        channel: rule.channel === "sms" ? "sms" : "email",
        when: timing ? automationScheduleLabel(timing) : "",
        afterName:
          rule.via === "after_parent" && rule.afterAutomationId
            ? (nameById.get(rule.afterAutomationId) ?? null)
            : null,
      };
    }),
  };
}

export async function updateSubscriber(input: {
  id: string;
  tags?: string[];
  status?: "subscribed" | "unsubscribed";
  notes?: string;
  first_name?: string;
  last_name?: string;
  /**
   * When tags change: start the "Влизане в група" automations for groups the
   * person enters now. Default true. False only records the groups — no
   * automation mail goes out because of this save.
   */
  startAutomations?: boolean;
}): Promise<
  ActionResult & {
    /**
     * Set when this save ran the automations: what actually went out or was
     * queued, and what failed — read back from the delivery rows, so the admin
     * is told what happened rather than what the preview expected.
     */
    automations?: { started: string[]; failed: string[] };
  }
> {
  const guard = await guardAction("subscribers", { action: "update", summary: "Обнови абонат" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  const { data: existingRow } = await supabase
    .from("subscribers")
    .select("email, tags, status, name, phone, locale")
    .eq("id", input.id)
    .maybeSingle();
  const existing = existingRow as {
    email: string;
    tags: string[] | null;
    status: string;
    name: string | null;
    phone: string | null;
    locale: string | null;
  } | null;

  const patch: Partial<import("@/lib/supabase/types").Subscriber> = {};
  if (input.tags !== undefined) {
    patch.tags = normalizeSubscriberTags(input.tags);
  }
  if (input.status) patch.status = input.status;
  if (input.notes !== undefined) patch.notes = input.notes;
  if (input.first_name !== undefined || input.last_name !== undefined) {
    const firstName = input.first_name?.trim() ?? "";
    const lastName = input.last_name?.trim() ?? "";
    patch.first_name = firstName || null;
    patch.last_name = lastName || null;
    patch.name = fullNameFromParts(firstName, lastName);
  }

  const { error } = await supabase
    .from("subscribers")
    .update(patch)
    .eq("id", input.id);
  if (error) return { ok: false, message: error.message };

  if (patch.tags && existing) {
    const { added, removed } = diffTags(existing.tags ?? [], patch.tags);
    if (added.length > 0 || removed.length > 0) {
      const actor = await getAdminSession().catch(() => null);
      await recordSubscriberHistory([
        {
          subscriber_id: input.id,
          kind: "groups",
          details: { added, removed, startAutomations: input.startAutomations !== false },
          actor_id: actor?.id ?? null,
          actor_name: actor?.displayName || actor?.username || "Админ",
        },
      ]);
    }
  }

  const { data: row } = await supabase
    .from("subscribers")
    .select("email, tags, status")
    .eq("id", input.id)
    .maybeSingle();

  let automations: { started: string[]; failed: string[] } | undefined;
  if (row?.email) {
    if (input.status === "unsubscribed" || row.status === "unsubscribed") {
      const { cancelAllScheduledMailForSubscriber } = await import(
        "@/lib/automation/cancel"
      );
      await cancelAllScheduledMailForSubscriber(row.email as string);
    } else if (input.tags !== undefined) {
      const { cancelIneligibleAutomationDeliveriesForSubscriber } = await import(
        "@/lib/automation/cancel"
      );
      await cancelIneligibleAutomationDeliveriesForSubscriber(
        row.email as string,
        (row.tags as string[]) ?? [],
      );
      if (input.startAutomations !== false) {
        const runStartedAt = new Date().toISOString();
        try {
          await runAutomations({
            email: row.email as string,
            name: patch.name !== undefined ? patch.name : (existing?.name ?? null),
            phone: existing?.phone ?? null,
            locale: existing?.locale === "en" ? "en" : "bg",
            subscriberId: input.id,
            tags: (row.tags as string[]) ?? [],
            priorTags: existing?.tags ?? [],
            isNew: false,
            source: "system",
          });
        } catch (err) {
          console.error("[updateSubscriber] automations:", err);
        }
        automations = await automationsWrittenSince(row.email as string, runStartedAt);
      }
    }
  }

  revalidatePath("/admin/subscribers", "layout");
  return { ok: true, automations };
}

/**
 * Change one person's email: their profile, everything they did under the old
 * one, and every email still queued for them (automations, scheduled
 * campaigns, payment reminders) moves to the new address.
 */
export async function changeSubscriberEmail(input: {
  id: string;
  email: string;
}): Promise<
  ActionResult & {
    changed?: boolean;
    email?: string;
    automations?: number;
    campaigns?: number;
    reminders?: number;
    warnings?: string[];
  }
> {
  const guard = await guardAction("subscribers", {
    action: "update",
    summary: "Смени имейла на абонат",
  });
  if (!guard.ok) return guard;
  if (!input.id) return { ok: false, message: "Липсва човек." };

  const actor = await getAdminSession().catch(() => null);
  const { changeSubscriberEmail: changeEmail } = await import("@/lib/subscribers/change-email");
  const result = await changeEmail({
    subscriberId: input.id,
    newEmail: input.email ?? "",
    actor: {
      id: actor?.id ?? null,
      name: actor?.displayName || actor?.username || "Админ",
    },
  });
  if (!result.ok) return result;

  revalidatePath("/admin/subscribers", "layout");
  return {
    ok: true,
    changed: result.changed,
    email: result.newEmail,
    automations: result.automations,
    campaigns: result.campaigns,
    reminders: result.reminders,
    warnings: result.warnings,
  };
}

/**
 * Automation steps written for this email since `since`: queued or sent, and
 * failed. Every step the run touches writes its delivery row with
 * `sent_at = now`, chain steps included.
 */
async function automationsWrittenSince(
  email: string,
  since: string,
): Promise<{ started: string[]; failed: string[] }> {
  const { data, error } = await getAdminClient()
    .from("automation_deliveries")
    .select("status, automations(name)")
    .eq("email", email.trim().toLowerCase())
    .gte("sent_at", since)
    .in("status", ["sent", "scheduled", "failed"])
    .order("sent_at", { ascending: true });
  if (error) {
    console.error("[updateSubscriber] read deliveries:", error.message);
    return { started: [], failed: [] };
  }
  const rows =
    (data as unknown as
      | { status: string; automations: { name: string } | { name: string }[] | null }[]
      | null) ?? [];
  const nameOf = (r: (typeof rows)[number]) =>
    (Array.isArray(r.automations) ? r.automations[0]?.name : r.automations?.name) ?? "автоматизация";
  return {
    started: rows.filter((r) => r.status !== "failed").map(nameOf),
    failed: rows.filter((r) => r.status === "failed").map(nameOf),
  };
}

export async function deleteSubscriber(id: string): Promise<ActionResult> {
  return deleteSubscribers([id]);
}

export async function deleteSubscribers(
  ids: string[],
): Promise<ActionResult & { deleted?: number }> {
  try {
    const guard = await guardAction("subscribers", {
      action: "delete",
      summary: `Изтри ${ids.length} абонат(а)`,
    });
    if (!guard.ok) return guard;
  } catch (err) {
    const message =
      err instanceof AdminAccessError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Няма достъп за изтриване.";
    return { ok: false, message };
  }

  const { deleteSubscribersByIds } = await import(
    "@/lib/admin/delete-subscribers"
  );
  const result = await deleteSubscribersByIds(ids);
  if (!result.ok) {
    return {
      ok: false,
      message: result.message,
      deleted: result.deleted,
    };
  }

  revalidatePath("/admin/subscribers");
  return { ok: true, deleted: result.deleted };
}

// ── Inactive subscribers ────────────────────────────────────
export type InactiveSubscriber = {
  id: string;
  email: string;
  name: string | null;
  locale: string | null;
  tags: string[] | null;
  created_at: string;
  sent_count: number;
  last_sent_at: string | null;
  last_opened_at: string | null;
};

function inactiveSince(months: number): Date {
  const safe = Math.min(36, Math.max(1, Math.round(months) || 3));
  const since = new Date();
  since.setMonth(since.getMonth() - safe);
  return since;
}

async function loadInactiveSubscribers(
  months: number,
  { strict = false }: { strict?: boolean } = {},
): Promise<InactiveSubscriber[]> {
  const supabase = getAdminClient();
  const since = inactiveSince(months).toISOString();
  // An rpc result is capped at 1000 rows like any other read — page it.
  return fetchAllRows<InactiveSubscriber>(
    (from, to) =>
      supabase
        .rpc("inactive_subscribers", { p_since: since })
        .order("email", { ascending: true })
        .range(from, to),
    { strict },
  );
}

/**
 * Subscribed people who got email in the last `months` but opened and clicked
 * nothing. Opens are only as fresh as the last worker sync.
 */
export async function getInactiveSubscribers(
  months: number,
): Promise<{ ok: true; rows: InactiveSubscriber[] } | { ok: false; message: string }> {
  const guard = await guardAction("subscribers");
  if (!guard.ok) return { ok: false, message: guard.message ?? "Няма достъп." };
  try {
    return { ok: true, rows: await loadInactiveSubscribers(months, { strict: true }) };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Грешка при зареждане." };
  }
}

/**
 * Unsubscribes the chosen people — but only those still inactive for this
 * window when the button is pressed, so someone who opened in the meantime stays.
 */
export async function unsubscribeInactiveSubscribers(input: {
  ids: string[];
  months: number;
}): Promise<ActionResult & { unsubscribed?: number }> {
  const guard = await guardAction("subscribers", {
    action: "update",
    summary: `Отписа ${input.ids.length} неактивни абоната (${input.months} мес.)`,
  });
  if (!guard.ok) return guard;

  const wanted = new Set(input.ids);
  const targets = (await loadInactiveSubscribers(input.months)).filter((r) =>
    wanted.has(r.id),
  );
  if (targets.length === 0) {
    return { ok: false, message: "Няма кого да отпишем - списъкът се е променил." };
  }

  const supabase = getAdminClient();
  let unsubscribed = 0;
  for (const batch of chunkArray(targets, 200)) {
    const { error } = await supabase
      .from("subscribers")
      .update({ status: "unsubscribed" })
      .in(
        "id",
        batch.map((r) => r.id),
      )
      .eq("status", "subscribed");
    if (error) {
      revalidatePath("/admin/subscribers");
      return { ok: false, message: error.message, unsubscribed };
    }
    unsubscribed += batch.length;
  }

  // Anything already queued for them must not go out after the opt-out.
  try {
    const { cancelScheduledMailForEmails } = await import("@/lib/automation/cancel");
    await cancelScheduledMailForEmails(targets.map((r) => r.email));
  } catch (err) {
    console.error("[unsubscribeInactiveSubscribers] cancel:", err);
  }

  revalidatePath("/admin/subscribers");
  return { ok: true, unsubscribed };
}

/** Most ids one call takes; the subscribers table sends bigger selections in parts. */
const UNSUBSCRIBE_MAX_IDS = 1000;

/**
 * Unsubscribes the chosen people by id (the „Отпиши“ button for a selection in
 * the subscribers table). Whatever is already scheduled for them is cancelled,
 * the same as when they unsubscribe from an email. Already unsubscribed ids
 * are skipped.
 */
export async function unsubscribeSubscribers(input: {
  ids: string[];
}): Promise<ActionResult & { unsubscribed?: number }> {
  const ids = [...new Set(input.ids.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0) return { ok: false, message: "Няма избрани хора." };
  if (ids.length > UNSUBSCRIBE_MAX_IDS) {
    return { ok: false, message: `Най-много ${UNSUBSCRIBE_MAX_IDS} души наведнъж.` };
  }

  const guard = await guardAction("subscribers", {
    action: "update",
    summary: `Отписа ${ids.length} абоната`,
  });
  if (!guard.ok) return guard;

  const supabase = getAdminClient();
  const emails: string[] = [];
  let unsubscribed = 0;
  for (const batch of chunkArray(ids, 200)) {
    const { data, error } = await supabase
      .from("subscribers")
      .update({ status: "unsubscribed" })
      .in("id", batch)
      .eq("status", "subscribed")
      .select("email");
    if (error) {
      revalidatePath("/admin/subscribers");
      return { ok: false, message: error.message, unsubscribed };
    }
    const rows = (data as { email: string }[] | null) ?? [];
    unsubscribed += rows.length;
    emails.push(...rows.map((r) => r.email));
  }

  // Anything already queued for them must not go out after the opt-out.
  if (emails.length > 0) {
    try {
      const { cancelScheduledMailForEmails } = await import("@/lib/automation/cancel");
      await cancelScheduledMailForEmails(emails);
    } catch (err) {
      console.error("[unsubscribeSubscribers] cancel:", err);
    }
  }

  revalidatePath("/admin/subscribers");
  return { ok: true, unsubscribed };
}

// ── Segment groups ──────────────────────────────────────────
export async function createSegmentGroup(input: {
  name: string;
  description?: string;
  parent_id?: string | null;
}): Promise<ActionResult> {
  const guard = await guardAction("subscribers", { action: "create", summary: "Създаде сегмент" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const name = input.name.trim();
  if (!name) return { ok: false, message: "Group name is required." };

  const parentId: string | null = input.parent_id?.trim() || null;
  if (parentId) {
    const { data: parent } = await supabase
      .from("segment_groups")
      .select("id")
      .eq("id", parentId)
      .maybeSingle();
    if (!parent) return { ok: false, message: "Parent group not found." };
  }

  const { error } = await supabase.from("segment_groups").insert({
    name,
    description: input.description?.trim() || null,
    parent_id: parentId,
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/admin/subscribers");
  revalidatePath("/admin/campaigns");
  return { ok: true, message: `Group "${name}" created.` };
}

export async function updateSegmentGroup(input: {
  id: string;
  name?: string;
  description?: string | null;
  parent_id?: string | null;
}): Promise<ActionResult> {
  const guard = await guardAction("subscribers", { action: "update", summary: "Обнови сегмент" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  const { data: row } = await supabase
    .from("segment_groups")
    .select("*")
    .eq("id", input.id)
    .maybeSingle();
  const group = row as SegmentGroup | null;
  if (!group) return { ok: false, message: "Group not found." };

  const patch: Partial<Pick<SegmentGroup, "name" | "description" | "parent_id">> = {};
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) return { ok: false, message: "Името на сегмента не може да е празно." };
    patch.name = name;
  }
  if (input.description !== undefined) {
    patch.description = input.description?.trim() || null;
  }
  if (input.parent_id !== undefined) {
    const parentId = input.parent_id?.trim() || null;
    if (parentId === input.id) {
      return { ok: false, message: "A group cannot be its own parent." };
    }
    if (parentId) {
      const { data: allRows } = await supabase.from("segment_groups").select("*");
      const all = (allRows as SegmentGroup[]) ?? [];
      if (!all.some((g) => g.id === parentId)) {
        return { ok: false, message: "Parent group not found." };
      }
      if (isDescendantGroup(parentId, input.id, all)) {
        return { ok: false, message: "Cannot nest a group under its own subgroup." };
      }
    }
    patch.parent_id = parentId;
  }

  if (Object.keys(patch).length === 0) return { ok: true };

  const { error } = await supabase
    .from("segment_groups")
    .update(patch)
    .eq("id", input.id);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/admin/subscribers");
  revalidatePath("/admin/campaigns");
  return { ok: true };
}

export async function deleteSegmentGroup(id: string): Promise<ActionResult> {
  const guard = await guardAction("subscribers", { action: "delete", summary: "Изтри сегмент" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const { error } = await supabase.from("segment_groups").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/admin/subscribers");
  revalidatePath("/admin/campaigns");
  return { ok: true };
}

// ── Segments ────────────────────────────────────────────────
export async function createSegment(input: {
  key: string;
  name: string;
  description?: string;
  group_id?: string | null;
}): Promise<ActionResult> {
  const guard = await guardAction("subscribers", { action: "create", summary: "Създаде група" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const key = slugify(input.key || input.name);
  if (!key || key === "all") {
    return { ok: false, message: "Invalid segment key." };
  }

  const groupId: string | null = input.group_id?.trim() || null;
  if (groupId) {
    const { data: group } = await supabase
      .from("segment_groups")
      .select("id")
      .eq("id", groupId)
      .maybeSingle();
    if (!group) return { ok: false, message: "Group not found." };
  }

  const { error } = await supabase.from("segments").insert({
    key,
    name: input.name.trim(),
    description: input.description?.trim() || null,
    group_id: groupId,
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/admin/subscribers");
  revalidatePath("/admin/campaigns");
  return { ok: true, message: `Segment "${input.name}" created.` };
}

export async function updateSegment(input: {
  id: string;
  name?: string;
  description?: string | null;
  group_id?: string | null;
}): Promise<ActionResult> {
  const guard = await guardAction("subscribers", { action: "update", summary: "Обнови група" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  const { data: row } = await supabase
    .from("segments")
    .select("*")
    .eq("id", input.id)
    .maybeSingle();
  const segment = row as Segment | null;
  if (!segment) return { ok: false, message: "Segment not found." };
  if (segment.key === "all") {
    return { ok: false, message: 'The "all" segment cannot be edited.' };
  }

  const patch: Partial<Pick<Segment, "name" | "description" | "group_id">> = {};
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.description !== undefined) {
    patch.description = input.description?.trim() || null;
  }
  if (input.group_id !== undefined) {
    const groupId = input.group_id?.trim() || null;
    if (groupId) {
      const { data: group } = await supabase
        .from("segment_groups")
        .select("id")
        .eq("id", groupId)
        .maybeSingle();
      if (!group) return { ok: false, message: "Group not found." };
    }
    patch.group_id = groupId;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: true };
  }

  const { error } = await supabase.from("segments").update(patch).eq("id", input.id);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/admin/subscribers");
  revalidatePath("/admin/campaigns");
  return { ok: true };
}

export async function deleteSegment(id: string): Promise<ActionResult> {
  const guard = await guardAction("subscribers", { action: "delete", summary: "Изтри група" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  const { data: row } = await supabase
    .from("segments")
    .select("key")
    .eq("id", id)
    .maybeSingle();

  const segment = row as { key: string } | null;
  if (!segment) return { ok: false, message: "Segment not found." };
  if (segment.key === "all") {
    return { ok: false, message: 'The "all" segment cannot be deleted.' };
  }

  const { error } = await supabase.from("segments").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/admin/subscribers");
  revalidatePath("/admin/campaigns");
  return { ok: true };
}

const MERGE_ERRORS: Record<string, string> = {
  invalid_target: "Не може да се слее в тази група.",
  no_sources: "Избери поне една група, различна от целевата.",
  protected_source: "Групите „all“ и „en“ не се сливат.",
  target_name_required: "Въведи име на новата група.",
  source_not_found: "Някоя от групите вече не съществува. Опресни страницата.",
};

/**
 * Merges groups into one: an existing group (`target_key`) or a new one named
 * `new_name`. People, campaigns, drafts, automations, forms, products and the
 * Launchify sync all move to it, and the merged groups are deleted. Nothing is
 * sent.
 */
export async function mergeSegments(input: {
  source_keys: string[];
  /** Existing group to merge into. Leave empty to create a new one. */
  target_key?: string | null;
  /** Name for the new group, or a new name for `target_key`. */
  new_name?: string | null;
  /** Segment the new group is filed under; default: that of the first merged group. */
  group_id?: string | null;
}): Promise<ActionResult & { target_key?: string; people?: number }> {
  const guard = await guardAction("subscribers", {
    action: "update",
    summary: "Сля групи",
    entityType: "segment",
  });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  const sources = [...new Set((input.source_keys ?? []).map((k) => k.trim()).filter(Boolean))];
  const newName = input.new_name?.trim() || null;
  let target = input.target_key?.trim() || "";

  if (!target) {
    if (!newName) return { ok: false, message: MERGE_ERRORS.target_name_required };
    const base = slugify(newName);
    if (!base || base === "all") return { ok: false, message: "Невалидно име на групата." };
    // A merged group's own key is reused, so "merge into this one, renamed" just works.
    target = base;
    if (!sources.includes(base)) {
      const { data } = await supabase.from("segments").select("key").like("key", `${base}%`);
      const taken = new Set(((data as { key: string }[] | null) ?? []).map((r) => r.key));
      for (let n = 2; taken.has(target); n += 1) target = `${base}-${n}`;
    }
  }

  if (sources.filter((k) => k !== target).length === 0) {
    return { ok: false, message: MERGE_ERRORS.no_sources };
  }

  const { data, error } = await supabase.rpc("merge_segments", {
    p_sources: sources,
    p_target: target,
    p_target_name: newName,
    p_target_group_id: input.group_id?.trim() || null,
  });
  if (error) {
    const code = Object.keys(MERGE_ERRORS).find((c) => error.message.includes(c));
    return { ok: false, message: code ? MERGE_ERRORS[code] : error.message };
  }

  const result = (data ?? {}) as { merged?: string[]; moved?: Record<string, number> };
  const merged = result.merged ?? sources.filter((k) => k !== target);

  let warning = "";
  try {
    await remapFunnelBrandSegmentKeys(merged, target);
  } catch (err) {
    console.error("[mergeSegments] launchify settings:", err);
    warning = " Настройките на Launchify не се обновиха - провери ги в „Връзки“.";
  }

  for (const path of [
    "/admin/subscribers",
    "/admin/campaigns",
    "/admin/automations",
    "/admin/forms",
    "/admin/website",
  ]) {
    revalidatePath(path);
  }

  const people = result.moved?.subscribers ?? 0;
  return {
    ok: true,
    target_key: target,
    people,
    message: `Слети ${merged.length} групи. ${people} души са в общата група.${warning}`,
  };
}

// ── Audience targeting ──────────────────────────────────────
type ResolvedAudience = {
  emails: string[];
  phones: string[];
  label: string;
  segment_tag: string;
  target_tags: string[] | null;
};

function uniqueNormalized(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim().toLowerCase()).filter(Boolean))];
}

type AudienceRow = { email: string; phone: string | null };

/**
 * Every subscribed recipient matching the filter.
 *
 * PostgREST caps a single response at 1000 rows, so a plain `select()` here
 * silently addressed only the first thousand people — campaigns and SMS blasts
 * reached a fraction of the list and the preview under-reported it. Paging with
 * a unique `email` sort keeps the page boundaries stable; `created_at` is not
 * unique (a bulk import writes one timestamp for the whole batch) and would let
 * rows repeat or vanish between pages.
 */
async function loadAudienceRows(
  locale: "bg" | "en" | undefined,
  overlapTags: string[] | null,
): Promise<AudienceRow[]> {
  const supabase = getAdminClient();
  return fetchAllRows<AudienceRow>(
    (from, to) => {
      let q = supabase
        .from("subscribers")
        .select("email, phone")
        .eq("status", "subscribed")
        .order("email", { ascending: true })
        .range(from, to);
      if (locale) q = q.eq("locale", locale);
      if (overlapTags) q = q.overlaps("tags", overlapTags);
      return q;
    },
    { pageSize: 1000, maxPages: 200 },
  );
}

async function resolveAudience(input: AudienceInput): Promise<ResolvedAudience> {
  const included = await resolveIncludedAudience(input);
  return applyAudienceExclusions(input, included);
}

/**
 * Drops everyone in an excluded segment or group (groups expand to their
 * segments and nested subgroups) from the included audience. The excluded
 * people are looked up across every language and matched by both email and
 * phone, so nobody excluded slips through on another locale or on a phone
 * number shared with a second subscriber record.
 */
async function applyAudienceExclusions(
  input: AudienceInput,
  audience: ResolvedAudience,
): Promise<ResolvedAudience> {
  const segmentKeys = (input.exclude_segment_keys ?? [])
    .map((k) => k.trim())
    .filter((k) => k && k !== "all");
  const groupIds = (input.exclude_group_ids ?? []).map((id) => id.trim()).filter(Boolean);
  if (segmentKeys.length === 0 && groupIds.length === 0) return audience;

  const supabase = getAdminClient();
  const [{ data: segmentRows }, { data: groupRows }] = await Promise.all([
    supabase.from("segments").select("*"),
    supabase.from("segment_groups").select("*"),
  ]);
  const allSegments = (segmentRows as Segment[]) ?? [];
  const allGroups = (groupRows as SegmentGroup[]) ?? [];

  const nameByKey = new Map(allSegments.map((s) => [s.key, s.name]));
  const nameByGroupId = new Map(allGroups.map((g) => [g.id, g.name]));
  const names = [
    ...groupIds.map((id) => nameByGroupId.get(id) ?? id),
    ...segmentKeys.map((k) => nameByKey.get(k) ?? k),
  ];
  const label = `${audience.label} · без: ${names.join(", ")}`;

  const keys = expandAudienceKeys(segmentKeys, groupIds, allGroups, allSegments);
  // An excluded group with no segments in it holds nobody.
  if (keys.length === 0) return { ...audience, label };

  const excludedRows = await loadAudienceRows(undefined, keys);
  const excludedEmails = new Set(uniqueNormalized(excludedRows.map((r) => r.email)));
  const excludedPhones = new Set(uniqueNormalized(excludedRows.map((r) => r.phone || "")));

  return {
    emails: audience.emails.filter((email) => !excludedEmails.has(email)),
    phones: audience.phones.filter((phone) => !excludedPhones.has(phone)),
    label,
    segment_tag: `${audience.segment_tag} · без:${keys.join(",")}`,
    target_tags: audience.target_tags,
  };
}

async function resolveIncludedAudience(input: AudienceInput): Promise<ResolvedAudience> {
  const supabase = getAdminClient();
  const locale = input.locale || undefined;

  if (input.mode === "tags") {
    const tags = (input.tags ?? []).map((t) => t.trim()).filter(Boolean);
    if (tags.length === 0) {
      return {
        emails: [],
        phones: [],
        label: "tags: (none)",
        segment_tag: "tags:",
        target_tags: [],
      };
    }
    const rows = await loadAudienceRows(locale, tags);
    return {
      emails: uniqueNormalized(rows.map((r) => r.email)),
      phones: uniqueNormalized(rows.map((r) => r.phone || "")),
      label: `tags: ${tags.join(", ")}`,
      segment_tag: `tags:${tags.join(",")}`,
      target_tags: tags,
    };
  }

  const segmentKeys = (input.segment_keys ?? []).map((k) => k.trim()).filter(Boolean);
  const groupIds = (input.group_ids ?? []).map((id) => id.trim()).filter(Boolean);
  const hasSelection = segmentKeys.length > 0 || groupIds.length > 0;

  if (!hasSelection && (input.segment_key || "all") === "all") {
    const rows = await loadAudienceRows(locale, null);
    return {
      emails: uniqueNormalized(rows.map((r) => r.email)),
      phones: uniqueNormalized(rows.map((r) => r.phone || "")),
      label: "all",
      segment_tag: "all",
      target_tags: null,
    };
  }

  const [{ data: segmentRows }, { data: groupRows }] = await Promise.all([
    supabase.from("segments").select("*"),
    supabase.from("segment_groups").select("*"),
  ]);
  const allSegments = (segmentRows as Segment[]) ?? [];
  const allGroups = (groupRows as SegmentGroup[]) ?? [];
  const filtered = expandAudienceKeys(segmentKeys, groupIds, allGroups, allSegments);
  if (filtered.length === 0) {
    return {
      emails: [],
      phones: [],
      label: "segments: (none)",
      segment_tag: "segments:",
      target_tags: [],
    };
  }

  const nameByKey = new Map(allSegments.map((s) => [s.key, s.name]));
  const nameByGroupId = new Map(allGroups.map((g) => [g.id, g.name]));
  const labelParts = [
    ...groupIds.map((id) => nameByGroupId.get(id) ?? id),
    ...segmentKeys.map((k) => nameByKey.get(k) ?? k),
  ];
  const includesGroups = groupIds.length > 0;

  const rows = await loadAudienceRows(locale, filtered);
  return {
    emails: uniqueNormalized(rows.map((r) => r.email)),
    phones: uniqueNormalized(rows.map((r) => r.phone || "")),
    label: `segments: ${labelParts.join(", ")}${includesGroups ? " (вкл. сегменти)" : ""}`,
    segment_tag: `segments:${filtered.join(",")}`,
    target_tags: filtered,
  };
}

export async function previewAudience(
  input: AudienceInput,
): Promise<{ ok: true; emails: number; phones: number; label: string } | { ok: false; message: string }> {
  await requireAdmin(["campaigns", "automations"] as const);
  const audience = await resolveAudience(input);
  return {
    ok: true,
    emails: audience.emails.length,
    phones: audience.phones.length,
    label: audience.label,
  };
}


// ── Email campaigns ─────────────────────────────────────────

type CampaignInsert = {
  subject: string;
  html: string;
  cta_label?: string;
  cta_url?: string;
  locale: "bg" | "en" | null;
  segment_tag: string;
  target_tags: string[] | null;
  recipients: string[];
  scheduledAt?: string;
  parentCampaignId?: string;
  attachment_path?: string;
  attachment_filename?: string;
  hero_image_url?: string;
  signature_enabled?: boolean;
};

/** Core sender: create the worker job, then persist a campaign row with the
 *  REAL status + counts returned by the worker (no more hardcoded "sent"). */
async function dispatchCampaign(input: CampaignInsert): Promise<ActionResult> {
  const supabase = getAdminClient();
  const emails = [
    ...new Set(input.recipients.map((value) => value.trim().toLowerCase()).filter(Boolean)),
  ];
  const total = emails.length;

  if (total === 0) {
    return { ok: false, message: "No recipients match this segment." };
  }

  const ctaLabel = input.cta_label?.trim() ?? "";
  const ctaUrl = input.cta_url?.trim() ?? "";

  if (ctaUrl && !isSafeCtaTarget(ctaUrl)) {
    return { ok: false, message: "Invalid button link." };
  }

  const initialStatus: CampaignStatus = input.scheduledAt ? "scheduled" : "queued";
  let scheduledAtIso: string | null = null;
  if (input.scheduledAt) {
    scheduledAtIso = parseScheduledAt(input.scheduledAt);
    if (!scheduledAtIso) {
      return { ok: false, message: "Invalid schedule time." };
    }
  }

  const { data: draft, error: draftError } = await supabase
    .from("email_campaigns")
    .insert({
      subject: input.subject,
      html: input.html,
      cta_label: ctaLabel,
      cta_url: ctaUrl,
      locale: input.locale,
      segment_tag: input.segment_tag,
      target_tags: input.target_tags,
      recipients_count: total,
      total_count: total,
      status: initialStatus,
      scheduled_at: scheduledAtIso,
      parent_campaign_id: input.parentCampaignId || null,
      attachment_path: input.attachment_path?.trim() || null,
      attachment_filename: input.attachment_filename?.trim() || null,
      hero_image_url: input.hero_image_url?.trim() || null,
      signature_enabled: input.signature_enabled !== false,
    })
    .select("id")
    .single();

  if (draftError || !draft) {
    return { ok: false, message: draftError?.message ?? "Could not create campaign." };
  }

  const campaignId = (draft as { id: string }).id;
  const mailLocale = input.locale === "en" ? "en" : "bg";
  const footerConfig = await getEmailFooterConfig(mailLocale);

  type MergeSub = {
    id: string;
    email: string;
    name: string | null;
    first_name: string | null;
    last_name: string | null;
    phone: string | null;
  };
  const { data: subs } = await supabase
    .from("subscribers")
    .select("id, email, name, first_name, last_name, phone")
    .in("email", emails.slice(0, 300));
  const subByEmail = new Map(
    ((subs as MergeSub[] | null) ?? []).map((s) => [s.email.toLowerCase(), s]),
  );
  for (let i = 300; i < emails.length; i += 300) {
    const { data } = await supabase
      .from("subscribers")
      .select("id, email, name, first_name, last_name, phone")
      .in("email", emails.slice(i, i + 300));
    for (const row of (data as MergeSub[] | null) ?? []) {
      subByEmail.set(row.email.toLowerCase(), row);
    }
  }

  try {
    const { bodyHtml, attachments } = await buildEmailBodyForRecipient({
      html: input.html,
      locale: mailLocale,
      email: "{{email}}",
      subscriberId: "{{sid}}",
      attachmentPath: input.attachment_path,
      attachmentFilename: input.attachment_filename,
    });
    const wrappedHtml = await buildBrandedEmail({
      bodyHtml,
      locale: mailLocale,
      cta:
        ctaLabel && ctaUrl
          ? { label: ctaLabel, href: campaignCtaRedirectUrl(campaignId, "{{email}}", "{{sid}}") }
          : null,
      unsubscribeHref: "{{unsubscribe_url}}",
      footerConfig,
      heroImageUrl: input.hero_image_url,
      includeSignature: input.signature_enabled !== false,
    });
    const merge: Record<string, Record<string, string>> = {};
    for (const email of emails) {
      const sub = subByEmail.get(email);
      merge[email] = campaignRecipientMerge(sub, email, mailLocale);
    }

    const payloadBase = {
      subject: input.subject,
      html: wrappedHtml,
      attachments,
    };
    const jobIds: string[] = [];
    let sent = 0;
    let failed = 0;
    const workerStatuses: string[] = [];

    try {
      const key = `camp-${campaignId}`;
      let res;
      try {
        res = scheduledAtIso
          ? await scheduleEmail({
              ...payloadBase,
              recipients: emails,
              sendAt: scheduledAtIso,
              idempotencyKey: key,
              merge,
            })
          : await sendEmail({
              ...payloadBase,
              recipients: emails,
              idempotencyKey: key,
              merge,
            });
      } catch (error) {
        const recovered = await lookupEmailJob(key);
        if (!recovered?.jobId) throw error;
        res = recovered;
      }
      const status = res.status || (scheduledAtIso ? "pending" : "sent");
      workerStatuses.push(status);
      if (!res.jobId) {
        failed += emails.length;
      } else {
        jobIds.push(res.jobId);
        if (!scheduledAtIso && status !== "pending" && status !== "processing") {
          sent += res.sent ?? 0;
          failed += res.failed ?? 0;
        }
        const deliveryStatus: "scheduled" | "sent" | "failed" =
          scheduledAtIso || status === "pending" || status === "processing"
            ? "scheduled"
            : status === "failed" || ((res.failed ?? 0) > 0 && (res.sent ?? 0) === 0)
              ? "failed"
              : "sent";
        for (let i = 0; i < emails.length; i += 500) {
          const slice = emails.slice(i, i + 500);
          const { error: deliveryError } = await supabase.from("campaign_deliveries").insert(
            slice.map((email) => ({
              campaign_id: campaignId,
              email,
              subscriber_id: subByEmail.get(email)?.id ?? null,
              worker_job_id: res.jobId,
              status: deliveryStatus,
            })),
          );
          if (deliveryError) {
            console.error("[campaign_deliveries] insert:", deliveryError.message);
          }
        }
      }
    } catch {
      failed += emails.length;
      workerStatuses.push("failed");
    }

    const workerStatus = workerStatuses.some((s) => s === "processing")
      ? "processing"
      : workerStatuses.some((s) => s === "pending")
        ? "pending"
        : workerStatuses.length > 0 && workerStatuses.every((s) => s === "failed")
          ? "failed"
          : "sent";

    const status = deriveCampaignStatus(
      workerStatus,
      { sent, failed, total },
      Boolean(scheduledAtIso),
    );

    const { error: updateError } = await supabase
      .from("email_campaigns")
      .update({
        worker_job_id: jobIds.join(",") || null,
        status,
        scheduled_at: scheduledAtIso,
        sent_at: scheduledAtIso || workerStatus === "pending" ? null : new Date().toISOString(),
        sent_count: sent,
        failed_count: failed,
        last_synced_at: new Date().toISOString(),
      })
      .eq("id", campaignId);

    if (updateError) return { ok: false, message: updateError.message };

    if (jobIds.length > 0 && !scheduledAtIso && workerStatus !== "pending") {
      await persistCampaignSync(campaignId, jobIds.join(","), null, total);
    }

    // One request to Launchify for all days — the campaign counts toward the allowance right away.
    after(() => reportLaunchifyEmailUsage({ force: true }).catch(() => null));

    revalidatePath("/admin/campaigns");

    const msg =
      status === "scheduled"
        ? `Scheduled for ${total} subscribers.`
        : status === "failed"
          ? `Send failed for all ${total} recipients.`
          : status === "partial"
            ? `Sent to ${sent}, failed ${failed} of ${total}.`
            : `Sent to ${total} subscribers.`;

    return {
      ok: status !== "failed",
      message: msg,
      id: campaignId,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Send failed";
    await supabase
      .from("email_campaigns")
      .update({
        status: "failed",
        error: message,
      })
      .eq("id", campaignId);
    revalidatePath("/admin/campaigns");
    return { ok: false, message };
  }
}

export async function updateEmailCampaignCta(
  id: string,
  input: { cta_label: string; cta_url: string },
): Promise<ActionResult> {
  const guard = await guardAction("campaigns", { action: "update", summary: "Обнови CTA на кампания" });
  if (!guard.ok) return guard;
  const ctaLabel = input.cta_label.trim();
  const ctaUrl = input.cta_url.trim();

  if (ctaLabel && !ctaUrl) {
    return { ok: false, message: "Add a link for the button, or clear the label." };
  }
  if (ctaUrl && !isSafeCtaTarget(ctaUrl)) {
    return { ok: false, message: "Invalid button link." };
  }

  const supabase = getAdminClient();
  const { error } = await supabase
    .from("email_campaigns")
    .update({ cta_label: ctaLabel, cta_url: ctaUrl })
    .eq("id", id);

  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/campaigns");
  return {
    ok: true,
    message: ctaUrl
      ? "Линкът е обновен - вече изпратените имейли ще пренасочват към новия адрес."
      : "Бутонът е премахнат от тази кампания.",
  };
}

export async function sendEmailCampaign(input: {
  subject: string;
  html: string;
  cta_label?: string;
  cta_url?: string;
  audience: AudienceInput;
  scheduled_at?: string;
  attachment_path?: string;
  attachment_filename?: string;
  hero_image_url?: string;
  signature_enabled?: boolean;
  /** Sent from a saved draft: the draft is removed once the campaign exists. */
  draft_id?: string;
}): Promise<ActionResult> {
  const guard = await guardAction("campaigns", { action: "send", summary: "Изпрати имейл кампания" });
  if (!guard.ok) return guard;
  const ctaLabel = input.cta_label?.trim() ?? "";
  const ctaUrl = input.cta_url?.trim() ?? "";
  if (ctaLabel && !ctaUrl) {
    return { ok: false, message: "Добави линк за бутона или махни текста." };
  }
  if (ctaUrl && !ctaLabel) {
    return { ok: false, message: "Добави текст за бутона." };
  }
  const locale = input.audience.locale || undefined;
  const audience = await resolveAudience(input.audience);

  const result = await dispatchCampaign({
    subject: input.subject,
    html: input.html,
    cta_label: input.cta_label,
    cta_url: input.cta_url,
    locale: locale ?? null,
    segment_tag: audience.segment_tag,
    target_tags: audience.target_tags,
    recipients: audience.emails,
    scheduledAt: input.scheduled_at || undefined,
    attachment_path: input.attachment_path,
    attachment_filename: input.attachment_filename,
    hero_image_url: input.hero_image_url,
    signature_enabled: input.signature_enabled,
  });

  if (result.ok && input.draft_id) {
    // Only a row that is still a draft: an id that somehow points at a real
    // campaign must never delete it.
    await getAdminClient()
      .from("email_campaigns")
      .delete()
      .eq("id", input.draft_id)
      .eq("status", "draft");
    revalidatePath("/admin/campaigns");
  }
  return result;
}

/**
 * Keep an unfinished campaign in the list under "Чернови", so it can be picked
 * up later from any device. Nothing is sent and no worker job is made. With an
 * `id` the same draft is overwritten; without one a new draft is created.
 */
export async function saveEmailCampaignDraft(input: {
  id?: string;
  subject: string;
  html: string;
  cta_label?: string;
  cta_url?: string;
  audience: AudienceInput;
  scheduled_at?: string;
  attachment_path?: string;
  attachment_filename?: string;
  hero_image_url?: string;
  signature_enabled?: boolean;
}): Promise<ActionResult> {
  const guard = await guardAction("campaigns", {
    action: "save",
    summary: "Запази чернова на имейл кампания",
  });
  if (!guard.ok) return guard;

  const subject = input.subject.trim();
  if (!subject && !input.html.trim()) {
    return { ok: false, message: "Напиши тема или текст, преди да запазиш черновата." };
  }

  // The label the list shows ("all · без:…", "tags: …"). Worked out the same
  // way a send does; a lookup that fails only leaves the label empty.
  let segmentTag = "";
  let targetTags: string[] | null = null;
  try {
    const audience = await resolveAudience(input.audience);
    segmentTag = audience.segment_tag;
    targetTags = audience.target_tags;
  } catch {
    // Keep the draft — the audience is chosen again before sending anyway.
  }

  const row = {
    subject,
    html: input.html,
    cta_label: input.cta_label?.trim() ?? "",
    cta_url: input.cta_url?.trim() ?? "",
    locale: input.audience.locale || null,
    segment_tag: segmentTag,
    target_tags: targetTags,
    attachment_path: input.attachment_path?.trim() || null,
    attachment_filename: input.attachment_filename?.trim() || null,
    hero_image_url: input.hero_image_url?.trim() || null,
    signature_enabled: input.signature_enabled !== false,
    draft_state: {
      audience: input.audience,
      scheduled_at: input.scheduled_at ?? "",
    },
  };

  const supabase = getAdminClient();
  if (input.id) {
    const { data, error } = await supabase
      .from("email_campaigns")
      .update(row)
      .eq("id", input.id)
      .eq("status", "draft")
      .select("id")
      .maybeSingle();
    if (error) return { ok: false, message: error.message };
    if (data) {
      revalidatePath("/admin/campaigns");
      return { ok: true, id: input.id };
    }
    // Deleted or sent from another tab meanwhile: keep the text as a new draft.
  }

  const { data, error } = await supabase
    .from("email_campaigns")
    .insert({ ...row, status: "draft", recipients_count: 0, total_count: 0 })
    .select("id")
    .single();
  if (error || !data) {
    return { ok: false, message: error?.message ?? "Черновата не се запази." };
  }
  revalidatePath("/admin/campaigns");
  return { ok: true, id: (data as { id: string }).id };
}

const TEST_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Send the email being edited to a few hand-typed addresses, as a preview in a
 * real inbox. Nothing is written: no campaign row, no deliveries, no stats — and
 * the editor keeps its content. The main button links straight to its target
 * so test clicks never land in the click counts.
 */
export async function sendTestEmail(input: {
  to: string;
  subject: string;
  html: string;
  cta_label?: string;
  cta_url?: string;
  locale?: "bg" | "en";
  attachment_path?: string;
  attachment_filename?: string;
  hero_image_url?: string;
  signature_enabled?: boolean;
}): Promise<ActionResult> {
  const guard = await guardAction(["campaigns", "automations"], {
    action: "send",
    summary: "Изпрати тестов имейл",
  });
  if (!guard.ok) return guard;

  const recipients = [
    ...new Set(
      input.to
        .split(/[\s,;]+/)
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  if (recipients.length === 0) {
    return { ok: false, message: "Въведи имейл за теста." };
  }
  if (recipients.length > 5) {
    return { ok: false, message: "Най-много 5 адреса за тест." };
  }
  const invalid = recipients.find((email) => !TEST_EMAIL_RE.test(email));
  if (invalid) {
    return { ok: false, message: `Невалиден имейл: ${invalid}` };
  }
  if (!input.html.trim()) {
    return { ok: false, message: "Имейлът няма съдържание." };
  }
  const ctaLabel = input.cta_label?.trim() ?? "";
  const ctaUrl = input.cta_url?.trim() ?? "";
  if (ctaUrl && !isSafeCtaTarget(ctaUrl)) {
    return { ok: false, message: "Невалиден линк на бутона." };
  }

  const locale = input.locale === "en" ? "en" : "bg";
  const subject = `[Тест] ${input.subject.trim() || "(без тема)"}`.slice(0, 250);
  const supabase = getAdminClient();
  const { data: subs } = await supabase
    .from("subscribers")
    .select("id, email, name, first_name, last_name, phone")
    .in("email", recipients);
  const subByEmail = new Map(
    (
      (subs as
        | {
            id: string;
            email: string;
            name: string | null;
            first_name: string | null;
            last_name: string | null;
            phone: string | null;
          }[]
        | null) ?? []
    ).map((s) => [s.email.toLowerCase(), s]),
  );

  let failed = 0;
  let lastError = "";
  for (const email of recipients) {
    const sub = subByEmail.get(email);
    // A test is not a purchase — show where the course code goes, not a real one.
    const vars = {
      ...templateVarsFromSubscriber(sub, email),
      courseCode: SAMPLE_TEMPLATE_VARS.courseCode,
    };
    try {
      const { bodyHtml, attachments } = await buildEmailBodyForRecipient({
        html: renderEmailTemplate(input.html, vars),
        locale,
        email,
        subscriberId: sub?.id ?? null,
        attachmentPath: input.attachment_path,
        attachmentFilename: input.attachment_filename,
      });
      const html = await buildBrandedEmail({
        bodyHtml,
        locale,
        cta: ctaLabel && ctaUrl ? { label: ctaLabel, href: resolveCtaTarget(ctaUrl) } : null,
        vars,
        // A test must not be able to unsubscribe anyone, the admin included:
        // the link opens the plain unsubscribe help page.
        unsubscribeHref: `${publicSiteOrigin()}/${locale}/unsubscribe`,
        heroImageUrl: input.hero_image_url,
        recipient: { email, subscriberId: sub?.id ?? null },
        includeSignature: input.signature_enabled !== false,
      });
      const res = await sendEmail({
        subject: renderEmailTemplate(subject, vars),
        html,
        recipients: [email],
        attachments: attachments.length ? attachments : undefined,
      });
      if (!res.jobId || res.status === "failed" || (res.failed ?? 0) > 0) {
        failed += 1;
      }
    } catch (error) {
      failed += 1;
      lastError = error instanceof Error ? error.message : String(error);
    }
  }

  if (failed === recipients.length) {
    return {
      ok: false,
      message: `Тестът не беше изпратен${lastError ? `: ${lastError}` : "."}`,
    };
  }
  if (failed > 0) {
    return {
      ok: true,
      message: `Тестът е изпратен до ${recipients.length - failed} от ${recipients.length} адреса.`,
    };
  }
  return {
    ok: true,
    message: `Тестът е изпратен до ${recipients.join(", ")}.`,
  };
}

/** Digits with an optional leading +; spaces, dashes, dots and brackets dropped. */
function cleanTestPhone(raw: string): string | null {
  const compact = raw.replace(/[\s\-().]/g, "");
  return /^\+?\d{8,15}$/.test(compact) ? compact : null;
}

/**
 * Send the SMS being edited to a few hand-typed numbers. Like the test email:
 * no campaign row, nothing in the stats, and the editor keeps its text.
 * `{{name}}` / `{{email}}` are filled from a subscriber with that number when
 * there is one, so automations can be checked as a real contact would see them.
 */
export async function sendTestSms(input: {
  to: string;
  message: string;
  link?: string;
  /** Campaign texts go out unpersonalised, so tags there are an error. */
  allowMergeTags?: boolean;
}): Promise<ActionResult> {
  const guard = await guardAction(["campaigns", "automations"], {
    action: "send",
    summary: "Изпрати тестов SMS",
  });
  if (!guard.ok) return guard;

  const typed = [
    ...new Set(
      input.to
        .split(/[,;\n]+/)
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
  if (typed.length === 0) {
    return { ok: false, message: "Въведи телефон за теста." };
  }
  if (typed.length > 3) {
    return { ok: false, message: "Най-много 3 номера за тест." };
  }
  const phones: string[] = [];
  for (const value of typed) {
    const phone = cleanTestPhone(value);
    if (!phone) return { ok: false, message: `Невалиден номер: ${value}` };
    phones.push(phone);
  }

  const check = checkSmsCompose(input.message, input.link, undefined, {
    allowMergeTags: input.allowMergeTags !== false,
  });
  if (!check.ok) {
    return { ok: false, message: check.errors[0] ?? "SMS-ът не минава проверката." };
  }
  const template = buildSmsBody(input.message, normalizeTrackedLink(input.link ?? "") ?? undefined);

  const supabase = getAdminClient();
  const { data: subs } = await supabase
    .from("subscribers")
    .select("email, name, first_name, last_name, phone")
    .in("phone", phones);
  const subByPhone = new Map(
    (
      (subs as
        | {
            email: string;
            name: string | null;
            first_name: string | null;
            last_name: string | null;
            phone: string | null;
          }[]
        | null) ?? []
    ).map((s) => [s.phone ?? "", s]),
  );

  let failed = 0;
  let lastError = "";
  for (const phone of phones) {
    const sub = subByPhone.get(phone);
    const body = renderEmailTemplate(
      template,
      sub
        ? {
            ...templateVarsFromSubscriber(sub, sub.email),
            // A test is not a purchase — show where the code goes, not a real one.
            courseCode: SAMPLE_TEMPLATE_VARS.courseCode,
          }
        : { ...SAMPLE_TEMPLATE_VARS, phone },
    );
    try {
      const res = await sendSms({
        body,
        recipients: [phone],
        idempotencyKey: `sms-test-${phone}-${Date.now()}`,
      });
      if ((res.invalid ?? 0) > 0) {
        failed += 1;
        lastError = `номерът ${phone} не е приет`;
      } else if (!res.jobId || res.status === "failed" || (res.failed ?? 0) > 0) {
        failed += 1;
        lastError = res.errors?.join("; ") ?? lastError;
      }
    } catch (error) {
      failed += 1;
      lastError = error instanceof Error ? error.message : String(error);
    }
  }

  if (failed === phones.length) {
    return {
      ok: false,
      message: `Тестовият SMS не беше изпратен${lastError ? `: ${lastError}` : "."}`,
    };
  }
  if (failed > 0) {
    return {
      ok: true,
      message: `Тестовият SMS е изпратен до ${phones.length - failed} от ${phones.length} номера.`,
    };
  }
  return { ok: true, message: `Тестовият SMS е изпратен до ${phones.join(", ")}.` };
}

/** Pull authoritative status + open tracking from the worker into our DB. */
export async function syncEmailCampaign(id: string): Promise<ActionResult> {
  const guard = await guardAction("campaigns", { action: "sync", summary: "Синхронизира кампания" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  const { data: row } = await supabase
    .from("email_campaigns")
    .select("id, worker_job_id, scheduled_at, recipients_count")
    .eq("id", id)
    .maybeSingle();

  const campaign = row as
    | { worker_job_id: string | null; scheduled_at: string | null; recipients_count: number }
    | null;

  if (!campaign?.worker_job_id) {
    return { ok: false, message: "No worker job linked to this campaign." };
  }

  const res = await persistCampaignSync(
    id,
    campaign.worker_job_id,
    campaign.scheduled_at,
    campaign.recipients_count,
  );
  if (res.ok) revalidatePath("/admin/campaigns");
  return res;
}

/** Refresh every campaign that still has a worker job (skips drafts/failed-at-create). */
export async function syncAllEmailCampaigns(): Promise<ActionResult> {
  const guard = await guardAction("campaigns", { action: "sync", summary: "Синхронизира всички кампании" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  const { data } = await supabase
    .from("email_campaigns")
    .select("id, worker_job_id, status, scheduled_at, last_synced_at")
    .not("worker_job_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(50);

  type Row = {
    id: string;
    worker_job_id: string | null;
    status: CampaignStatus;
    scheduled_at: string | null;
    last_synced_at: string | null;
  };
  const now = Date.now();
  // Nothing to learn from a send that has not started, or from a canceled one
  // already read once. Each of those is a full report of a few thousand
  // recipients — asking anyway kept every button grey for minutes.
  const rows = ((data as Row[] | null) ?? []).filter((r) => {
    const future = r.scheduled_at !== null && Date.parse(r.scheduled_at) > now;
    if ((r.status === "scheduled" || r.status === "queued") && future) return false;
    if (r.status === "canceled" && r.last_synced_at) return false;
    return true;
  });

  // A few at a time: fifty reports at once is what made the worker time out.
  const results = await mapWithConcurrency(rows, 4, async (r) => {
    try {
      return (await syncEmailCampaign(r.id)).ok;
    } catch {
      return false; // one bad job must not block the rest
    }
  });
  const failed = results.filter((ok) => !ok).length;

  revalidatePath("/admin/campaigns");
  return {
    ok: true,
    message: failed
      ? `Обновени ${rows.length - failed} кампании, ${failed} не отговориха - опитай пак.`
      : `Обновени ${rows.length} кампании.`,
  };
}

/** One-click resend to everyone who has NOT opened the original campaign. */
export async function resendToNonOpeners(input: {
  campaignId: string;
  subject?: string;
}): Promise<ActionResult> {
  const guard = await guardAction("campaigns", { action: "send", summary: "Препрати кампания към неотворили" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  const { data: row } = await supabase
    .from("email_campaigns")
    .select("*")
    .eq("id", input.campaignId)
    .maybeSingle();

  const parent = row as
    | {
        worker_job_id: string | null;
        subject: string;
        html: string;
        cta_label: string;
        cta_url: string;
        locale: "bg" | "en" | null;
        segment_tag: string;
        attachment_path: string | null;
        attachment_filename: string | null;
        hero_image_url: string | null;
        signature_enabled: boolean;
      }
    | null;

  if (!parent?.worker_job_id) {
    return { ok: false, message: "No worker job linked to this campaign." };
  }

  const aggregated = await aggregateJobReports(parseWorkerJobIds(parent.worker_job_id));
  const emails = await filterSubscribedEmails(
    notOpenedRecipientEmails(aggregated?.recipients ?? []),
  );
  if (emails.length === 0) {
    return {
      ok: false,
      message: "Everyone has opened it (or bounced) - nobody to resend to.",
    };
  }

  const subject = (input.subject?.trim() || `${parent.subject}`).slice(0, 250);

  return dispatchCampaign({
    subject,
    html: parent.html,
    cta_label: parent.cta_label,
    cta_url: parent.cta_url,
    locale: parent.locale,
    segment_tag: `${parent.segment_tag} · resend`,
    target_tags: null,
    recipients: emails,
    parentCampaignId: input.campaignId,
    attachment_path: parent.attachment_path ?? undefined,
    attachment_filename: parent.attachment_filename ?? undefined,
    hero_image_url: parent.hero_image_url ?? undefined,
    signature_enabled: parent.signature_enabled,
  });
}

export async function getCampaignRecipientReport(
  campaignId: string,
): Promise<
  | {
      ok: true;
      recipients: RecipientRow[];
      tracking: import("@/lib/worker/email").RecipientStats;
    }
  | { ok: false; message: string }
> {
  await requireAdmin("campaigns");
  const supabase = getAdminClient();

  const { data: row } = await supabase
    .from("email_campaigns")
    .select("worker_job_id")
    .eq("id", campaignId)
    .maybeSingle();

  const campaign = row as { worker_job_id: string | null } | null;
  if (!campaign?.worker_job_id) {
    return { ok: false, message: "No worker job linked." };
  }

  const jobIds = parseWorkerJobIds(campaign.worker_job_id);
  const aggregated = await aggregateJobReports(jobIds);
  if (!aggregated) {
    return { ok: false, message: "Could not load recipient report." };
  }

  await syncCampaignDeliveries(campaignId).catch((error) => {
    console.error("[campaign recipient report] Could not save delivery stats:", error);
  });
  const clickMap = await getCampaignClickCountsByEmail(campaignId);

  return {
    ok: true,
    recipients: aggregated.recipients.map((r) => ({
      ...r,
      clickCount: clickMap.get(r.email.toLowerCase()) ?? 0,
    })),
    tracking: aggregated.tracking,
  };
}

export async function getSubscriberEngagementReport(email: string) {
  await requireAdmin(["subscribers", "engagement", "contacts"] as const);
  const { getPersonProfile } = await import("@/lib/admin/person-profile");
  const [detail, profile] = await Promise.all([
    getSubscriberEngagementDetail(email),
    getPersonProfile(email),
  ]);
  return { ok: true as const, ...detail, profile };
}

export async function getCampaignStatsDetail(campaignId: string) {
  await requireAdmin(["engagement", "campaigns"] as const);
  const { getCampaignStatsDetail: load } = await import(
    "@/lib/admin/campaign-stats-detail"
  );
  try {
    return { ok: true as const, detail: await load(campaignId) };
  } catch (error) {
    console.error("[stats] campaign detail:", error);
    return { ok: false as const };
  }
}

export async function getSubscribersEngagementSummaries(emails: string[]) {
  await requireAdmin(["engagement", "subscribers"] as const);
  const map = await getEngagementSummaryForEmails(emails);
  return Object.fromEntries(map);
}

const CANCELABLE_EMAIL_STATUSES: CampaignStatus[] = ["scheduled", "queued"];

export async function cancelEmailCampaign(id: string): Promise<ActionResult> {
  const guard = await guardAction("campaigns", { action: "cancel", summary: "Отмени имейл кампания" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const { data, error } = await supabase
    .from("email_campaigns")
    .select("id, worker_job_id, status")
    .eq("id", id)
    .single();

  if (error || !data) {
    return { ok: false, message: "Campaign not found." };
  }

  const campaign = data as {
    id: string;
    worker_job_id: string | null;
    status: CampaignStatus;
  };

  if (!CANCELABLE_EMAIL_STATUSES.includes(campaign.status)) {
    return {
      ok: false,
      message: "Only scheduled or queued campaigns can be canceled.",
    };
  }

  let workerCanceled = false;
  if (campaign.worker_job_id) {
    const results = await Promise.all(
      parseWorkerJobIds(campaign.worker_job_id).map((jobId) => cancelEmailJob(jobId)),
    );
    workerCanceled = results.some(Boolean);
  }

  const { error: updateError } = await supabase
    .from("email_campaigns")
    .update({
      status: "canceled",
      last_synced_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (updateError) return { ok: false, message: updateError.message };

  // A canceled campaign leaves the Launchify allowance.
  after(() => reportLaunchifyEmailUsage({ force: true }).catch(() => null));

  revalidatePath("/admin/campaigns");
  return {
    ok: true,
    message: workerCanceled
      ? "Scheduled send canceled."
      : "Campaign marked as canceled.",
  };
}

export async function deleteEmailCampaign(id: string): Promise<ActionResult> {
  const guard = await guardAction("campaigns", { action: "delete", summary: "Изтри имейл кампания" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  const { data } = await supabase
    .from("email_campaigns")
    .select("worker_job_id, status")
    .eq("id", id)
    .maybeSingle();

  const campaign = data as {
    worker_job_id: string | null;
    status: CampaignStatus;
  } | null;

  if (
    campaign?.worker_job_id &&
    CANCELABLE_EMAIL_STATUSES.includes(campaign.status)
  ) {
    await Promise.all(
      parseWorkerJobIds(campaign.worker_job_id).map((jobId) => cancelEmailJob(jobId)),
    );
  }

  const { error } = await supabase.from("email_campaigns").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/campaigns");
  return { ok: true };
}

// ── SMS campaigns ───────────────────────────────────────────

export async function sendSmsCampaign(input: {
  message: string;
  audience: AudienceInput;
  scheduled_at?: string;
}): Promise<ActionResult> {
  const guard = await guardAction("campaigns", { action: "send", summary: "Изпрати SMS кампания" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const audience = await resolveAudience(input.audience);

  if (audience.phones.length === 0) {
    return {
      ok: false,
      message: "No subscribers with a phone number match this audience.",
    };
  }

  const scheduledAt = input.scheduled_at
    ? parseScheduledAt(input.scheduled_at)
    : undefined;

  if (input.scheduled_at && !scheduledAt) {
    return { ok: false, message: "Invalid schedule time." };
  }

  const smsCheck = checkSmsCompose(input.message, undefined, undefined, {
    allowMergeTags: false,
  });
  if (!smsCheck.ok) {
    return { ok: false, message: smsCheck.errors.join(" ") };
  }

  try {
    // A key on every send lets the worker client retry a provider hiccup
    // without texting anyone twice.
    const idempotencyKey = `sms-campaign-${crypto.randomUUID()}`;
    const res = scheduledAt
      ? await scheduleSms({
          body: input.message,
          recipients: audience.phones,
          sendAt: scheduledAt,
          idempotencyKey,
        })
      : await sendSms({
          body: input.message,
          recipients: audience.phones,
          idempotencyKey,
        });

    const invalidNote =
      res.invalid && res.invalid > 0
        ? `${res.invalid} invalid phone number(s) skipped`
        : null;
    const workerErrors = res.errors?.length ? res.errors.join("; ") : null;
    const initialError = [invalidNote, workerErrors].filter(Boolean).join(" | ") || null;

    const { data, error } = await supabase
      .from("sms_campaigns")
      .insert({
        message: input.message,
        segment_tag: audience.segment_tag,
        recipients_count: audience.phones.length,
        provider_ref: res.jobId,
        status: scheduledAt ? "scheduled" : "queued",
        scheduled_at: scheduledAt ?? null,
        sent_count: 0,
        failed_count: 0,
        error: initialError,
      })
      .select("id")
      .single();

    if (error) return { ok: false, message: error.message };

    const campaignId = (data as { id: string }).id;
    let status: SmsCampaignStatus = scheduledAt ? "scheduled" : "queued";
    let sent = 0;
    let failed = 0;

    if (res.jobId) {
      const sync = await persistSmsCampaignSync(
        campaignId,
        res.jobId,
        scheduledAt ?? null,
        audience.phones.length,
      );
      if (sync.status) status = sync.status;
      sent = sync.sent ?? 0;
      failed = sync.failed ?? 0;
    }

    revalidatePath("/admin/campaigns");

    const msg = scheduledAt
      ? `Scheduled for ${audience.phones.length} numbers at ${formatScheduledAt(scheduledAt, "en")}.`
      : status === "failed"
        ? `Send failed for all ${audience.phones.length} recipients.`
        : status === "partial"
          ? `Sent to ${sent}, failed ${failed} of ${audience.phones.length}.`
          : status === "sent"
            ? `Sent to ${sent} numbers.`
            : `Queued for ${audience.phones.length} numbers.`;

    return { ok: status !== "failed", message: msg };
  } catch (err) {
    const message = err instanceof Error ? err.message : "SMS failed";

    await supabase.from("sms_campaigns").insert({
      message: input.message,
      segment_tag: audience.segment_tag,
      recipients_count: audience.phones.length,
      status: "failed",
      error: message,
    });

    revalidatePath("/admin/campaigns");
    return { ok: false, message };
  }
}

export async function syncSmsCampaign(id: string): Promise<ActionResult> {
  const guard = await guardAction("campaigns", { action: "sync", summary: "Синхронизира SMS кампания" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  const { data: row } = await supabase
    .from("sms_campaigns")
    .select("id, provider_ref, scheduled_at, recipients_count")
    .eq("id", id)
    .maybeSingle();

  const campaign = row as
    | {
        provider_ref: string | null;
        scheduled_at: string | null;
        recipients_count: number;
      }
    | null;

  if (!campaign?.provider_ref) {
    return { ok: false, message: "No worker job linked to this SMS campaign." };
  }

  const res = await persistSmsCampaignSync(
    id,
    campaign.provider_ref,
    campaign.scheduled_at,
    campaign.recipients_count,
  );
  if (res.ok) revalidatePath("/admin/campaigns");
  return res;
}

export async function syncAllSmsCampaigns(): Promise<ActionResult> {
  const guard = await guardAction("campaigns", { action: "sync", summary: "Синхронизира всички SMS кампании" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  const { data } = await supabase
    .from("sms_campaigns")
    .select("id, provider_ref")
    .not("provider_ref", "is", null)
    .order("created_at", { ascending: false })
    .limit(50);

  const rows = (data as { id: string }[]) ?? [];

  await Promise.all(
    rows.map(async (r) => {
      try {
        await syncSmsCampaign(r.id);
      } catch {
        /* ignore individual failures */
      }
    }),
  );

  revalidatePath("/admin/campaigns");
  return { ok: true, message: `Synced ${rows.length} SMS campaign(s).` };
}

const CANCELABLE_SMS_STATUSES: SmsCampaignStatus[] = ["scheduled", "queued"];

export async function cancelSmsCampaign(id: string): Promise<ActionResult> {
  const guard = await guardAction("campaigns", { action: "cancel", summary: "Отмени SMS кампания" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const { data, error } = await supabase
    .from("sms_campaigns")
    .select("id, provider_ref, status")
    .eq("id", id)
    .single();

  if (error || !data) {
    return { ok: false, message: "SMS campaign not found." };
  }

  const campaign = data as {
    id: string;
    provider_ref: string | null;
    status: SmsCampaignStatus;
  };

  if (!CANCELABLE_SMS_STATUSES.includes(campaign.status)) {
    return {
      ok: false,
      message: "Only scheduled or queued SMS campaigns can be canceled.",
    };
  }

  let workerCanceled = false;
  if (campaign.provider_ref) {
    workerCanceled = await cancelSmsJob(campaign.provider_ref);
  }

  const { error: updateError } = await supabase
    .from("sms_campaigns")
    .update({ status: "canceled" })
    .eq("id", id);

  if (updateError) return { ok: false, message: updateError.message };

  revalidatePath("/admin/campaigns");
  return {
    ok: true,
    message: workerCanceled
      ? "Scheduled SMS canceled."
      : "SMS campaign marked as canceled.",
  };
}

export async function deleteSmsCampaign(id: string): Promise<ActionResult> {
  const guard = await guardAction("campaigns", { action: "delete", summary: "Изтри SMS кампания" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  const { data } = await supabase
    .from("sms_campaigns")
    .select("provider_ref, status")
    .eq("id", id)
    .maybeSingle();

  const campaign = data as {
    provider_ref: string | null;
    status: SmsCampaignStatus;
  } | null;

  if (
    campaign?.provider_ref &&
    CANCELABLE_SMS_STATUSES.includes(campaign.status)
  ) {
    await cancelSmsJob(campaign.provider_ref);
  }

  const { error } = await supabase.from("sms_campaigns").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/campaigns");
  return { ok: true };
}

// ── Website (events & Stripe products) ────────────────────────
function revalidateSitePaths() {
  revalidatePath("/admin/website");
  revalidatePath("/bg");
  revalidatePath("/en");
  // Programme pages are static and quote the Stripe price of their buttons —
  // re-wiring a button to another price has to reach them too.
  revalidatePath("/(site)/[locale]/programs", "page");
  revalidatePath("/(site)/[locale]/programs/[slug]", "page");
}

export type ProductOfferInput = {
  offer_id?: string | null;
  offer_enabled?: boolean;
  offer_headline_bg?: string;
  offer_headline_en?: string;
  downsell_offer_id?: string | null;
  downsell_enabled?: boolean;
  downsell_headline_bg?: string;
  downsell_headline_en?: string;
};

/** Postgres error for a column the pending migration has not created yet. */
function isMissingColumn(message: string | undefined): boolean {
  return Boolean(message && /column .* does not exist/i.test(message));
}

/**
 * Course code from the academy: `*` for every program, a slug, or empty for none.
 * While the academy is switched off the column is left alone, so a save never
 * depends on it.
 */
function academyProductColumn(value: string | undefined): { academy_product?: string | null } {
  if (!ACADEMY_CODES_ENABLED || value === undefined) return {};
  return { academy_product: value.trim().toLowerCase() || null };
}

/** A slug the unique index refused — name the field the admin has to change. */
function catalogSaveMessage(message: string): string {
  if (/slug/i.test(message) && /duplicate|unique/i.test(message)) {
    return "Този адрес вече се ползва от друго нещо. Смени „Адрес на страницата“.";
  }
  return message;
}

export type CatalogLinkInput = {
  slug?: string;
  link_mode?: string;
  link_url?: string;
};

type CatalogLinkColumns = {
  slug: string | null;
  link_mode: CatalogLinkMode;
  link_url: string;
};

/**
 * The link columns of a product or guide (migration 067), resolved to
 * something safe to write: a slug nobody else in that table is already using,
 * and a mode the check constraint accepts.
 *
 * Returns `null` when the columns are not there yet, so a save landing between
 * the code deploy and the migration still stores everything else.
 *
 * The catalogue tables hold tens of rows, so one page is the whole table; the
 * limit is there to make that assumption visible rather than to page.
 */
async function catalogLinkColumns(
  supabase: ReturnType<typeof getAdminClient>,
  table: "site_guides" | "site_products",
  id: string | undefined,
  title: string,
  input: CatalogLinkInput,
): Promise<CatalogLinkColumns | null> {
  const { data, error } = await supabase
    .from(table)
    .select("id, slug")
    .limit(1000);

  // The column is not there yet — save everything else rather than fail.
  if (error && isMissingColumn(error.message)) return null;

  const rows = (data as { id: string; slug: string | null }[]) ?? [];

  // Typed by hand or generated from the title — either way it goes through the
  // same normalisation, so the stored slug is always one that resolves.
  const wanted = catalogSlug(input.slug) || catalogSlug(title);
  const current = rows.find((row) => row.id === id)?.slug?.trim() ?? "";

  // Could not read the table for some other reason: write the slug as asked and
  // let the unique index have the final word, rather than drop it silently.
  let slug = wanted;
  if (!error && wanted !== current) {
    const taken = rows
      .filter((row) => row.id !== id)
      .map((row) => row.slug?.trim() ?? "")
      .filter(Boolean);
    slug = uniqueCatalogSlug(wanted, taken);
  }

  const mode = normalizeCatalogLinkMode(input.link_mode);
  const url = normalizeCustomLinkUrl(input.link_url);

  return {
    slug: slug || null,
    link_mode: mode,
    // A leftover URL on a row that no longer links anywhere custom is noise.
    link_url: mode === "custom" ? url : "",
  };
}

async function syncProductPlacement(
  supabase: ReturnType<typeof getAdminClient>,
  productId: string,
  title_bg: string,
  title_en: string,
  offers?: ProductOfferInput,
): Promise<ActionResult> {
  // A product offering itself would duplicate the line item in Stripe and show
  // the buyer what they are already buying.
  const upsellId = offers?.offer_id && offers.offer_id !== productId ? offers.offer_id : null;
  const downsellId =
    offers?.downsell_offer_id && offers.downsell_offer_id !== productId
      ? offers.downsell_offer_id
      : null;

  const base = {
    key: productPlacementKey(productId),
    ...productPlacementLabel(title_bg, title_en),
    offer_id: upsellId,
    offer_enabled: Boolean(upsellId) && (offers?.offer_enabled ?? false),
    offer_headline_bg: offers?.offer_headline_bg?.trim() ?? "",
    offer_headline_en: offers?.offer_headline_en?.trim() ?? "",
    updated_at: new Date().toISOString(),
  };
  const withDownsell = {
    ...base,
    downsell_offer_id: downsellId,
    downsell_enabled: Boolean(downsellId) && (offers?.downsell_enabled ?? false),
    downsell_headline_bg: offers?.downsell_headline_bg?.trim() ?? "",
    downsell_headline_en: offers?.downsell_headline_en?.trim() ?? "",
  };

  const { error } = await supabase
    .from("site_cta_placements")
    .upsert(withDownsell, { onConflict: "key" });
  if (!error) return { ok: true };

  // Migration 048 not applied yet — keep the upsell working and say why the
  // downsell did not stick instead of failing the whole save.
  if (isMissingColumn(error.message)) {
    const retry = await supabase
      .from("site_cta_placements")
      .upsert(base, { onConflict: "key" });
    if (retry.error) return { ok: false, message: retry.error.message };
    return {
      ok: true,
      message:
        "Записано, но downsell-ът не е запазен: пусни supabase/migrations/048_downsell_offer.sql в Supabase.",
    };
  }
  return { ok: false, message: error.message };
}

export async function saveSiteSection(input: {
  key: SiteSectionKey;
  enabled: boolean;
  title_bg?: string;
  title_en?: string;
}): Promise<ActionResult> {
  const guard = await guardAction("website", { action: "save", summary: "Обнови секция на сайта" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const { error } = await supabase.from("site_sections").upsert(
    {
      key: input.key,
      enabled: input.enabled,
      title_bg: input.title_bg ?? "",
      title_en: input.title_en ?? "",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" },
  );
  if (error) return { ok: false, message: error.message };
  revalidateSitePaths();
  return { ok: true };
}

export async function saveSiteEvent(input: {
  id?: string;
  title_bg: string;
  title_en: string;
  description_bg?: string;
  description_en?: string;
  url: string;
  url_en?: string;
  image_url?: string;
  event_date?: string | null;
  offer_id?: string | null;
  offer_headline_bg?: string;
  offer_headline_en?: string;
  offer_enabled?: boolean;
  enabled?: boolean;
  enabled_en?: boolean;
  sort_order?: number;
}): Promise<ActionResult & { id?: string }> {
  const guard = await guardAction("website", { action: "save", summary: "Запази събитие" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const row = {
    title_bg: input.title_bg.trim(),
    title_en: input.title_en.trim(),
    description_bg: input.description_bg?.trim() ?? "",
    description_en: input.description_en?.trim() ?? "",
    url: input.url.trim(),
    url_en: input.url_en?.trim() ?? "",
    image_url: input.image_url?.trim() || null,
    event_date: normalizeSendDate(input.event_date),
    offer_id: input.offer_id || null,
    offer_headline_bg: input.offer_headline_bg?.trim() ?? "",
    offer_headline_en: input.offer_headline_en?.trim() ?? "",
    offer_enabled: input.offer_enabled ?? false,
    enabled: input.enabled ?? true,
    enabled_en: input.enabled_en ?? true,
    sort_order: input.sort_order ?? 0,
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { error } = await supabase.from("site_events").update(row).eq("id", input.id);
    if (error) return { ok: false, message: error.message };
    revalidateSitePaths();
    return { ok: true, id: input.id };
  }

  const { data, error } = await supabase
    .from("site_events")
    .insert(row)
    .select("id")
    .single();
  if (error) return { ok: false, message: error.message };
  revalidateSitePaths();
  return { ok: true, id: (data as { id: string }).id };
}

export async function deleteSiteEvent(id: string): Promise<ActionResult> {
  const guard = await guardAction("website", { action: "delete", summary: "Изтри събитие" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const { error } = await supabase.from("site_events").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidateSitePaths();
  return { ok: true };
}

export async function saveSiteVideo(input: {
  id?: string;
  title_bg?: string;
  title_en?: string;
  youtube_url: string;
  enabled?: boolean;
  enabled_en?: boolean;
  sort_order?: number;
}): Promise<ActionResult & { id?: string }> {
  const guard = await guardAction("website", { action: "save", summary: "Запази видео" });
  if (!guard.ok) return guard;
  const youtubeUrl = input.youtube_url.trim();
  if (!parseYoutubeVideoId(youtubeUrl)) {
    return { ok: false, message: "Невалиден YouTube линк." };
  }

  const supabase = getAdminClient();
  const row = {
    title_bg: input.title_bg?.trim() ?? "",
    title_en: input.title_en?.trim() ?? "",
    youtube_url: youtubeUrl,
    enabled: input.enabled ?? true,
    enabled_en: input.enabled_en ?? true,
    sort_order: input.sort_order ?? 0,
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { error } = await supabase.from("site_videos").update(row).eq("id", input.id);
    if (error) return { ok: false, message: error.message };
    revalidateSitePaths();
    return { ok: true, id: input.id };
  }

  const { data, error } = await supabase.from("site_videos").insert(row).select("id").single();
  if (error) return { ok: false, message: error.message };
  revalidateSitePaths();
  return { ok: true, id: (data as { id: string }).id };
}

export async function deleteSiteVideo(id: string): Promise<ActionResult> {
  const guard = await guardAction("website", { action: "delete", summary: "Изтри видео" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const { error } = await supabase.from("site_videos").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidateSitePaths();
  return { ok: true };
}

export async function saveSiteGuide(input: {
  id?: string;
  title_bg: string;
  title_en: string;
  description_bg?: string;
  description_en?: string;
  stripe_url?: string;
  stripe_id?: string;
  stripe_product_id?: string;
  stripe_price_id?: string;
  stripe_url_en?: string;
  stripe_id_en?: string;
  stripe_product_id_en?: string;
  stripe_price_id_en?: string;
  price_label_bg?: string;
  price_label_en?: string;
  image_url?: string;
  purchase_tags?: string[];
  academy_product?: string;
  enabled?: boolean;
  enabled_en?: boolean;
  sort_order?: number;
  slug?: string;
  link_mode?: string;
  link_url?: string;
}): Promise<ActionResult & { id?: string }> {
  const guard = await guardAction("website", { action: "save", summary: "Запази наръчник" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const titleBg = input.title_bg.trim();
  const titleEn = input.title_en.trim() || titleBg;
  if (!titleBg) {
    return { ok: false, message: "Попълни име на ръководството (BG)." };
  }

  const bg = await resolveLocaleStripeIds({
    stripe_id: input.stripe_id,
    stripe_product_id: input.stripe_product_id,
    stripe_price_id: input.stripe_price_id,
    stripe_url: input.stripe_url,
    label: "BG",
  });
  if (!bg.ok) return bg;

  const en = await resolveLocaleStripeIds({
    stripe_id: input.stripe_id_en,
    stripe_product_id: input.stripe_product_id_en,
    stripe_price_id: input.stripe_price_id_en,
    stripe_url: input.stripe_url_en,
    label: "EN",
    optional: true,
  });
  if (!en.ok) return en;

  if (!bg.stripe_url && !bg.stripe_price_id) {
    return {
      ok: false,
      message: "За българския вариант попълни Stripe продукт или Payment Link.",
    };
  }

  const links = await catalogLinkColumns(supabase, "site_guides", input.id, titleBg, input);

  const row = {
    ...(links ?? {}),
    title_bg: titleBg,
    title_en: titleEn,
    description_bg: input.description_bg?.trim() ?? "",
    description_en: input.description_en?.trim() ?? "",
    stripe_url: bg.stripe_url,
    stripe_product_id: bg.stripe_product_id,
    stripe_price_id: bg.stripe_price_id,
    stripe_url_en: en.stripe_url,
    stripe_product_id_en: en.stripe_product_id,
    stripe_price_id_en: en.stripe_price_id,
    price_label_bg: input.price_label_bg?.trim() ?? "",
    price_label_en: input.price_label_en?.trim() ?? "",
    image_url: input.image_url?.trim() || null,
    purchase_tags: (input.purchase_tags ?? []).filter(Boolean),
    ...academyProductColumn(input.academy_product),
    enabled: input.enabled ?? true,
    enabled_en: input.enabled_en ?? true,
    sort_order: input.sort_order ?? 0,
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { error } = await supabase.from("site_guides").update(row).eq("id", input.id);
    if (error) return { ok: false, message: catalogSaveMessage(error.message) };
    revalidateSitePaths();
    return { ok: true, id: input.id };
  }

  const { data, error } = await supabase.from("site_guides").insert(row).select("id").single();
  if (error) return { ok: false, message: catalogSaveMessage(error.message) };
  revalidateSitePaths();
  return { ok: true, id: (data as { id: string }).id };
}

export async function deleteSiteGuide(id: string): Promise<ActionResult> {
  const guard = await guardAction("website", { action: "delete", summary: "Изтри наръчник" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const { error } = await supabase.from("site_guides").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidateSitePaths();
  return { ok: true };
}

export async function reorderSiteGuides(ids: string[]): Promise<ActionResult> {
  const guard = await guardAction("website", { action: "update", summary: "Пренареди наръчници" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  await Promise.all(
    ids.map((id, index) =>
      supabase
        .from("site_guides")
        .update({ sort_order: (index + 1) * 10, updated_at: new Date().toISOString() })
        .eq("id", id),
    ),
  );
  revalidateSitePaths();
  return { ok: true };
}

async function resolveLocaleStripeIds(input: {
  stripe_id?: string;
  stripe_product_id?: string;
  stripe_price_id?: string;
  stripe_url?: string;
  label: string;
  optional?: boolean;
}): Promise<
  ActionResult & {
    stripe_url: string;
    stripe_product_id: string;
    stripe_price_id: string;
  }
> {
  const stripeUrl = input.stripe_url?.trim() ?? "";
  const stripeIdInput =
    input.stripe_id?.trim() ||
    input.stripe_price_id?.trim() ||
    input.stripe_product_id?.trim() ||
    "";
  const parsed = parseStripeIdInput(stripeIdInput);
  if (stripeIdInput && !parsed.stripe_price_id && !parsed.stripe_product_id) {
    return {
      ok: false,
      message: `„${stripeIdInput}“ (${input.label}) не е Stripe ID. Трябва да започва с price_ или prod_.`,
      stripe_url: "",
      stripe_product_id: "",
      stripe_price_id: "",
    };
  }
  if (!stripeIdInput && !stripeUrl && !input.optional) {
    return {
      ok: false,
      message: `Попълни Stripe продукт или Payment Link за ${input.label}.`,
      stripe_url: "",
      stripe_product_id: "",
      stripe_price_id: "",
    };
  }
  try {
    const stripeIds = await enrichStripePriceFromProduct(parsed);
    return { ok: true, stripe_url: stripeUrl, ...stripeIds };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Stripe product lookup failed";
    return {
      ok: false,
      message: `${input.label}: ${message}`,
      stripe_url: "",
      stripe_product_id: "",
      stripe_price_id: "",
    };
  }
}

export async function saveSiteProduct(input: {
  id?: string;
  title_bg: string;
  title_en: string;
  description_bg?: string;
  description_en?: string;
  stripe_url?: string;
  stripe_id?: string;
  stripe_product_id?: string;
  stripe_price_id?: string;
  stripe_url_en?: string;
  stripe_id_en?: string;
  stripe_product_id_en?: string;
  stripe_price_id_en?: string;
  price_label_bg?: string;
  price_label_en?: string;
  image_url?: string;
  headline_bg?: string;
  headline_en?: string;
  cta_label_bg?: string;
  cta_label_en?: string;
  enabled?: boolean;
  enabled_en?: boolean;
  sort_order?: number;
  purchase_tags?: string[];
  academy_product?: string;
  upsell_offer_id?: string | null;
  upsell_offer_enabled?: boolean;
  upsell_offer_headline_bg?: string;
  upsell_offer_headline_en?: string;
  downsell_offer_id?: string | null;
  downsell_enabled?: boolean;
  downsell_headline_bg?: string;
  downsell_headline_en?: string;
  slug?: string;
  link_mode?: string;
  link_url?: string;
}): Promise<ActionResult & { id?: string }> {
  const guard = await guardAction("website", { action: "save", summary: "Запази продукт" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const titleBg = input.title_bg.trim();
  const titleEn = input.title_en.trim() || titleBg;
  if (!titleBg) {
    return { ok: false, message: "Попълни име на продукта (BG)." };
  }

  const bg = await resolveLocaleStripeIds({
    stripe_id: input.stripe_id,
    stripe_product_id: input.stripe_product_id,
    stripe_price_id: input.stripe_price_id,
    stripe_url: input.stripe_url,
    label: "BG",
  });
  if (!bg.ok) return bg;

  const enabledEn = input.enabled_en ?? true;
  const en = await resolveLocaleStripeIds({
    stripe_id: input.stripe_id_en,
    stripe_product_id: input.stripe_product_id_en,
    stripe_price_id: input.stripe_price_id_en,
    stripe_url: input.stripe_url_en,
    label: "EN",
    optional: true,
  });
  if (!en.ok) return en;

  if (!bg.stripe_url && !bg.stripe_price_id) {
    return {
      ok: false,
      message: "За българския вариант попълни Stripe продукт или Payment Link.",
    };
  }

  if (input.id && input.upsell_offer_id === input.id) {
    return {
      ok: false,
      message: "Продуктът не може да предлага сам себе си като допълнителна оферта.",
    };
  }
  if (input.id && input.downsell_offer_id === input.id) {
    return {
      ok: false,
      message: "Продуктът не може да е свой собствен downsell.",
    };
  }
  if (
    input.upsell_offer_id &&
    input.upsell_offer_id === input.downsell_offer_id
  ) {
    return {
      ok: false,
      message: "Изберѝ различен продукт за downsell - иначе предлагаш едно и също два пъти.",
    };
  }

  const offers: ProductOfferInput = {
    offer_id: input.upsell_offer_id || null,
    offer_enabled: input.upsell_offer_enabled ?? false,
    offer_headline_bg: input.upsell_offer_headline_bg?.trim() ?? "",
    offer_headline_en: input.upsell_offer_headline_en?.trim() ?? "",
    downsell_offer_id: input.downsell_offer_id || null,
    downsell_enabled: input.downsell_enabled ?? false,
    downsell_headline_bg: input.downsell_headline_bg?.trim() ?? "",
    downsell_headline_en: input.downsell_headline_en?.trim() ?? "",
  };

  const links = await catalogLinkColumns(
    supabase,
    "site_products",
    input.id,
    titleBg,
    input,
  );

  const row: Partial<SiteProduct> = {
    ...(links ?? {}),
    title_bg: titleBg,
    title_en: titleEn,
    description_bg: input.description_bg?.trim() ?? "",
    description_en: input.description_en?.trim() ?? "",
    stripe_url: bg.stripe_url,
    stripe_product_id: bg.stripe_product_id,
    stripe_price_id: bg.stripe_price_id,
    stripe_url_en: en.stripe_url,
    stripe_product_id_en: en.stripe_product_id,
    stripe_price_id_en: en.stripe_price_id,
    price_label_bg: input.price_label_bg?.trim() ?? "",
    price_label_en: input.price_label_en?.trim() ?? "",
    image_url: input.image_url?.trim() || null,
    offer_type: "upsell" as const,
    headline_bg: input.headline_bg?.trim() ?? "",
    headline_en: input.headline_en?.trim() ?? "",
    cta_label_bg: input.cta_label_bg?.trim() ?? "",
    cta_label_en: input.cta_label_en?.trim() ?? "",
    audience_tags: [] as string[],
    purchase_tags: (input.purchase_tags ?? []).filter(Boolean),
    ...academyProductColumn(input.academy_product),
    enabled: input.enabled ?? true,
    enabled_en: enabledEn,
    updated_at: new Date().toISOString(),
  };

  if (!input.id) {
    row.sort_order = input.sort_order ?? 0;
  }

  if (input.id) {
    const { error } = await supabase.from("site_products").update(row).eq("id", input.id);
    if (error) return { ok: false, message: catalogSaveMessage(error.message) };
    const sync = await syncProductPlacement(
      supabase,
      input.id,
      titleBg,
      titleEn,
      offers,
    );
    if (!sync.ok) return sync;
    revalidateSitePaths();
    return { ...sync, id: input.id };
  }

  const { data, error } = await supabase
    .from("site_products")
    .insert(row)
    .select("id")
    .single();
  if (error) return { ok: false, message: catalogSaveMessage(error.message) };
  const productId = (data as { id: string }).id;
  const sync = await syncProductPlacement(
    supabase,
    productId,
    titleBg,
    titleEn,
    offers,
  );
  if (!sync.ok) return sync;
  revalidateSitePaths();
  return { ...sync, id: productId };
}

export async function deleteSiteProduct(id: string): Promise<ActionResult> {
  const guard = await guardAction("website", { action: "delete", summary: "Изтри продукт" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const { error } = await supabase.from("site_products").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  await supabase
    .from("site_cta_placements")
    .delete()
    .eq("key", productPlacementKey(id));
  revalidateSitePaths();
  return { ok: true };
}

// ── Programme cards (home page section „Програми“) ─────────────

function cleanLines(values: string[] | undefined): string[] {
  return (values ?? []).map((v) => v.trim()).filter(Boolean);
}

export type SiteProgramCardInput = {
  id?: string;
  badge_bg?: string;
  badge_en?: string;
  title_bg: string;
  title_en?: string;
  duration_bg?: string;
  duration_en?: string;
  price_bg?: string;
  price_en?: string;
  description_bg?: string;
  description_en?: string;
  features_bg?: string[];
  features_en?: string[];
  cta_label_bg?: string;
  cta_label_en?: string;
  href?: string;
  href_en?: string;
  purchase_tags?: string[];
  image_url?: string;
  highlight?: boolean;
  enabled?: boolean;
  enabled_en?: boolean;
  sort_order?: number;
};

export async function saveSiteProgramCard(
  input: SiteProgramCardInput,
): Promise<ActionResult & { id?: string }> {
  const guard = await guardAction("website", {
    action: "save",
    summary: "Запази картичка в „Програми“",
  });
  if (!guard.ok) return guard;

  const titleBg = input.title_bg.trim();
  if (!titleBg) return { ok: false, message: "Попълни заглавие на картичката (BG)." };
  const titleEn = input.title_en?.trim() ?? "";
  const supabase = getAdminClient();
  const row = {
    badge_bg: input.badge_bg?.trim() ?? "",
    badge_en: input.badge_en?.trim() ?? "",
    title_bg: titleBg,
    title_en: titleEn,
    duration_bg: input.duration_bg?.trim() ?? "",
    duration_en: input.duration_en?.trim() ?? "",
    price_bg: input.price_bg?.trim() ?? "",
    price_en: input.price_en?.trim() ?? "",
    description_bg: input.description_bg?.trim() ?? "",
    description_en: input.description_en?.trim() ?? "",
    features_bg: cleanLines(input.features_bg),
    features_en: cleanLines(input.features_en),
    cta_label_bg: input.cta_label_bg?.trim() ?? "",
    cta_label_en: input.cta_label_en?.trim() ?? "",
    href: input.href?.trim() ?? "",
    href_en: input.href_en?.trim() ?? "",
    purchase_tags: Array.from(
      new Set((input.purchase_tags ?? []).map((tag) => tag.trim()).filter(Boolean)),
    ),
    image_url: input.image_url?.trim() || null,
    highlight: input.highlight ?? false,
    enabled: input.enabled ?? true,
    enabled_en: input.enabled_en ?? true,
    sort_order: input.sort_order ?? 0,
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { error } = await supabase
      .from("site_program_cards")
      .update(row)
      .eq("id", input.id);
    if (error) return { ok: false, message: error.message };
    revalidateSitePaths();
    return { ok: true, id: input.id };
  }

  // A new card needs a key of its own: reusing one would hand it the Stripe
  // product and the upsell offer configured for another programme.
  const { data: existing, error: keysError } = await supabase
    .from("site_program_cards")
    .select("placement_key");
  if (keysError) return { ok: false, message: keysError.message };
  const placementKey = nextProgramPlacementKey(
    ((existing as { placement_key: string }[]) ?? []).map((r) => r.placement_key),
  );

  const { data, error } = await supabase
    .from("site_program_cards")
    .insert({ ...row, placement_key: placementKey })
    .select("id")
    .single();
  if (error) return { ok: false, message: error.message };

  // Give the button a placements row so it can later carry an upsell offer or
  // a Stripe product, like the buttons of the original three cards.
  await supabase.from("site_cta_placements").upsert(
    {
      key: placementKey,
      ...programCardPlacementLabel(titleBg, titleEn),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" },
  );

  revalidateSitePaths();
  return { ok: true, id: (data as { id: string }).id };
}

export async function deleteSiteProgramCard(id: string): Promise<ActionResult> {
  const guard = await guardAction("website", {
    action: "delete",
    summary: "Изтри картичка от „Програми“",
  });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const { data: card } = await supabase
    .from("site_program_cards")
    .select("placement_key")
    .eq("id", id)
    .single();
  const { error } = await supabase.from("site_program_cards").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };

  // The three original cards share their keys with the programme landing pages
  // („Бутони“ still lists them), so only a key this feature created is removed.
  const key = (card as { placement_key: string } | null)?.placement_key;
  if (key && !["programs_0", "programs_1", "programs_2"].includes(key)) {
    await supabase.from("site_cta_placements").delete().eq("key", key);
  }
  revalidateSitePaths();
  return { ok: true };
}

export async function reorderSiteProgramCards(ids: string[]): Promise<ActionResult> {
  const guard = await guardAction("website", {
    action: "update",
    summary: "Пренареди картичките в „Програми“",
  });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  await Promise.all(
    ids.map((id, index) =>
      supabase
        .from("site_program_cards")
        .update({ sort_order: (index + 1) * 10, updated_at: new Date().toISOString() })
        .eq("id", id),
    ),
  );
  revalidateSitePaths();
  return { ok: true };
}

/**
 * Drop the text and link typed under „Бутони“ for one card button, and show it
 * again if it was hidden there, so the card is the one thing that describes its
 * own button. Stripe stays untouched — a payment button must keep charging.
 */
export async function clearProgramCardButtonOverride(
  placementKey: string,
): Promise<ActionResult> {
  const guard = await guardAction("website", {
    action: "update",
    summary: "Изчисти настройка от „Бутони“ за картичка",
  });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const { error } = await supabase
    .from("site_cta_placements")
    .update({
      button_label_bg: "",
      button_label_en: "",
      button_url: "",
      button_url_en: "",
      button_enabled: true,
      button_enabled_en: true,
      updated_at: new Date().toISOString(),
    })
    .eq("key", placementKey);
  if (error) return { ok: false, message: error.message };
  revalidateSitePaths();
  return { ok: true };
}

export async function fetchStripeCatalog(): Promise<
  ActionResult & {
    items?: StripeCatalogItem[];
    paymentLinks?: StripePaymentLinkItem[];
  }
> {
  const guard = await guardAction(["website", "campaigns", "automations", "forms"] as const);
  if (!guard.ok) return guard;
  try {
    const { items, paymentLinks } = await getStripeCatalogForAdmin();
    return { ok: true, items, paymentLinks };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Stripe catalog failed";
    return { ok: false, message };
  }
}

export async function importStripeProduct(
  stripeProductId: string,
): Promise<ActionResult & { id?: string }> {
  const guard = await guardAction("website", { action: "create", summary: "Импортира Stripe продукт" });
  if (!guard.ok) return guard;
  const prodId = stripeProductId.trim();
  if (!prodId.startsWith("prod_")) {
    return { ok: false, message: "Невалиден Stripe Product ID." };
  }

  const supabase = getAdminClient();
  const { data: existing } = await supabase
    .from("site_products")
    .select("id")
    .or(`stripe_product_id.eq.${prodId},stripe_product_id_en.eq.${prodId}`)
    .maybeSingle();

  if (existing) {
    return { ok: true, id: (existing as { id: string }).id };
  }

  const catalog = await refreshSiteProductFromStripe(prodId);
  if (!catalog) {
    return { ok: false, message: "Продуктът не е намерен в Stripe." };
  }

  const { count } = await supabase
    .from("site_products")
    .select("id", { count: "exact", head: true });
  const sortOrder = ((count ?? 0) + 1) * 10;
  const row = siteProductRowFromStripeCatalog(catalog, sortOrder);
  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from("site_products")
    .insert({ ...row, updated_at: now })
    .select("id")
    .single();

  if (error) return { ok: false, message: error.message };
  const productId = (data as { id: string }).id;
  const sync = await syncProductPlacement(supabase, productId, row.title_bg, row.title_en);
  if (!sync.ok) return sync;
  revalidateSitePaths();
  return { ok: true, id: productId };
}

export async function syncSiteProductFromStripe(
  siteProductId: string,
): Promise<ActionResult> {
  const guard = await guardAction("website", { action: "sync", summary: "Синхронизира продукт от Stripe" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const { data: product, error } = await supabase
    .from("site_products")
    .select("*")
    .eq("id", siteProductId)
    .single();

  if (error || !product) {
    return { ok: false, message: error?.message ?? "Продуктът не е намерен." };
  }

  const stripeProductId = (product as { stripe_product_id?: string }).stripe_product_id?.trim();
  if (!stripeProductId) {
    return { ok: false, message: "Няма Stripe Product ID за синхронизация." };
  }

  const catalog = await refreshSiteProductFromStripe(stripeProductId);
  if (!catalog) {
    return { ok: false, message: "Продуктът не е намерен в Stripe." };
  }

  const { error: updateError } = await supabase
    .from("site_products")
    .update({
      stripe_price_id: catalog.stripePriceId ?? "",
      price_label_bg: catalog.priceLabel || (product as { price_label_bg: string }).price_label_bg,
      price_label_en: catalog.priceLabel || (product as { price_label_en: string }).price_label_en,
      image_url: catalog.imageUrl ?? (product as { image_url: string | null }).image_url,
      updated_at: new Date().toISOString(),
    })
    .eq("id", siteProductId);

  if (updateError) return { ok: false, message: updateError.message };
  revalidateSitePaths();
  return { ok: true };
}

export async function reorderSiteProducts(ids: string[]): Promise<ActionResult> {
  const guard = await guardAction("website", { action: "update", summary: "Пренареди продукти" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  await Promise.all(
    ids.map((id, index) =>
      supabase
        .from("site_products")
        .update({ sort_order: (index + 1) * 10, updated_at: new Date().toISOString() })
        .eq("id", id),
    ),
  );
  revalidateSitePaths();
  return { ok: true };
}

export async function saveCtaPlacement(input: {
  key: string;
  offer_id?: string | null;
  offer_headline_bg?: string;
  offer_headline_en?: string;
  offer_enabled?: boolean;
  button_label_bg?: string;
  button_label_en?: string;
  button_url?: string;
  button_url_en?: string;
  stripe_url?: string;
  stripe_id?: string;
  stripe_url_en?: string;
  stripe_id_en?: string;
  button_enabled?: boolean;
  button_enabled_en?: boolean;
}): Promise<ActionResult> {
  const guard = await guardAction("website", { action: "save", summary: "Обнови CTA на сайта" });
  if (!guard.ok) return guard;

  // Only what the caller sent is written. The buttons screen and the offer
  // screen edit different halves of the same row, and blanking the half you are
  // not looking at used to silently drop the other one's settings.
  const patch: Partial<SiteCtaPlacement> = { updated_at: new Date().toISOString() };

  if (input.offer_id !== undefined) patch.offer_id = input.offer_id || null;
  if (input.offer_headline_bg !== undefined) {
    patch.offer_headline_bg = input.offer_headline_bg.trim();
  }
  if (input.offer_headline_en !== undefined) {
    patch.offer_headline_en = input.offer_headline_en.trim();
  }
  if (input.offer_enabled !== undefined) patch.offer_enabled = input.offer_enabled;
  if (input.button_label_bg !== undefined) {
    patch.button_label_bg = input.button_label_bg.trim();
  }
  if (input.button_label_en !== undefined) {
    patch.button_label_en = input.button_label_en.trim();
  }
  if (input.button_url !== undefined) patch.button_url = input.button_url.trim();
  if (input.button_url_en !== undefined) {
    patch.button_url_en = input.button_url_en.trim();
  }
  if (input.button_enabled !== undefined) patch.button_enabled = input.button_enabled;
  if (input.button_enabled_en !== undefined) {
    patch.button_enabled_en = input.button_enabled_en;
  }

  if (input.stripe_id !== undefined || input.stripe_url !== undefined) {
    const bg = await resolveLocaleStripeIds({
      stripe_id: input.stripe_id,
      stripe_url: input.stripe_url,
      label: "BG",
      optional: true,
    });
    if (!bg.ok) return bg;
    patch.stripe_url = bg.stripe_url;
    patch.stripe_product_id = bg.stripe_product_id;
    patch.stripe_price_id = bg.stripe_price_id;
  }

  if (input.stripe_id_en !== undefined || input.stripe_url_en !== undefined) {
    const en = await resolveLocaleStripeIds({
      stripe_id: input.stripe_id_en,
      stripe_url: input.stripe_url_en,
      label: "EN",
      optional: true,
    });
    if (!en.ok) return en;
    patch.stripe_url_en = en.stripe_url;
    patch.stripe_product_id_en = en.stripe_product_id;
    patch.stripe_price_id_en = en.stripe_price_id;
  }

  const supabase = getAdminClient();
  const { error } = await supabase
    .from("site_cta_placements")
    .update(patch)
    .eq("key", input.key);
  if (error) return { ok: false, message: error.message };
  revalidateSitePaths();
  return { ok: true };
}

// ── Media uploads ───────────────────────────────────────────
//
// These actions hand out a signed Storage URL; the browser then PUTs the file
// straight to Supabase. Nothing but the descriptor crosses the Server Action
// boundary, so the 4 MB body limit and the function timeout stop applying and a
// 15 MB image uploads as reliably as a 200 KB thumbnail.

export type UploadTicketResult = ActionResult & { ticket?: MediaUploadTicket };

export async function createSiteImageUpload(
  file: MediaUploadDescriptor,
  folder: string,
): Promise<UploadTicketResult> {
  const guard = await guardAction(
    ["blog", "website", "popup", "email-footer", "forms", "campaigns", "automations", "bundles"] as const,
    { action: "upload", summary: "Качи изображение" },
  );
  if (!guard.ok) return guard;

  if (!MEDIA_FOLDERS.includes(folder as MediaFolder)) {
    return { ok: false, message: "Невалидна папка за качване." };
  }

  const result = await createImageUploadTicket(file, folder as MediaFolder);
  if (!result.ok) return { ok: false, message: result.message };
  return { ok: true, ticket: result.ticket };
}

export async function createEmailAttachmentUpload(
  file: MediaUploadDescriptor,
): Promise<UploadTicketResult> {
  const guard = await guardAction(
    ["campaigns", "automations", "email-footer"] as const,
    { action: "upload", summary: "Качи прикачен файл" },
  );
  if (!guard.ok) return guard;

  const result = await createPdfUploadTicket(file);
  if (!result.ok) return { ok: false, message: result.message };
  return { ok: true, ticket: result.ticket };
}

// ── Forms ─────────────────────────────────────────────────────

/**
 * A slug nobody else is using — checked against both the live slugs and the
 * retired ones kept for old links, so reusing a retired slug can never point
 * an old invite at a different form.
 */
async function reserveFormSlug(
  desired: string,
  excludeFormId?: string,
): Promise<string> {
  const supabase = getAdminClient();
  const base = desired || "form";
  const candidates = Array.from({ length: 50 }, (_, i) =>
    i === 0 ? base : `${base}-${i + 1}`,
  );

  // Every candidate in one request per table — checking them one by one cost
  // two round trips for each form already made from the same preset.
  const [{ data: live }, { data: retired }] = await Promise.all([
    supabase.from("form_templates").select("id, slug").in("slug", candidates),
    supabase
      .from("form_template_slugs")
      .select("form_id, slug")
      .in("slug", candidates),
  ]);
  const taken = new Set<string>();
  for (const row of (live as { id: string; slug: string }[] | null) ?? []) {
    if (row.id !== excludeFormId) taken.add(row.slug);
  }
  for (const row of (retired as { form_id: string; slug: string }[] | null) ?? []) {
    if (row.form_id !== excludeFormId) taken.add(row.slug);
  }

  return (
    candidates.find((candidate) => !taken.has(candidate)) ??
    `${base}-${Date.now().toString(36)}`
  );
}

/** Keeps a slug pointing at its form after a rename. Best effort — never fatal. */
async function rememberFormSlug(formId: string, slug: string): Promise<void> {
  if (!slug) return;
  const supabase = getAdminClient();
  const { error } = await supabase
    .from("form_template_slugs")
    .upsert({ slug, form_id: formId }, { onConflict: "slug" });
  if (error) console.error("[forms] slug history:", error.message);
}

export async function createFormFromPreset(presetKey: string): Promise<ActionResult & { id?: string }> {
  const guard = await guardAction("forms", { action: "create", summary: "Създаде форма" });
  if (!guard.ok) return guard;
  const preset = getFormPreset(presetKey);
  if (!preset) return { ok: false, message: "Шаблонът не е намерен." };

  const supabase = getAdminClient();
  const slug = await reserveFormSlug(preset.slug);

  const { data, error } = await supabase
    .from("form_templates")
    .insert({
      name: preset.name,
      slug,
      title_bg: preset.title_bg,
      title_en: preset.title_en,
      description_bg: preset.description_bg,
      description_en: preset.description_en,
      fields: forceEmailFieldsRequired(preset.fields),
      settings: preset.settings,
      email_subject_bg: preset.email_subject_bg,
      email_subject_en: preset.email_subject_en,
      email_intro_bg: preset.email_intro_bg,
      email_intro_en: preset.email_intro_en,
      enabled: true,
    })
    .select("id")
    .single();

  if (error) return { ok: false, message: error.message };
  const newId = (data as { id: string }).id;
  await rememberFormSlug(newId, slug);
  revalidatePath("/admin/forms");
  return { ok: true, id: newId, slug };
}

export async function saveFormTemplate(input: {
  id?: string;
  name: string;
  slug: string;
  title_bg: string;
  title_en: string;
  description_bg: string;
  description_en: string;
  fields: FormField[];
  settings: FormSettings;
  email_subject_bg: string;
  email_subject_en: string;
  email_intro_bg: string;
  email_intro_en: string;
  enabled: boolean;
  attachment_path?: string;
  attachment_filename?: string;
  hero_image_url?: string;
}): Promise<ActionResult & { id?: string }> {
  const guard = await guardAction("forms", { action: "save", summary: "Запази форма" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const name = input.name.trim();
  if (!name) return { ok: false, message: "Попълни име на формата." };

  const wanted = normalizeFormSlug(input.slug, name);
  if (!wanted) {
    return {
      ok: false,
      message: "Невалиден URL адрес (slug) - използвай букви и цифри.",
    };
  }
  if (emailFieldCount(input.fields) === 0) {
    return {
      ok: false,
      message: "Формата трябва да има задължително поле за имейл.",
    };
  }
  if (input.fields.some((field) => field.type === "image" && !field.image_url?.trim())) {
    return { ok: false, message: "Качи снимка във всеки блок „Снимка“ или премахни празния блок." };
  }

  for (const locale of ["bg", "en"] as const) {
    const error = thankYouButtonError(input.settings[`thank_you_button_${locale}`]);
    if (error) return { ok: false, message: `Бутон на thank you страницата (${locale.toUpperCase()}): ${error}` };
  }

  // A clash with another form silently became a Postgres unique-violation the
  // admin could do nothing about — take the next free slug instead.
  const slug = await reserveFormSlug(wanted, input.id);

  const row = {
    name,
    slug,
    title_bg: input.title_bg.trim(),
    title_en: input.title_en.trim() || input.title_bg.trim(),
    description_bg: input.description_bg.trim(),
    description_en: input.description_en.trim(),
    fields: forceEmailFieldsRequired(input.fields).map((field) =>
      field.type === "image" ? { ...field, image_url: field.image_url?.trim(), required: false } : field,
    ),
    settings: {
      ...input.settings,
      thank_you_button_bg: normalizeThankYouButton(input.settings.thank_you_button_bg),
      thank_you_button_en: normalizeThankYouButton(input.settings.thank_you_button_en),
    },
    email_subject_bg: input.email_subject_bg.trim(),
    email_subject_en: input.email_subject_en.trim() || input.email_subject_bg.trim(),
    email_intro_bg: input.email_intro_bg.trim(),
    email_intro_en: input.email_intro_en.trim(),
    enabled: input.enabled,
    attachment_path: input.attachment_path?.trim() || null,
    attachment_filename: input.attachment_filename?.trim() || null,
    hero_image_url: input.hero_image_url?.trim() || null,
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { error } = await supabase.from("form_templates").update(row).eq("id", input.id);
    if (error) return { ok: false, message: error.message };
    await rememberFormSlug(input.id, slug);
    revalidatePath("/admin/forms");
    return { ok: true, id: input.id, slug };
  }

  const { data, error } = await supabase
    .from("form_templates")
    .insert(row)
    .select("id")
    .single();
  if (error) return { ok: false, message: error.message };
  const newId = (data as { id: string }).id;
  await rememberFormSlug(newId, slug);
  revalidatePath("/admin/forms");
  return { ok: true, id: newId, slug };
}

/** One-click activate from the list — a hidden form's public link is a 404. */
export async function setFormEnabled(
  id: string,
  enabled: boolean,
): Promise<ActionResult> {
  const guard = await guardAction("forms", {
    action: "save",
    summary: enabled ? "Активира форма" : "Скри форма",
  });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const { error } = await supabase
    .from("form_templates")
    .update({ enabled, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/forms");
  return { ok: true, id };
}

export async function deleteFormTemplate(id: string): Promise<ActionResult> {
  const guard = await guardAction("forms", { action: "delete", summary: "Изтри форма" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  // The foreign key nulls trigger_form_id on delete, which leaves an enabled
  // automation that can never fire again and says nothing about it. Name them
  // instead, and let the admin retarget or switch them off first.
  const { data: dependents } = await supabase
    .from("automations")
    .select("name")
    .eq("trigger_form_id", id);
  const names = ((dependents as { name: string }[] | null) ?? []).map((a) => a.name);
  if (names.length > 0) {
    return {
      ok: false,
      message: `Формата се ползва от ${names.length} автоматизация(и): ${names.join(", ")}. Смени формата им или ги изключи, преди да я изтриеш.`,
    };
  }

  const { error } = await supabase.from("form_templates").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/forms");
  revalidatePath("/admin/automations");
  return { ok: true };
}

export async function sendFormByEmail(input: {
  formId: string;
  audience: AudienceInput;
}): Promise<ActionResult> {
  const guard = await guardAction("forms", { action: "send", summary: "Изпрати форма по имейл" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();

  const { data: row } = await supabase
    .from("form_templates")
    .select("*")
    .eq("id", input.formId)
    .maybeSingle();

  const form = row as import("@/lib/forms/types").FormTemplateRecord | null;
  if (!form) return { ok: false, message: "Формата не е намерена." };

  const audience = await resolveAudience(input.audience);
  if (audience.emails.length === 0) {
    return { ok: false, message: "Няма получатели за избраната аудитория." };
  }

  const emails = audience.emails;
  type SubRow = { id: string; email: string; name: string | null; locale: string };
  const subMap = new Map<string, SubRow>();
  for (let i = 0; i < emails.length; i += 300) {
    const { data } = await supabase
      .from("subscribers")
      .select("id, email, name, locale")
      .in("email", emails.slice(i, i + 300));
    for (const sub of (data as SubRow[] | null) ?? []) {
      subMap.set(sub.email.toLowerCase(), sub);
    }
  }

  const [footerBg, footerEn] = await Promise.all([
    getEmailFooterConfig("bg"),
    getEmailFooterConfig("en"),
  ]);

  const byLocale = new Map<"bg" | "en", string[]>();
  for (const email of emails) {
    const locale = subMap.get(email)?.locale === "en" ? "en" : "bg";
    const list = byLocale.get(locale) ?? [];
    list.push(email);
    byLocale.set(locale, list);
  }

  const sendId = crypto.randomUUID();
  let sent = 0;
  let failed = 0;

  for (const [locale, localeEmails] of byLocale) {
    const merge: Record<string, Record<string, string>> = {};
    const invites: {
      form_id: string;
      subscriber_id: string | null;
      email: string;
      token: string;
    }[] = [];
    const ready: string[] = [];

    for (const email of localeEmails) {
      const sub = subMap.get(email);
      const token = createFormInviteToken({
        f: form.id,
        e: email,
        sid: sub?.id,
      });
      if (!token) {
        failed += 1;
        continue;
      }
      invites.push({
        form_id: form.id,
        subscriber_id: sub?.id ?? null,
        email,
        token,
      });
      merge[email] = {
        name: sub?.name?.trim() || "there",
        email,
        form_url: publicFormInviteUrl(form.slug, locale, token),
        unsubscribe_url: unsubscribeLinkForEmail(email, locale) ?? "",
      };
      ready.push(email);
    }

    for (let i = 0; i < invites.length; i += 500) {
      const { error: inviteError } = await supabase
        .from("form_invitations")
        .insert(invites.slice(i, i + 500));
      if (inviteError) {
        console.error("[sendFormByEmail] invitation insert:", inviteError.message);
      }
    }

    if (ready.length === 0) continue;

    const subjectTpl = locale === "en" ? form.email_subject_en : form.email_subject_bg;
    const introTpl = locale === "en" ? form.email_intro_en : form.email_intro_bg;
    const { bodyHtml, attachments } = await buildEmailBodyForRecipient({
      html: introTpl,
      locale,
      email: "{{email}}",
      subscriberId: "{{sid}}",
      attachmentPath: form.attachment_path,
      attachmentFilename: form.attachment_filename,
    });
    const html = await buildBrandedEmail({
      bodyHtml,
      locale,
      cta: {
        label: locale === "en" ? "Open form" : "Отвори формата",
        href: "{{form_url}}",
      },
      unsubscribeHref: "{{unsubscribe_url}}",
      footerConfig: locale === "en" ? footerEn : footerBg,
      heroImageUrl: form.hero_image_url,
    });

    try {
      const formKey = `form-${form.id}-${locale}-${sendId}`;
      let res;
      try {
        res = await sendEmail({
          subject: subjectTpl,
          html,
          recipients: ready,
          attachments,
          merge,
          idempotencyKey: formKey,
        });
      } catch (error) {
        const recovered = await lookupEmailJob(formKey);
        if (!recovered?.jobId) throw error;
        res = recovered;
      }
      if (res.status === "pending" || res.status === "processing") {
        sent += ready.length;
      } else {
        sent += res.sent ?? 0;
        failed += res.failed ?? 0;
      }
    } catch {
      failed += ready.length;
    }
  }

  revalidatePath("/admin/forms");
  return {
    ok: sent > 0,
    message:
      failed > 0
        ? `Изпратено до ${sent}, неуспешно ${failed} от ${audience.emails.length}.`
        : `Формата е изпратена до ${sent} абонат(а).`,
  };
}

export async function getFormSubmissionsReport(formId: string) {
  await requireAdmin("forms");
  const submissions = await getFormSubmissions(formId);
  return { ok: true as const, submissions };
}

// ── Contacts journey ──────────────────────────────────────────
export async function cancelContactJobAction(
  localJobId: string,
): Promise<{ ok: boolean; message?: string }> {
  const guard = await guardAction("contacts", { action: "cancel", summary: "Отмени задача на контакт" });
  if (!guard.ok) return guard;
  const { cancelContactWorkerJobById } = await import("@/lib/notification-worker");
  const canceled = await cancelContactWorkerJobById(localJobId);
  revalidatePath("/admin/contacts");
  if (!canceled) {
    return { ok: false, message: "Job not found or already sent/canceled." };
  }
  return { ok: true, message: "Reminder canceled." };
}

export async function saveZoomLiveConfig(input: {
  feature_enabled: boolean;
  watch_meeting_id: string | null;
  join_url: string;
  label_bg: string;
  label_en: string;
  manual_is_live: boolean;
}): Promise<{ ok: boolean; message?: string }> {
  const guard = await guardAction("zoom", { action: "save", summary: "Обнови Zoom настройка" });
  if (!guard.ok) return guard;
  const supabase = getAdminClient();
  const { error } = await supabase
    .from("zoom_live_config")
    .update({
      feature_enabled: input.feature_enabled,
      watch_meeting_id: input.watch_meeting_id,
      join_url: input.join_url,
      label_bg: input.label_bg,
      label_en: input.label_en,
      manual_is_live: input.manual_is_live,
    })
    .eq("key", "default");

  if (error) {
    return { ok: false, message: error.message };
  }

  revalidatePath("/admin/zoom");
  revalidatePath("/bg");
  revalidatePath("/en");
  return { ok: true, message: "Настройките за „На живо“ са запазени." };
}


// ── Meta Pixel ──────────────────────────────────────────────
export async function saveMetaPixelConfig(input: {
  enabled: boolean;
  pixel_id: string;
  access_token: string;
  test_event_code: string;
  capi_enabled: boolean;
  track_page_view: boolean;
  track_view_content: boolean;
  track_lead: boolean;
  track_checkout: boolean;
  track_purchase: boolean;
  log_events: boolean;
  domain_verification?: string;
  additional_pixel_ids?: string;
  ad_account_id?: string;
  catalog_id?: string;
  notes?: string;
}): Promise<ActionResult> {
  const guard = await guardAction("meta", { action: "save", summary: "Обнови Meta Pixel" });
  if (!guard.ok) return guard;

  const pixelId = input.pixel_id.trim();
  if (pixelId && !/^\d{6,25}$/.test(pixelId)) {
    return {
      ok: false,
      message: "Pixel ID трябва да е само цифри (виж Events Manager → Data sources).",
    };
  }

  const extraRaw = (input.additional_pixel_ids ?? "").trim();
  const extraIds = extraRaw ? extraRaw.split(/[\s,;]+/).filter(Boolean) : [];
  const badExtra = extraIds.find((id) => !/^\d{6,25}$/.test(id));
  if (badExtra) {
    return {
      ok: false,
      message: `Допълнителен Pixel ID „${badExtra}“ не е валиден - само цифри, разделени със запетая.`,
    };
  }

  const supabase = getAdminClient();
  const { error } = await supabase
    .from("meta_pixel_config")
    .update({
      enabled: input.enabled,
      pixel_id: pixelId,
      access_token: input.access_token.trim(),
      test_event_code: input.test_event_code.trim(),
      capi_enabled: input.capi_enabled,
      track_page_view: input.track_page_view,
      track_view_content: input.track_view_content,
      track_lead: input.track_lead,
      track_checkout: input.track_checkout,
      track_purchase: input.track_purchase,
      log_events: input.log_events,
      domain_verification: (input.domain_verification ?? "").trim(),
      additional_pixel_ids: extraIds.join(", "),
      ad_account_id: (input.ad_account_id ?? "").trim(),
      catalog_id: (input.catalog_id ?? "").trim(),
      notes: (input.notes ?? "").trim(),
      updated_at: new Date().toISOString(),
    })
    .eq("key", "default");

  if (error) {
    return { ok: false, message: error.message };
  }

  invalidateMetaPixelCache();
  revalidatePath("/admin/meta");
  // The pixel renders from the site layout, so every prerendered page under it
  // (home, blog, programs) has to be rebuilt — not just /bg and /en.
  revalidatePath("/[locale]", "layout");
  return { ok: true, message: "Настройките за Meta пиксела са запазени." };
}

/** Sends a Lead event to Meta so the admin can confirm the connection works. */
export async function sendMetaTestEvent(): Promise<ActionResult> {
  const guard = await guardAction("meta", { action: "send", summary: "Изпрати тестов Meta event" });
  if (!guard.ok) return guard;

  const result = await sendMetaEvent({
    eventName: "Lead",
    eventId: `admin_test_${Date.now()}`,
    eventSourceUrl: `${publicSiteOrigin()}/bg`,
    source: "server",
    user: { email: "test@healthyandconfident.co.uk", firstName: "Test" },
    custom: { contentName: "Admin test event" },
  });

  revalidatePath("/admin/meta");

  if (result.status === "skipped") {
    return {
      ok: false,
      message:
        result.error === "capi_disabled"
          ? "Conversions API не е активен - попълни Pixel ID и Access token и включи пиксела."
          : `Събитието беше пропуснато: ${result.error ?? "неизвестна причина"}.`,
    };
  }

  if (!result.ok) {
    return { ok: false, message: `Meta върна грешка: ${result.error}` };
  }

  return {
    ok: true,
    message:
      "Тестовото събитие е изпратено. Провери го в Events Manager → Test events (до 1-2 минути).",
  };
}
