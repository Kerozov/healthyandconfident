import type { EmailSignatureLink } from "@/lib/email/signature-links";
import type { CampaignTheme } from "@/lib/site/campaign-theme";
import type { SiteContactLink } from "@/lib/site/contact-links";
import type { ThankYouButton } from "@/lib/site/thank-you-button";

export type Locale = "bg" | "en";

export type BlogPost = {
  id: string;
  locale: Locale;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  cover_image: string | null;
  author: string;
  tags: string[];
  seo_title: string | null;
  seo_description: string | null;
  reading_minutes: number;
  status: "draft" | "published";
  featured: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Subscriber = {
  id: string;
  email: string;
  name: string | null;
  first_name: string | null;
  last_name: string | null;
  facebook_url: string | null;
  phone: string | null;
  locale: Locale;
  source: string;
  status: "subscribed" | "unsubscribed";
  tags: string[];
  consent: boolean;
  notes: string | null;
  /** CRM status (migration 088) — absent until the migration has run. */
  crm_status_id?: string | null;
  crm_status_comment?: string | null;
  crm_status_changed_at?: string | null;
  crm_status_changed_by?: string | null;
  created_at: string;
  updated_at: string;
};

/** A status the main admin defines; people in the list carry one of them. */
export type ContactStatus = {
  id: string;
  name: string;
  color: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

/** Migration 090 — the entry questionnaire in the site menu and under the programmes. */
export type SiteQuestionnaireCta = {
  id: "home";
  form_slug: string;
  show_in_nav: boolean;
  show_on_home: boolean;
  show_en: boolean;
  nav_label_bg: string;
  nav_label_en: string;
  eyebrow_bg: string;
  eyebrow_en: string;
  title_bg: string;
  title_en: string;
  text_bg: string;
  text_en: string;
  button_bg: string;
  button_en: string;
  image_url: string | null;
  updated_at: string;
};

export type SubscriberHistoryKind = "status" | "groups" | "sync" | "email";

/** One line in a person's history: a status change, a group edit or a sync. */
export type SubscriberHistoryEntry = {
  id: string;
  subscriber_id: string;
  kind: SubscriberHistoryKind;
  status_id: string | null;
  status_name: string | null;
  status_color: string | null;
  previous_status_name: string | null;
  comment: string | null;
  details: Record<string, unknown>;
  actor_id: string | null;
  actor_name: string;
  created_at: string;
};

/** Where a pull-based integration (e.g. FunnelBrand) stopped last time. */
export type IntegrationSyncState = {
  integration: string;
  /** Newest upstream `created_at` already seen — sent back as `since`. */
  last_cursor: string | null;
  last_run_at: string | null;
  last_created: number;
  last_updated: number;
  last_skipped: number;
  last_error: string | null;
  /** Integration-specific choices, e.g. FunnelBrand's funnel → segment routing. */
  settings?: Record<string, unknown> | null;
  updated_at: string;
};

export type SegmentGroup = {
  id: string;
  name: string;
  description: string | null;
  parent_id: string | null;
  created_at: string;
};

export type Segment = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  group_id: string | null;
  created_at: string;
};

export type PopupConfig = {
  id: string;
  locale: Locale;
  enabled: boolean;
  title: string;
  message: string;
  cta_label: string;
  success_message: string;
  success_button?: ThankYouButton | null;
  checkout_button?: ThankYouButton | null;
  image_url: string | null;
  segment_tag: string;
  delay_seconds: number;
  updated_at: string;
};

export type EmailFooterConfig = {
  id: string;
  locale: Locale;
  signature_enabled: boolean;
  signature_image_url: string | null;
  signature_closing: string;
  signature_name: string;
  signature_title: string;
  signature_email: string;
  signature_phone: string;
  signature_links: EmailSignatureLink[];
  brand_name: string;
  brand_color: string;
  website_url: string;
  footer_email: string;
  footer_phone: string;
  address_line1: string;
  address_line2: string;
  facebook_url: string | null;
  youtube_url: string | null;
  disclaimer: string;
  preferences_url: string | null;
  header_enabled: boolean;
  header_title: string;
  header_tagline: string;
  header_subtitle: string;
  header_image_url: string | null;
  header_image_full_width: boolean;
  header_size: EmailHeaderSize;
  header_bg_color: string;
  copyright_enabled: boolean;
  updated_at: string;
};

export type EmailHeaderSize = "compact" | "normal" | "large";

export type AutomationTrigger =
  | "purchase"
  | "new_subscriber"
  | "form_submit"
  | "segment_entry";

export type AutomationChannel = "email" | "sms";

/** @deprecated Legacy table — use Automation */
export type AutomatedEmail = {
  id: string;
  trigger: "registration" | "purchase";
  locale: Locale;
  enabled: boolean;
  subject: string;
  html: string;
  updated_at: string;
};

export type Automation = {
  id: string;
  name: string;
  channel: AutomationChannel;
  trigger_event: AutomationTrigger;
  enabled: boolean;
  segment_keys: string[];
  /** Target everyone in these groups (includes nested subgroups). */
  group_ids: string[];
  /** any = OR between rules, all = AND (every group/segment required). */
  audience_logic: "any" | "all";
  exclude_group_ids: string[];
  exclude_segment_keys: string[];
  /** When trigger is purchase — only fire if buyer purchased one of these products (empty = any). */
  purchase_product_ids: string[];
  /** Optional signup origin filter (popup, form slug, free menu, etc.). Empty = any. */
  signup_sources: string[];
  /** new | existing_registered | manual | import — empty uses legacy new_subscribers_only */
  subscriber_origins: string[];
  new_subscribers_only: boolean;
  /** When trigger is form_submit — which form starts this chain. */
  trigger_form_id: string | null;
  /** Choice-question filters (include / exclude). Empty = any answers. */
  form_answer_conditions: import("@/lib/automation/form-conditions").FormAnswerCondition[];
  after_automation_id: string | null;
  delay_days: number;
  /** Minutes after previous automation (or event) when delay_days is 0 */
  delay_minutes: number;
  /** Local send time (Europe/Sofia) on the target day, HH:MM */
  send_time: string;
  /** Optional fixed calendar date — overrides delay_days when set */
  send_date: string | null;
  subject_bg: string;
  html_bg: string;
  subject_en: string;
  html_en: string;
  cta_label_bg: string;
  cta_url_bg: string;
  cta_label_en: string;
  cta_url_en: string;
  attachment_path_bg: string | null;
  attachment_filename_bg: string | null;
  attachment_path_en: string | null;
  attachment_filename_en: string | null;
  hero_image_url_bg: string | null;
  hero_image_url_en: string | null;
  sms_bg: string;
  sms_en: string;
  /** Include the global email signature block for this automation's sends. */
  signature_enabled: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type AutomationDelivery = {
  id: string;
  automation_id: string;
  subscriber_id: string | null;
  email: string;
  phone: string | null;
  channel: AutomationChannel;
  status: "scheduled" | "sent" | "failed" | "skipped" | "canceled";
  worker_job_id: string | null;
  error: string | null;
  scheduled_for: string | null;
  sent_at: string;
  recipient_status: string | null;
  opened_at: string | null;
  delivered_at: string | null;
  click_count: number;
  first_clicked_at: string | null;
  last_synced_at: string | null;
};

/** Migration 078 — a "didn't receive" issue hidden from Statistics. */
export type DeliveryIssueIgnore = {
  automation_id: string;
  email: string;
  ignored_at: string;
  ignored_by: string | null;
};

export type AutomationStats = {
  sent_count: number;
  scheduled_count: number;
  failed_count: number;
  opened_count: number;
  delivered_count: number;
  bounced_count: number;
  not_opened_count: number;
  clicked_count: number;
  unique_clickers_count: number;
  total_clicks: number;
  last_synced_at: string | null;
};

export type CampaignDelivery = {
  id: string;
  campaign_id: string;
  subscriber_id: string | null;
  email: string;
  worker_job_id: string | null;
  status: "scheduled" | "sent" | "failed" | "canceled";
  recipient_status: string | null;
  opened_at: string | null;
  delivered_at: string | null;
  click_count: number;
  first_clicked_at: string | null;
  sent_at: string;
  last_synced_at: string | null;
};

export type CampaignStatus =
  | "draft"
  | "queued"
  | "sending"
  | "sent"
  | "scheduled"
  | "failed"
  | "partial"
  | "canceled";

export type EmailCampaign = {
  id: string;
  subject: string;
  html: string;
  cta_label: string;
  cta_url: string;
  locale: Locale | null;
  segment_tag: string;
  recipients_count: number;
  worker_job_id: string | null;
  status: CampaignStatus;
  scheduled_at: string | null;
  sent_at: string | null;
  error: string | null;
  created_at: string;
  // tracking (synced from the worker)
  sent_count: number;
  failed_count: number;
  opened_count: number;
  machine_opened_count: number;
  delivered_count: number;
  not_opened_count: number;
  bounced_count: number;
  total_count: number;
  clicked_count: number;
  last_synced_at: string | null;
  parent_campaign_id: string | null;
  target_tags: string[] | null;
  attachment_path: string | null;
  attachment_filename: string | null;
  hero_image_url: string | null;
  /** Include the global email signature block in this campaign's send. */
  signature_enabled: boolean;
  /** Only on drafts: the audience and send time picked in the editor. */
  draft_state?: EmailCampaignDraftState | null;
};

export type EmailCampaignDraftState = {
  audience: AudienceInput;
  /** Raw datetime-local value, Europe/Sofia wall clock; "" = send right away. */
  scheduled_at: string;
};

export type AudienceMode = "segment" | "tags";

export type AudienceInput = {
  mode: AudienceMode;
  /** @deprecated Use segment_keys */
  segment_key?: string;
  /** One or more segments (OR) — subscriber must match at least one. */
  segment_keys?: string[];
  /** Groups (OR) — expands to all segments in each group and nested subgroups. */
  group_ids?: string[];
  tags?: string[];
  locale?: "bg" | "en" | "";
  /** Never send to subscribers in these segments, whatever the include rules say. */
  exclude_segment_keys?: string[];
  /** Never send to subscribers in these groups (and their nested subgroups). */
  exclude_group_ids?: string[];
};

export type SmsCampaignStatus =
  | "draft"
  | "queued"
  | "scheduled"
  | "sending"
  | "sent"
  | "failed"
  | "partial"
  | "canceled";

export type SmsCampaign = {
  id: string;
  message: string;
  segment_tag: string;
  recipients_count: number;
  /** Worker job id — source of truth for delivery status */
  provider_ref: string | null;
  status: SmsCampaignStatus;
  sent_count: number;
  failed_count: number;
  scheduled_at: string | null;
  sent_at: string | null;
  error: string | null;
  created_at: string;
};

export type SiteSectionKey = "events" | "products" | "videos" | "guides" | "programs";

export type SiteSection = {
  key: SiteSectionKey;
  enabled: boolean;
  title_bg: string;
  title_en: string;
  updated_at: string;
};

export type SiteEvent = {
  id: string;
  title_bg: string;
  title_en: string;
  description_bg: string;
  description_en: string;
  url: string;
  /** English registration link. Empty falls back to `url`. */
  url_en: string;
  image_url: string | null;
  event_date: string | null;
  offer_id: string | null;
  offer_headline_bg: string;
  offer_headline_en: string;
  offer_enabled: boolean;
  enabled: boolean;
  /** When false, the event is hidden on the English site. */
  enabled_en: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type ZoomLiveConfig = {
  key: string;
  feature_enabled: boolean;
  watch_meeting_id: string | null;
  join_url: string;
  label_bg: string;
  label_en: string;
  manual_is_live: boolean;
  is_live: boolean;
  active_meeting_id: string | null;
  active_topic: string | null;
  live_started_at: string | null;
  updated_at: string;
};

export type ZoomWebhookLog = {
  id: string;
  zoom_event: string;
  meeting_id: string | null;
  email: string | null;
  status: string;
  detail: string | null;
  created_at: string;
};

export type ZoomSessionEvent = {
  id: string;
  contact_id: string | null;
  meeting_id: string;
  email: string | null;
  participant_name: string | null;
  join_time: string | null;
  leave_time: string;
  duration_minutes: number;
  zoom_event: string | null;
  created_at: string;
};

export type SiteVideo = {
  id: string;
  title_bg: string;
  title_en: string;
  youtube_url: string;
  enabled: boolean;
  /** When false, the video is hidden on the English site. */
  enabled_en: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type OfferType = "upsell" | "downsell";

export type SiteProduct = {
  id: string;
  /**
   * Readable piece of the product's own URL — `/bg/products/<slug>`. Optional
   * on the type: the column arrives with migration 067, and a row without one
   * is addressed by its id instead.
   */
  slug?: string | null;
  /** Where this product's cards and buttons lead. See `CatalogLinkMode`. */
  link_mode?: string | null;
  /** Target for `link_mode = "custom"`. */
  link_url?: string | null;
  title_bg: string;
  title_en: string;
  description_bg: string;
  description_en: string;
  stripe_url: string;
  stripe_product_id: string;
  stripe_price_id: string;
  stripe_url_en: string;
  stripe_product_id_en: string;
  stripe_price_id_en: string;
  price_label_bg: string;
  price_label_en: string;
  image_url: string | null;
  offer_type: OfferType;
  headline_bg: string;
  headline_en: string;
  cta_label_bg: string;
  cta_label_en: string;
  audience_tags: string[];
  /** Tags applied to subscriber when this product is purchased */
  purchase_tags: string[];
  /** Academy product (slug) whose course code a buyer gets — `{{course_code}}`. */
  academy_product?: string | null;
  enabled: boolean;
  /** When false, the product is hidden on the English site and in EN emails. */
  enabled_en: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

/**
 * One card in the home page section „Програми“.
 *
 * `placement_key` is the `site_cta_placements` key of the card's button, so a
 * card keeps the Stripe wiring and the upsell offer already configured for it
 * under „Бутони“. New cards get the next free `programs_<n>`.
 */
export type SiteProgramCard = {
  id: string;
  placement_key: string;
  badge_bg: string;
  badge_en: string;
  title_bg: string;
  title_en: string;
  duration_bg: string;
  duration_en: string;
  price_bg: string;
  price_en: string;
  description_bg: string;
  description_en: string;
  features_bg: string[];
  features_en: string[];
  cta_label_bg: string;
  cta_label_en: string;
  /** Our own path („/programs/…“, „#contact“) or an external https link. */
  href: string;
  href_en: string;
  /**
   * „Групи след покупка“: segment keys the buyer joins after paying from this
   * programme's buttons, so the automations of those groups start (migration 095).
   */
  purchase_tags: string[];
  image_url: string | null;
  /** Renders the card outlined and slightly larger — one per section. */
  highlight: boolean;
  enabled: boolean;
  /** When false, the card is hidden on the English site. */
  enabled_en: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type SiteGuide = {
  id: string;
  /**
   * Readable piece of the guide's own URL — `/bg/guides/<slug>`. Optional on
   * the type: the column arrives with migration 067, and a row without one is
   * addressed by its id instead.
   */
  slug?: string | null;
  /** Where this guide's cards and buttons lead. See `CatalogLinkMode`. */
  link_mode?: string | null;
  /** Target for `link_mode = "custom"`. */
  link_url?: string | null;
  title_bg: string;
  title_en: string;
  description_bg: string;
  description_en: string;
  stripe_url: string;
  stripe_product_id: string;
  stripe_price_id: string;
  stripe_url_en: string;
  stripe_product_id_en: string;
  stripe_price_id_en: string;
  price_label_bg: string;
  price_label_en: string;
  image_url: string | null;
  /** Segment keys applied to subscriber after successful payment */
  purchase_tags: string[];
  /** Academy product (slug) whose course code a buyer gets — `{{course_code}}`. */
  academy_product?: string | null;
  enabled: boolean;
  /** When false, the guide is hidden on the English site and in EN emails. */
  enabled_en: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

/**
 * A Black Friday discount on something the site already sells (migration 096).
 * `item_key` is `product:<id>`, `guide:<id>` or `program:<button key>`; the
 * regular price is read from Stripe at the moment of sale.
 */
export type BlackFridayDiscount = {
  item_key: string;
  discount_type: "percent" | "amount" | "price";
  /** Percent, or euro — `numeric`, so PostgREST may hand it over as a string. */
  discount_value: number;
  enabled: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

/** Several catalog items sold together for one price (migration 096). */
export type BlackFridayBundle = {
  id: string;
  title_bg: string;
  title_en: string;
  description_bg: string;
  description_en: string;
  badge_bg: string;
  badge_en: string;
  item_keys: string[];
  price_type: "percent" | "price";
  price_value: number;
  enabled: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

/** Single-row campaign settings for the Black Friday page and top banner. */
export type SiteBlackFridayConfig = {
  id: string;
  enabled: boolean;
  /** End of the offers — prices revert after this instant. */
  deadline: string | null;
  /** Until this instant the page shows only the early-access signup. */
  early_access_deadline: string | null;
  /** Slug of the form the early-access signup opens. */
  early_access_form_slug: string;
  /** Secret for `/black-friday?early=<key>` — shows the offers before the public start. */
  early_access_key: string;
  banner_text_bg: string;
  banner_text_en: string;
  /** Site path without the locale — the banner links to `/{locale}<this>`. */
  banner_href: string;
  /** Group assigned to buyers after a confirmed Black Friday payment. */
  purchase_segment_key: string | null;
  /** Season the campaign is dressed for (migration 102); missing on rows read before it. */
  theme?: CampaignTheme;
  /** Santa gift (migration 103): one item at a special price for a few minutes per visitor. */
  santa_enabled?: boolean;
  santa_item_key?: string | null;
  santa_price?: number | string | null;
  santa_minutes?: number;
  santa_delay_seconds?: number;
  updated_at: string;
};

export type SiteCtaPlacement = {
  key: string;
  label_bg: string;
  label_en: string;
  offer_id: string | null;
  offer_headline_bg: string;
  offer_headline_en: string;
  offer_enabled: boolean;
  /**
   * Second chance offered when the visitor declines the upsell above.
   * Optional on the type: the columns arrive with migration 048, so rows read
   * before it runs simply have them undefined.
   */
  downsell_offer_id?: string | null;
  downsell_headline_bg?: string;
  downsell_headline_en?: string;
  downsell_enabled?: boolean;
  /** Override visible button text (empty = default from page content). */
  button_label_bg: string;
  button_label_en: string;
  /** Override link: Stripe, WhatsApp, #section (empty = default from page content). */
  button_url: string;
  button_url_en: string;
  stripe_url: string;
  stripe_product_id: string;
  stripe_price_id: string;
  stripe_url_en: string;
  stripe_product_id_en: string;
  stripe_price_id_en: string;
  /** When false, the button is hidden on the Bulgarian site. */
  button_enabled: boolean;
  /** When false, the button is hidden on the English site. */
  button_enabled_en: boolean;
  updated_at: string;
};

export type SiteVisit = {
  id: string;
  created_at: string;
  event: "pageview" | "lead" | "checkout";
  visitor_id: string;
  session_id: string;
  path: string;
  locale: string | null;
  referrer_host: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  source: string;
  device: "mobile" | "tablet" | "desktop";
};

export type AdminUserRole = "owner" | "member";

export type AdminUser = {
  id: string;
  username: string;
  display_name: string;
  password_hash: string | null;
  role: AdminUserRole;
  screens: string[];
  active: boolean;
  notification_email: string | null;
  notify_form_submissions: boolean;
  notify_new_subscribers: boolean;
  last_login_at: string | null;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
};

export type AdminAuditLog = {
  id: string;
  actor_id: string | null;
  actor_username: string;
  actor_name: string;
  screen: string;
  action: string;
  summary: string;
  entity_type: string | null;
  entity_id: string | null;
  created_at: string;
};

export type SiteContactConfig = {
  id: string;
  messenger_url: string;
  messenger_enabled: boolean;
  email: string;
  phone: string;
  phone_href: string;
  whatsapp_url: string;
  extra_links: SiteContactLink[];
  updated_at: string;
};
