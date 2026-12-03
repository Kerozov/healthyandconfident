"use client";

import { useEffect, useState, useTransition, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  RefreshCw,
  Send,
  Trash2,
  MailOpen,
  CornerDownRight,
  Loader2,
  ChevronDown,
  ChevronUp,
  Ban,
  Eye,
  FileText,
  MousePointerClick,
  Pencil,
} from "lucide-react";
import type { EmailCampaign, CampaignStatus, SiteGuide, SiteProduct } from "@/lib/supabase/types";
import type { FormTemplateRecord } from "@/lib/forms/types";
import { EmailTemplatePreview } from "@/components/admin/email-template-preview";
import { emailBodyLinks } from "@/lib/email/body-links";
import {
  syncAllEmailCampaigns,
  syncEmailCampaign,
  resendToNonOpeners,
  deleteEmailCampaign,
  cancelEmailCampaign,
  getCampaignRecipientReport,
} from "@/app/(admin)/admin/actions";
import { CampaignCtaEditor } from "@/components/admin/campaign-cta-editor";
import { CopyEmailButton } from "@/components/admin/email-clipboard";
import { copiedEmailFromCampaign } from "@/lib/email/content-clipboard";
import type { RecipientRow } from "@/lib/worker/email";
import { formatDate } from "@/lib/utils";
import { formatScheduledAt } from "@/lib/datetime";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<CampaignStatus, string> = {
  draft: "bg-ink/10 text-ink-soft",
  queued: "bg-gold-400/20 text-gold-500",
  scheduled: "bg-gold-400/20 text-gold-500",
  sending: "bg-gold-400/20 text-gold-500",
  sent: "bg-forest-500/15 text-forest-600",
  partial: "bg-coral-300/30 text-coral-600",
  failed: "bg-coral-500/15 text-coral-600",
  canceled: "bg-ink/10 text-ink-soft",
};

const STATUS_LABEL: Record<CampaignStatus, string> = {
  draft: "Чернова",
  queued: "Чака",
  scheduled: "Насрочена",
  sending: "Изпраща се…",
  sent: "Изпратена",
  partial: "Частично",
  failed: "Неуспешна",
  canceled: "Отменена",
};

const RECIPIENT_STATUS_STYLES: Record<string, string> = {
  clicked: "text-forest-600 bg-forest-500/10",
  opened: "text-forest-600 bg-forest-500/10",
  delivered: "text-forest-600 bg-forest-500/10",
  sent: "text-ink-soft bg-ink/5",
  pending: "text-gold-600 bg-gold-400/15",
  bounced: "text-coral-600 bg-coral-500/15",
  complained: "text-coral-600 bg-coral-500/15",
  failed: "text-coral-600 bg-coral-500/15",
};

const RECIPIENT_STATUS_LABEL: Record<string, string> = {
  pending: "чака",
  sent: "изпратен",
  delivered: "доставен",
  opened: "отворил",
  clicked: "кликнал",
  bounced: "върнат",
  complained: "спам",
  failed: "не тръгна",
  canceled: "отменен",
};

type SectionId = "drafts" | "upcoming" | "sent" | "stopped";

const SECTIONS: { id: SectionId; title: string; hint: string; dot: string }[] = [
  {
    id: "drafts",
    title: "Чернови",
    hint: "Запазени, но още неизпратени. Отвори, довърши и изпрати.",
    dot: "bg-ink/30",
  },
  {
    id: "upcoming",
    title: "Предстоящи",
    hint: "Насрочени или тръгват в момента. Може да се отменят.",
    dot: "bg-gold-500",
  },
  {
    id: "sent",
    title: "Изпратени",
    hint: "Най-новите са първи.",
    dot: "bg-forest-500",
  },
  {
    id: "stopped",
    title: "Отменени и неуспешни",
    hint: "Не са стигнали до никого. Текстът им може да се копира в нова кампания.",
    dot: "bg-coral-400",
  },
];

/** Sent campaigns shown before "Покажи и по-старите". */
const SENT_PREVIEW = 10;

function sectionOf(c: EmailCampaign): SectionId {
  if (c.status === "draft") return "drafts";
  if (c.status === "scheduled" || c.status === "queued" || c.status === "sending") {
    return "upcoming";
  }
  // Cancelled half-way or failed after some went out: people got it, so it
  // belongs with the sent ones and their numbers.
  if ((c.status === "canceled" || c.status === "failed") && c.sent_count === 0) {
    return "stopped";
  }
  return "sent";
}

/** "2026-12-10T09:00" (Sofia wall clock, as typed in the editor) → "10.12.2026 в 09:00". */
function draftTimeLabel(value: string): string {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]} в ${m[4]}` : value;
}

function CampaignSection({
  id,
  count,
  children,
}: {
  id: SectionId;
  count: number;
  children: React.ReactNode;
}) {
  const section = SECTIONS.find((s) => s.id === id)!;
  return (
    <section id={`campaigns-${id}`} aria-labelledby={`campaigns-${id}-title`} className="scroll-mt-6">
      <div className="mb-3 flex items-baseline gap-2 border-b border-ink/10 pb-2">
        <span className={cn("h-2.5 w-2.5 shrink-0 self-center rounded-full", section.dot)} aria-hidden />
        <h3 id={`campaigns-${id}-title`} className="font-display text-base font-semibold text-ink">
          {section.title}
        </h3>
        <span className="text-sm text-ink-soft/70">{count}</span>
        <p className="ml-auto hidden text-xs text-ink-soft/70 sm:block">{section.hint}</p>
      </div>
      {children}
    </section>
  );
}

function openRate(c: EmailCampaign) {
  const base = c.sent_count || c.recipients_count;
  if (!base) return 0;
  return Math.round((c.opened_count / base) * 100);
}

function clickRate(c: EmailCampaign) {
  const base = c.sent_count || c.recipients_count;
  if (!base) return 0;
  return Math.round(((c.clicked_count ?? 0) / base) * 100);
}

function audienceLabel(c: EmailCampaign) {
  if (c.target_tags?.length) {
    // Exclusions live only in segment_tag (" · без:key1,key2"), so carry them over.
    const without = c.segment_tag.match(/ · без:.*$/)?.[0] ?? "";
    return `tags: ${c.target_tags.join(", ")}${without}`;
  }
  return c.segment_tag;
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  tone?: "good" | "bad" | "muted" | "warn";
}) {
  return (
    <div className="min-w-[64px]">
      <p
        className={cn(
          "font-display text-lg font-semibold leading-none",
          tone === "good" && "text-forest-600",
          tone === "bad" && "text-coral-600",
          tone === "warn" && "text-gold-600",
          tone === "muted" && "text-ink-soft",
        )}
      >
        {value}
      </p>
      <p className="mt-1 text-[11px] uppercase tracking-wider text-ink-soft/60">
        {label}
      </p>
    </div>
  );
}

function RecipientStatusBadge({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-[11px] font-medium",
        RECIPIENT_STATUS_STYLES[status] ?? "bg-ink/5 text-ink-soft",
      )}
    >
      {RECIPIENT_STATUS_LABEL[status] ?? status}
    </span>
  );
}

function shortHref(href: string): string {
  return href.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
}

/**
 * The button the reader clicks, read from the email itself. Campaigns made
 * with the block editor keep it in the body, and the admin used to show them
 * an empty "button" form, as if the email had none. The form stays for
 * campaigns sent with the separate bottom button, whose link can still move.
 */
function EmailBodyButtons({ html }: { html: string }) {
  const links = emailBodyLinks(html);
  const shown = links.slice(0, 5);
  const title =
    links.length === 0
      ? "В имейла няма бутон или линк"
      : links[0].kind === "link"
        ? links.length === 1
          ? "Линк в имейла"
          : "Линкове в имейла"
        : links.length === 1
          ? "Бутон в имейла"
          : "Бутони в имейла";
  return (
    <div className="mt-4 rounded-xl border border-gold-400/30 bg-gold-400/5 px-4 py-3">
      <div className="flex items-start gap-2">
        <MousePointerClick className="mt-0.5 h-4 w-4 shrink-0 text-gold-500" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">{title}</p>
          {shown.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {shown.map((l) => (
                <li
                  key={`${l.label}|${l.href}`}
                  className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
                >
                  {l.kind === "button" ? (
                    <span className="rounded-lg bg-forest-600 px-3 py-1 text-xs font-semibold text-white">
                      {l.label || "Бутон"}
                    </span>
                  ) : (
                    <span className="font-medium text-ink">{l.label || "линк"}</span>
                  )}
                  <span className="text-ink-soft/60" aria-hidden>
                    →
                  </span>
                  <a
                    href={l.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 break-all text-xs text-forest-700 underline underline-offset-2 hover:text-forest-900"
                  >
                    {shortHref(l.href)}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {links.length > shown.length && (
            <p className="mt-1.5 text-xs text-ink-soft/70">
              и още {links.length - shown.length} — виж целия имейл.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export function CampaignsTable({
  campaigns,
  products = [],
  guides = [],
  forms = [],
  onOpenDraft,
}: {
  campaigns: EmailCampaign[];
  products?: SiteProduct[];
  guides?: SiteGuide[];
  forms?: FormTemplateRecord[];
  /** Opens a saved draft in the campaign editor. */
  onOpenDraft?: (draft: EmailCampaign) => void;
}) {
  const router = useRouter();
  // Two transitions: the refresh of every campaign runs on its own, so the
  // buttons of each campaign stay usable while it does (it used to grey them
  // all out for as long as the refresh took).
  const [syncingAll, startSyncAll] = useTransition();
  const [pending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  /** Ref, not state: the one-shot sync must not trigger an extra render. */
  const autoSyncedRef = useRef(false);
  const [note, setNote] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [recipients, setRecipients] = useState<RecipientRow[] | null>(null);
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [showAllSent, setShowAllSent] = useState(false);
  const [showStopped, setShowStopped] = useState(false);

  const hasWorkerJobs = campaigns.some((c) => c.worker_job_id);

  const refreshAll = useCallback(() => {
    setNote(null);
    startSyncAll(async () => {
      const res = await syncAllEmailCampaigns();
      if (res.message) setNote(res.message);
      router.refresh();
    });
  }, [router]);

  useEffect(() => {
    if (autoSyncedRef.current || !hasWorkerJobs) return;
    autoSyncedRef.current = true;
    refreshAll();
  }, [hasWorkerJobs, refreshAll]);

  function syncOne(id: string) {
    setBusyId(id);
    setNote(null);
    startTransition(async () => {
      await syncEmailCampaign(id);
      router.refresh();
      setBusyId(null);
    });
  }

  function resend(c: EmailCampaign) {
    if (
      !confirm(
        `Да изпратя ли „${c.subject}“ пак на ${c.not_opened_count} души, които не са го отворили? Върнатите адреси не влизат.`,
      )
    )
      return;
    setBusyId(c.id);
    setNote(null);
    startTransition(async () => {
      const res = await resendToNonOpeners({ campaignId: c.id });
      setNote(res.message ?? null);
      router.refresh();
      setBusyId(null);
    });
  }

  function remove(c: EmailCampaign) {
    const what =
      c.status === "draft"
        ? `черновата „${c.subject.trim() || "без тема"}“`
        : `кампанията „${c.subject}“`;
    if (!confirm(`Да изтрия ли ${what}? Не може да се върне.`)) return;
    setBusyId(c.id);
    startTransition(async () => {
      await deleteEmailCampaign(c.id);
      router.refresh();
      setBusyId(null);
    });
  }

  function cancel(c: EmailCampaign) {
    if (
      !confirm(
        `Да отменя ли „${c.subject}“? Никой няма да получи този имейл.`,
      )
    ) {
      return;
    }
    setBusyId(c.id);
    setNote(null);
    startTransition(async () => {
      const res = await cancelEmailCampaign(c.id);
      setNote(res.message ?? null);
      router.refresh();
      setBusyId(null);
    });
  }

  async function toggleRecipients(campaignId: string) {
    if (expandedId === campaignId) {
      setExpandedId(null);
      setRecipients(null);
      return;
    }
    setExpandedId(campaignId);
    setLoadingRecipients(true);
    setRecipients(null);
    const res = await getCampaignRecipientReport(campaignId);
    setLoadingRecipients(false);
    if (res.ok) setRecipients(res.recipients);
    else setRecipients([]);
  }

  function renderCard(c: EmailCampaign) {
    const rate = openRate(c);
    const ctr = clickRate(c);
    const isResend = Boolean(c.parent_campaign_id);
    const canResend =
      Boolean(c.worker_job_id) &&
      ["sent", "partial"].includes(c.status) &&
      c.not_opened_count > 0;
    const canCancel = ["scheduled", "queued"].includes(c.status);
    const rowBusy = busyId === c.id && pending;
    const isExpanded = expandedId === c.id;
    const total = c.total_count || c.recipients_count;
    // Not sent yet: a row of zeros and a red "failed" said nothing useful.
    const waiting = canCancel;
    const notSent = c.status === "canceled" && c.sent_count === 0;
    // Invalid addresses on an otherwise sent campaign are not an alarm.
    const failedTone =
      c.status === "failed" || c.status === "partial" ? "bad" : "muted";

    return (
      <div
        key={c.id}
        className="rounded-2xl border border-ink/10 bg-white p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {isResend && (
                <CornerDownRight className="h-4 w-4 text-coral-500" />
              )}
              <span className="font-display text-base font-semibold">
                {c.subject}
              </span>
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-xs font-medium",
                  STATUS_STYLES[c.status],
                )}
              >
                {STATUS_LABEL[c.status]}
              </span>
              {isResend && (
                <span className="rounded-full bg-coral-300/25 px-2 py-0.5 text-[11px] font-medium text-coral-600">
                  resend
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-ink-soft/70">
              {audienceLabel(c)}
              {c.locale ? ` · ${c.locale.toUpperCase()}` : ""} ·{" "}
              {c.scheduled_at
                ? `за ${formatScheduledAt(c.scheduled_at, "bg")}`
                : formatDate(c.created_at, "bg")}
              {c.last_synced_at && (
                <> · обновено {formatDate(c.last_synced_at, "bg")}</>
              )}
            </p>
            {c.error && (
              <p className="mt-1 text-xs text-coral-600">{c.error}</p>
            )}
          </div>

          <div className="flex items-center gap-1">
            <CopyEmailButton
              build={() => copiedEmailFromCampaign(c)}
              disabled={!c.html?.trim()}
              className="mr-1"
            />
            {canCancel && (
              <button
                onClick={() => cancel(c)}
                disabled={pending}
                title="Отмени изпращането"
                className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-coral-600 hover:bg-coral-500/10 disabled:opacity-40"
              >
                <Ban className="h-4 w-4" />
                Отмени
              </button>
            )}
            <button
              onClick={() => syncOne(c.id)}
              disabled={pending || !c.worker_job_id}
              title="Обнови тази кампания"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-soft hover:bg-ink/5 hover:text-ink disabled:opacity-40"
            >
              {rowBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
            </button>
            <button
              onClick={() => remove(c)}
              disabled={pending}
              title="Изтрий"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-soft hover:bg-coral-500/10 hover:text-coral-600 disabled:opacity-40"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {waiting || notSent ? (
          <p className="mt-4 border-t border-ink/10 pt-4 text-sm text-ink-soft">
            {notSent ? (
              "Отменена преди да тръгне — никой не я е получил."
            ) : c.scheduled_at ? (
              <>
                Тръгва на{" "}
                <strong className="text-ink">
                  {formatScheduledAt(c.scheduled_at, "bg")}
                </strong>{" "}
                до <strong className="text-ink">{total - c.failed_count}</strong> души.
              </>
            ) : (
              <>
                Чака да тръгне до{" "}
                <strong className="text-ink">{total - c.failed_count}</strong> души.
              </>
            )}
            {!notSent && c.failed_count > 0 && (
              <span className="text-ink-soft/70">
                {" "}
                {c.failed_count === 1
                  ? "1 невалиден адрес се пропуска."
                  : `${c.failed_count} невалидни адреса се пропускат.`}
              </span>
            )}
          </p>
        ) : (
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-4 border-t border-ink/10 pt-4">
          <Metric label="Общо" value={total} tone="muted" />
          <Metric label="Изпратени" value={c.sent_count} />
          <Metric label="Доставени" value={c.delivered_count} tone="good" />
          <Metric
            label="Отворили"
            value={
              <span>
                {c.opened_count}
                <span className="ml-1 text-xs font-normal text-ink-soft/60">
                  {rate}%
                </span>
              </span>
            }
            tone="good"
          />
          <Metric
            label="Кликнали"
            value={
              <span>
                {c.clicked_count ?? 0}
                <span className="ml-1 text-xs font-normal text-ink-soft/60">
                  {ctr}%
                </span>
              </span>
            }
            tone="good"
          />
          <Metric label="Неотворили" value={c.not_opened_count} tone="muted" />
          {(c.bounced_count ?? 0) > 0 && (
            <Metric label="Върнати" value={c.bounced_count} tone="muted" />
          )}
          {c.failed_count > 0 && (
            <Metric label="Не тръгнаха" value={c.failed_count} tone={failedTone} />
          )}

          <div className="ml-auto flex min-w-[160px] flex-1 items-center gap-3">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink/10">
              <div
                className="h-full rounded-full bg-forest-500 transition-all"
                style={{ width: `${rate}%` }}
              />
            </div>
          </div>
        </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
          {c.html?.trim() && (
            <button
              type="button"
              onClick={() => setPreviewId(previewId === c.id ? null : c.id)}
              aria-expanded={previewId === c.id}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-soft hover:text-ink"
            >
              <Eye className="h-4 w-4" />
              {previewId === c.id ? "Скрий имейла" : "Виж имейла"}
            </button>
          )}
          {c.worker_job_id && (
            <button
              type="button"
              onClick={() => toggleRecipients(c.id)}
              aria-expanded={isExpanded}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-soft hover:text-ink"
            >
              {isExpanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
              {isExpanded ? "Скрий получателите" : "Покажи получателите"}
            </button>
          )}
        </div>

        {previewId === c.id && (
          <EmailTemplatePreview
            className="mt-3"
            subject={c.subject}
            bodyHtml={c.html ?? ""}
            ctaLabel={c.cta_label ?? ""}
            ctaUrl={c.cta_url ?? ""}
            locale={c.locale === "en" ? "en" : "bg"}
            heroImageUrl={c.hero_image_url ?? ""}
            products={products}
            guides={guides}
            forms={forms}
          />
        )}

        {isExpanded && (
          <div className="mt-3 overflow-x-auto rounded-xl border border-ink/10">
            {loadingRecipients ? (
              <p className="p-4 text-sm text-ink-soft">Зареждам…</p>
            ) : recipients && recipients.length > 0 ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-ink/10 text-left text-xs uppercase tracking-wider text-ink-soft/60">
                    <th className="px-4 py-2">Имейл</th>
                    <th className="px-4 py-2">Статус</th>
                    <th className="px-4 py-2">Изпратен</th>
                    <th className="px-4 py-2">Отворен</th>
                  </tr>
                </thead>
                <tbody>
                  {recipients.map((r) => (
                    <tr key={r.email} className="border-b border-ink/5 last:border-0">
                      <td className="px-4 py-2 font-mono text-xs">{r.email}</td>
                      <td className="px-4 py-2">
                        <RecipientStatusBadge status={r.status} />
                      </td>
                      <td className="px-4 py-2 text-xs text-ink-soft">
                        {r.sentAt ? formatDate(r.sentAt, "bg") : "-"}
                      </td>
                      <td className="px-4 py-2 text-xs text-ink-soft">
                        {r.openedAt ? formatDate(r.openedAt, "bg") : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="p-4 text-sm text-ink-soft">Няма данни за получателите.</p>
            )}
          </div>
        )}

        {/* The bottom button's link goes through our redirect, so it can
            still change after sending. A button in the body cannot, and
            a bottom button added later never reaches the queued email. */}
        {c.cta_url?.trim() ? (
          <CampaignCtaEditor
            campaignId={c.id}
            initialLabel={c.cta_label ?? ""}
            initialUrl={c.cta_url ?? ""}
          />
        ) : (
          <EmailBodyButtons html={c.html ?? ""} />
        )}

        {canResend && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-cream-2/50 px-4 py-3">
            <p className="text-sm text-ink-soft">
              <MailOpen className="mr-1.5 inline h-4 w-4 text-coral-500" />
              <strong>{c.not_opened_count}</strong>{" "}
              {c.not_opened_count === 1 ? "човек още не е отворил" : "души още не са отворили"}
              {(c.bounced_count ?? 0) > 0 && (
                <> · {c.bounced_count} върнати не влизат</>
              )}
              .
            </p>
            <button
              onClick={() => resend(c)}
              disabled={pending}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-coral-500 px-4 text-sm font-semibold text-white hover:bg-coral-600 disabled:opacity-60"
            >
              {rowBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Изпрати пак на неотворилите
            </button>
          </div>
        )}
      </div>
    );
  }

  function renderDraft(c: EmailCampaign) {
    const plannedFor = c.draft_state?.scheduled_at;
    const rowBusy = busyId === c.id && pending;
    return (
      <div
        key={c.id}
        className="rounded-2xl border border-dashed border-ink/20 bg-white/70 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink/5 text-ink-soft">
              <FileText className="h-4 w-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="font-display text-base font-semibold break-words">
                {c.subject.trim() || (
                  <span className="text-ink-soft">(без тема)</span>
                )}
              </p>
              <p className="mt-1 text-xs text-ink-soft/70">
                Започната {formatDate(c.created_at, "bg")}
                {c.segment_tag ? <> · {audienceLabel(c)}</> : null}
                {c.locale ? ` · ${c.locale.toUpperCase()}` : ""}
                {plannedFor ? <> · за {draftTimeLabel(plannedFor)}</> : null}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {onOpenDraft && (
              <button
                type="button"
                onClick={() => onOpenDraft(c)}
                disabled={rowBusy}
                className="mr-1 inline-flex h-9 items-center gap-1.5 rounded-full bg-forest-600 px-4 text-xs font-semibold text-cream hover:bg-forest-700 disabled:opacity-60"
              >
                <Pencil className="h-3.5 w-3.5" />
                Продължи
              </button>
            )}
            <CopyEmailButton
              build={() => copiedEmailFromCampaign(c)}
              disabled={!c.html?.trim()}
              className="mr-1"
            />
            <button
              onClick={() => remove(c)}
              disabled={pending}
              title="Изтрий черновата"
              aria-label="Изтрий черновата"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-soft hover:bg-coral-500/10 hover:text-coral-600 disabled:opacity-40"
            >
              {rowBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {c.html?.trim() && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setPreviewId(previewId === c.id ? null : c.id)}
              aria-expanded={previewId === c.id}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-soft hover:text-ink"
            >
              <Eye className="h-4 w-4" />
              {previewId === c.id ? "Скрий имейла" : "Виж имейла"}
            </button>
          </div>
        )}
        {previewId === c.id && (
          <EmailTemplatePreview
            className="mt-3"
            subject={c.subject}
            bodyHtml={c.html ?? ""}
            ctaLabel={c.cta_label ?? ""}
            ctaUrl={c.cta_url ?? ""}
            locale={c.locale === "en" ? "en" : "bg"}
            heroImageUrl={c.hero_image_url ?? ""}
            products={products}
            guides={guides}
            forms={forms}
          />
        )}
      </div>
    );
  }

  const grouped: Record<SectionId, EmailCampaign[]> = {
    drafts: [],
    upcoming: [],
    sent: [],
    stopped: [],
  };
  for (const c of campaigns) grouped[sectionOf(c)].push(c);
  const visibleSent = showAllSent ? grouped.sent : grouped.sent.slice(0, SENT_PREVIEW);
  const hiddenSent = grouped.sent.length - visibleSent.length;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Имейл кампании</h2>
          <p className="mt-0.5 text-xs text-ink-soft/70">
            Числата идват от worker-а. Върнатите адреси не се броят към неотворилите.
          </p>
          {note && <p className="mt-0.5 text-xs text-ink-soft">{note}</p>}
        </div>
        <button
          onClick={refreshAll}
          disabled={syncingAll}
          className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-ink/15 px-4 text-sm font-medium hover:bg-ink/5 disabled:opacity-60"
        >
          {syncingAll ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          {syncingAll ? "Обновявам…" : "Обнови статистиката"}
        </button>
      </div>

      {campaigns.length === 0 ? (
        <p className="rounded-2xl border border-ink/10 bg-white p-8 text-center text-sm text-ink-soft">
          Още няма имейл кампании.
        </p>
      ) : (
        <>
          <nav
            aria-label="Раздели"
            className="mb-6 flex flex-wrap gap-2"
          >
            {SECTIONS.filter(
              (section) => section.id === "drafts" || grouped[section.id].length > 0,
            ).map((section) => (
              <a
                key={section.id}
                href={`#campaigns-${section.id}`}
                onClick={() => {
                  if (section.id === "stopped") setShowStopped(true);
                }}
                className="inline-flex h-9 items-center gap-2 rounded-full border border-ink/10 bg-white px-4 text-sm font-medium text-ink hover:border-ink/25"
              >
                <span className={cn("h-2 w-2 rounded-full", section.dot)} aria-hidden />
                {section.title}
                <span className="rounded-full bg-ink/5 px-2 py-0.5 text-xs text-ink-soft">
                  {grouped[section.id].length}
                </span>
              </a>
            ))}
          </nav>

          <div className="space-y-10">
            <CampaignSection id="drafts" count={grouped.drafts.length}>
              {grouped.drafts.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-ink/15 bg-white/60 px-5 py-4 text-sm text-ink-soft">
                  Няма чернови. Докато пишеш нова кампания, натисни{" "}
                  <strong className="font-semibold text-ink">„Запази като чернова“</strong> и
                  тя ще чака тук, докато решиш да я изпратиш.
                </p>
              ) : (
                <div className="space-y-3">{grouped.drafts.map(renderDraft)}</div>
              )}
            </CampaignSection>

            {grouped.upcoming.length > 0 && (
              <CampaignSection id="upcoming" count={grouped.upcoming.length}>
                <div className="space-y-3">{grouped.upcoming.map(renderCard)}</div>
              </CampaignSection>
            )}

            {grouped.sent.length > 0 && (
              <CampaignSection id="sent" count={grouped.sent.length}>
                <div className="space-y-3">{visibleSent.map(renderCard)}</div>
                {(hiddenSent > 0 || showAllSent) && grouped.sent.length > SENT_PREVIEW && (
                  <button
                    type="button"
                    onClick={() => setShowAllSent(!showAllSent)}
                    className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-2xl border border-ink/10 bg-white text-sm font-medium text-ink-soft hover:bg-ink/5 hover:text-ink"
                  >
                    {showAllSent ? (
                      <>
                        <ChevronUp className="h-4 w-4" />
                        Покажи само последните {SENT_PREVIEW}
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-4 w-4" />
                        Покажи и по-старите ({hiddenSent})
                      </>
                    )}
                  </button>
                )}
              </CampaignSection>
            )}

            {grouped.stopped.length > 0 && (
              <CampaignSection id="stopped" count={grouped.stopped.length}>
                {showStopped ? (
                  <div className="space-y-3">{grouped.stopped.map(renderCard)}</div>
                ) : null}
                <button
                  type="button"
                  onClick={() => setShowStopped(!showStopped)}
                  aria-expanded={showStopped}
                  className={cn(
                    "inline-flex h-10 w-full items-center justify-center gap-2 rounded-2xl border border-ink/10 bg-white text-sm font-medium text-ink-soft hover:bg-ink/5 hover:text-ink",
                    showStopped && "mt-4",
                  )}
                >
                  {showStopped ? (
                    <>
                      <ChevronUp className="h-4 w-4" />
                      Скрий отменените
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-4 w-4" />
                      Покажи отменените ({grouped.stopped.length})
                    </>
                  )}
                </button>
              </CampaignSection>
            )}
          </div>
        </>
      )}
    </div>
  );
}
