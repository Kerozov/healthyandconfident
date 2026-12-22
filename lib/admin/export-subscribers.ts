import * as XLSX from "xlsx";
import type { InactiveSubscriber } from "@/app/(admin)/admin/actions";
import type { ContactStatus, EmailCampaign, Segment, SegmentGroup, Subscriber } from "@/lib/supabase/types";
import type {
  CampaignLinkRow,
  CampaignRecipientRow,
  CampaignRecipientState,
  CampaignStatsDetail,
} from "@/lib/admin/campaign-stats-detail";
import {
  CAMPAIGN_EXPORT_COLUMNS as CAMPAIGN_COL,
  INACTIVE_EXPORT_COLUMNS as INACTIVE_COL,
  SUBSCRIBER_EXPORT_COLUMNS as COL,
  SUBSCRIBER_SPREADSHEET_COLUMNS,
} from "@/lib/admin/import-subscribers";
import { formatDateTime, groupChipsForTags, sourceLabel } from "@/lib/admin/contact-crm";
import {
  EXPORT_BATCH,
  type ExportZoomVisit,
  type SubscriberExtras,
} from "@/lib/admin/subscriber-export-types";
import { chunkArray } from "@/lib/utils";

/** Excel refuses a longer cell, and the whole file with it. */
const EXCEL_CELL_MAX = 32_767;

type Row = Record<string, string | number>;

export type ExportContext = {
  segments: Segment[];
  groups: SegmentGroup[];
  statuses: ContactStatus[];
  formNames: Record<string, string>;
};

export type ExportSheet = { name: string; header: string[]; rows: Row[] };

const PAYMENT_LABELS = { paid: "платено", refunded: "върнато", failed: "неуспешно" } as const;
const HISTORY_LABELS: Record<string, string> = {
  status: "Статус",
  groups: "Групи",
  sync: "Launchify",
  email: "Смяна на имейл",
};

function when(iso: string | null | undefined): string {
  return iso ? formatDateTime(iso) : "";
}

function money(cents: number | null, currency: string | null): string {
  if (cents == null) return "";
  return `${(cents / 100).toFixed(2)} ${(currency ?? "").toUpperCase()}`.trim();
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/**
 * The first sheet has one line per person with everything on it. The others
 * list each purchase, answer, Zoom visit and change on a line of its own.
 */
export function buildSubscriberSheets(
  subscribers: Subscriber[],
  extras: Map<string, SubscriberExtras>,
  visits: ExportZoomVisit[],
  ctx: ExportContext,
): ExportSheet[] {
  const statusName = new Map(ctx.statuses.map((s) => [s.id, s.name]));
  const segmentName = new Map(ctx.segments.map((s) => [s.key, s.name]));

  const visitsById = new Map<string, ExportZoomVisit[]>();
  const idByEmail = new Map(subscribers.map((s) => [s.email.trim().toLowerCase(), s.id]));
  const ids = new Set(subscribers.map((s) => s.id));
  for (const visit of visits) {
    const id =
      visit.contactId && ids.has(visit.contactId)
        ? visit.contactId
        : visit.email
          ? idByEmail.get(visit.email)
          : undefined;
    if (!id) continue;
    const list = visitsById.get(id);
    if (list) list.push(visit);
    else visitsById.set(id, [visit]);
  }

  const people: Row[] = [];
  const purchases: Row[] = [];
  const answers: Row[] = [];
  const zoom: Row[] = [];
  const history: Row[] = [];
  /** In the order of first appearance. */
  const factColumns = new Set<string>();

  for (const s of subscribers) {
    const extra = extras.get(s.id);
    const zoomVisits = visitsById.get(s.id) ?? [];
    const { chips, quiet } = groupChipsForTags(s.tags ?? [], ctx.segments, ctx.groups);
    const who = {
      "Имейл": s.email,
      "Име": [s.first_name, s.last_name].filter(Boolean).join(" ") || s.name || "",
    };

    const row: Row = {
      email: s.email,
      name: s.name ?? "",
      first_name: s.first_name ?? "",
      last_name: s.last_name ?? "",
      phone: s.phone ?? "",
      facebook_url: s.facebook_url ?? "",
      locale: s.locale,
      status: s.status,
      tags: (s.tags ?? []).join("|"),
      source: s.source,
      notes: s.notes ?? "",
      consent: s.consent ? "true" : "false",
      created_at: s.created_at,
      updated_at: s.updated_at,
      [COL.groupNames]: [...chips, ...quiet].map((c) => c.name).join(" | "),
      [COL.segmentNames]: [
        ...new Set([...chips, ...quiet].flatMap((c) => (c.segmentName ? [c.segmentName] : []))),
      ].join(" | "),
      [COL.sourceName]: sourceLabel(s.source, ctx.formNames),
      [COL.crmStatus]: s.crm_status_id ? (statusName.get(s.crm_status_id) ?? "") : "",
      [COL.crmComment]: s.crm_status_comment ?? "",
      [COL.crmChangedBy]: s.crm_status_changed_by ?? "",
      [COL.crmChangedAt]: when(s.crm_status_changed_at),
      [COL.purchases]: (extra?.purchases ?? [])
        .map((p) =>
          [p.title, when(p.at), money(p.amountCents, p.currency), PAYMENT_LABELS[p.status]]
            .filter(Boolean)
            .join(", "),
        )
        .join(" | "),
      [COL.paidTotal]: Object.entries(extra?.paidTotals ?? {})
        .map(([currency, cents]) => money(cents, currency))
        .join(" + "),
      [COL.emailsSent]: extra?.email.sent ?? 0,
      [COL.emailsOpened]: extra?.email.opened ?? 0,
      [COL.emailOpenRate]: extra?.email.openRate ?? 0,
      [COL.emailClicks]: extra?.email.clicks ?? 0,
      [COL.zoomSessions]: zoomVisits.length,
      [COL.zoomMinutes]: zoomVisits.reduce((sum, v) => sum + v.minutes, 0),
      [COL.forms]: [...new Set((extra?.forms ?? []).map((f) => f.formName))].join(" | "),
    };

    const other: string[] = [];
    for (const fact of extra?.facts ?? []) {
      // A second phone or Facebook must not become the contact's own on import.
      if (!fact.main || fact.label === "Телефон" || fact.label === "Facebook") {
        other.push(`${fact.label}: ${fact.value}`);
        continue;
      }
      factColumns.add(fact.label);
      row[fact.label] = row[fact.label] ? `${row[fact.label]} | ${fact.value}` : fact.value;
    }
    row[COL.otherInfo] = other.join(" | ");
    people.push(row);

    for (const p of extra?.purchases ?? []) {
      purchases.push({
        ...who,
        "Продукт": p.title,
        "Дата": when(p.at),
        "Сума": p.amountCents == null ? "" : p.amountCents / 100,
        "Валута": (p.currency ?? "").toUpperCase(),
        "Плащане": PAYMENT_LABELS[p.status],
      });
    }
    for (const form of extra?.forms ?? []) {
      for (const answer of form.rows) {
        answers.push({
          ...who,
          "Въпросник": form.formName,
          "Дата": when(form.submittedAt),
          "Въпрос": answer.label,
          "Отговор": answer.value,
        });
      }
    }
    for (const v of zoomVisits) {
      zoom.push({
        ...who,
        "Среща": v.topic,
        "Влязъл": when(v.joinedAt),
        "Излязъл": when(v.leftAt),
        "Минути": v.minutes,
        "Останал (%)": v.stayPct ?? "",
      });
    }
    for (const h of extra?.history ?? []) {
      const names = (value: unknown) =>
        strings(value)
          .map((key) => segmentName.get(key) ?? key)
          .join(" | ");
      const isEmail = h.kind === "email";
      history.push({
        ...who,
        "Дата": when(h.at),
        "Промяна": HISTORY_LABELS[h.kind] ?? h.kind,
        "От": isEmail ? String(h.details.from ?? "") : (h.previousStatusName ?? ""),
        "На": isEmail ? String(h.details.to ?? "") : (h.statusName ?? ""),
        "Добавени групи": names(h.details.added),
        "Махнати групи": names(h.details.removed),
        "Уебинар": typeof h.details.funnel === "string" ? h.details.funnel : "",
        "Коментар": h.comment ?? "",
        "Кой": h.actor,
      });
    }
  }

  const peopleHeader = [
    ...SUBSCRIBER_SPREADSHEET_COLUMNS,
    ...Object.values(COL).filter((c) => c !== COL.otherInfo),
    ...factColumns,
    COL.otherInfo,
  ];
  const detail = (name: string, rows: Row[]): ExportSheet[] =>
    rows.length > 0 ? [{ name, header: Object.keys(rows[0]), rows }] : [];

  return [
    { name: "Subscribers", header: peopleHeader, rows: people },
    ...detail("Покупки", purchases),
    ...detail("Въпросници", answers),
    ...detail("Zoom", zoom),
    ...detail("История", history),
  ];
}

export function buildSubscriberWorkbook(sheets: ExportSheet[]): XLSX.WorkBook {
  const book = XLSX.utils.book_new();
  for (const { name, header, rows } of sheets) {
    const cells = rows.map((row) =>
      header.map((key) => {
        const value = row[key] ?? "";
        return typeof value === "string" ? value.slice(0, EXCEL_CELL_MAX) : value;
      }),
    );
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([header, ...cells]), name);
  }
  return book;
}

/**
 * Answers come from public forms, and Excel runs a CSV cell that starts like a
 * formula. The `'` in front stops that; the import strips it again. Phones and
 * negative numbers („+359…“) stay as they are.
 */
function csvCell(value: string | number): string {
  const text = String(value);
  const guarded = /^(?:[=@\t\r]|[+-](?![\d\s()./-]*$))/.test(text) ? `'${text}` : text;
  return `"${guarded.replace(/"/g, '""')}"`;
}

export function buildSubscriberCsv({ header, rows }: ExportSheet): string {
  return [
    header.map(csvCell).join(";"),
    ...rows.map((row) => header.map((key) => csvCell(row[key] ?? "")).join(";")),
  ].join("\n");
}

async function post<T>(body: unknown): Promise<T> {
  const res = await fetch("/api/admin/subscribers/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as (T & { ok?: boolean; message?: string }) | null;
  if (!res.ok || !data?.ok) {
    throw new Error(
      res.status === 401
        ? "Сесията е изтекла. Презареди и влез отново."
        : data?.message || `Експортът не успя (HTTP ${res.status}).`,
    );
  }
  return data;
}

/** Everything we keep about these people, as sheets. Throws rather than return part of it. */
async function loadSubscriberSheets(
  subscribers: Subscriber[],
  ctx: ExportContext,
  onProgress?: (done: number) => void,
): Promise<ExportSheet[]> {
  const { visits } = await post<{ visits: ExportZoomVisit[] }>({
    part: "zoom",
    count: subscribers.length,
  });
  const extras = new Map<string, SubscriberExtras>();
  let done = 0;
  for (const batch of chunkArray(subscribers.map((s) => s.id), EXPORT_BATCH)) {
    const { people } = await post<{ people: SubscriberExtras[] }>({ part: "people", ids: batch });
    for (const person of people) extras.set(person.id, person);
    done += batch.length;
    onProgress?.(done);
  }

  return buildSubscriberSheets(subscribers, extras, visits, ctx);
}

export const RECIPIENT_STATE_LABEL: Record<CampaignRecipientState, string> = {
  clicked: "Кликнал",
  opened: "Отворил",
  not_opened: "Не е отворил",
  bounced: "Върнат",
  failed: "Неуспешен",
  waiting: "Чака",
};

/**
 * Puts what one list knows (`extra`) in front of everything else about each
 * person. Whoever is no longer a subscriber keeps a line with just that.
 */
function buildListSheets(
  name: string,
  extraColumns: string[],
  list: { email: string; name: string | null; extra: Row }[],
  [people, ...details]: ExportSheet[],
): ExportSheet[] {
  const personByEmail = new Map(
    people.rows.map((row) => [String(row.email).trim().toLowerCase(), row]),
  );
  const first = ["email", "name", "phone"];
  return [
    {
      name,
      header: [...first, ...extraColumns, ...people.header.filter((c) => !first.includes(c))],
      rows: list.map((r) => ({
        email: r.email,
        name: r.name ?? "",
        ...personByEmail.get(r.email.trim().toLowerCase()),
        ...r.extra,
      })),
    },
    ...details,
  ];
}

export function buildCampaignSheets(
  subject: string,
  recipients: CampaignRecipientRow[],
  sheets: ExportSheet[],
): ExportSheet[] {
  return buildListSheets(
    "Получатели",
    Object.values(CAMPAIGN_COL),
    recipients.map((r) => ({
      email: r.email,
      name: r.name,
      extra: {
        [CAMPAIGN_COL.campaign]: subject,
        [CAMPAIGN_COL.result]: RECIPIENT_STATE_LABEL[r.state],
        // Before it goes out, `sentAt` is only when it was handed to the worker.
        [CAMPAIGN_COL.sentAt]: r.state === "waiting" || r.state === "failed" ? "" : when(r.sentAt),
        [CAMPAIGN_COL.openedAt]: when(r.openedAt),
        [CAMPAIGN_COL.clicks]: r.clicks,
        [CAMPAIGN_COL.boughtAt]: when(r.boughtAt),
      },
    })),
    sheets,
  );
}

export function buildInactiveSheets(
  inactive: InactiveSubscriber[],
  sheets: ExportSheet[],
): ExportSheet[] {
  return buildListSheets(
    "Не отварят",
    Object.values(INACTIVE_COL),
    inactive.map((r) => ({
      email: r.email,
      name: r.name,
      extra: {
        [INACTIVE_COL.sentCount]: r.sent_count,
        [INACTIVE_COL.lastSentAt]: when(r.last_sent_at),
        [INACTIVE_COL.lastOpenedAt]: r.last_opened_at ? when(r.last_opened_at) : "Никога",
      },
    })),
    sheets,
  );
}

/** Loads everything about the people behind these addresses. */
async function loadSheetsByEmail(
  emails: string[],
  onProgress?: (done: number) => void,
): Promise<ExportSheet[]> {
  const { context } = await post<{ context: ExportContext }>({ part: "context" });
  const subscribers: Subscriber[] = [];
  for (const batch of chunkArray(emails, EXPORT_BATCH)) {
    const res = await post<{ subscribers: Subscriber[] }>({ part: "contacts", emails: batch });
    subscribers.push(...res.subscribers);
  }
  return loadSubscriberSheets(subscribers, context, onProgress);
}

function saveWorkbook(sheets: ExportSheet[], name: string) {
  XLSX.writeFile(
    buildSubscriberWorkbook(sheets),
    `${name}-${new Date().toISOString().slice(0, 10)}.xlsx`,
  );
}

function campaignFileName(subject: string): string {
  const slug = subject
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "bez-tema";
}

/** Downloads one campaign's recipients with everything we keep about them. */
export async function exportCampaignRecipients(
  subject: string,
  recipients: CampaignRecipientRow[],
  onProgress?: (done: number) => void,
) {
  const sheets = await loadSheetsByEmail(recipients.map((r) => r.email), onProgress);
  saveWorkbook(
    buildCampaignSheets(subject, recipients, sheets),
    `poluchateli-${campaignFileName(subject)}`,
  );
}

/** The campaign itself: when it went, its numbers and text, and the clicked links. */
export function buildCampaignInfoSheets(
  c: EmailCampaign,
  statusLabel: string,
  text: string,
  links: CampaignLinkRow[],
): ExportSheet[] {
  const info: [string, string | number][] = [
    ["Тема", c.subject],
    ["Статус", statusLabel],
    ["Аудитория", c.segment_tag],
    ["Създадена", when(c.created_at)],
    ["Насрочена за", when(c.scheduled_at)],
    ["Изпратена", when(c.sent_at)],
    ["Общо получатели", c.total_count || c.recipients_count],
    ["Изпратени", c.sent_count],
    ["Доставени", c.delivered_count],
    ["Отворили", c.opened_count],
    ["Кликнали", c.clicked_count ?? 0],
    ["Неотворили", c.not_opened_count],
    ["Върнати", c.bounced_count ?? 0],
    ["Не тръгнаха", c.failed_count],
    ["Бутон", c.cta_label ?? ""],
    ["Линк на бутона", c.cta_url ?? ""],
    ["Текст на имейла", text],
  ];
  const sheets: ExportSheet[] = [
    {
      name: "Кампания",
      header: ["Поле", "Стойност"],
      rows: info.map(([field, value]) => ({ "Поле": field, "Стойност": value })),
    },
  ];
  if (links.length > 0) {
    sheets.push({
      name: "Линкове",
      header: ["Линк", "Адрес", "Кликове", "Хора"],
      rows: links.map((l) => ({
        "Линк": l.label,
        "Адрес": l.url,
        "Кликове": l.clicks,
        "Хора": l.people,
      })),
    });
  }
  return sheets;
}

function emailText(html: string): string {
  const spaced = html.replace(/<br\s*\/?>|<\/(?:p|div|h[1-6]|li|tr)>/gi, "$&\n");
  const doc = new DOMParser().parseFromString(spaced, "text/html");
  doc.querySelectorAll("style, script").forEach((el) => el.remove());
  return (doc.body.textContent ?? "").replace(/[ \t]*\n\s*/g, "\n").trim();
}

/** Downloads the whole campaign: every recipient with all their data, its numbers and its text. */
export async function exportCampaign(
  campaign: EmailCampaign,
  statusLabel: string,
  { recipients, links }: CampaignStatsDetail,
  onProgress?: (done: number) => void,
) {
  const sheets = await loadSheetsByEmail(recipients.map((r) => r.email), onProgress);
  // Recipients stay first: the import reads the first sheet.
  const [people, ...details] = buildCampaignSheets(campaign.subject, recipients, sheets);
  const info = buildCampaignInfoSheets(campaign, statusLabel, emailText(campaign.html ?? ""), links);
  saveWorkbook([people, ...info, ...details], `kampania-${campaignFileName(campaign.subject)}`);
}

/** Downloads people who open nothing, with everything we keep about them. */
export async function exportInactiveSubscribers(
  inactive: InactiveSubscriber[],
  onProgress?: (done: number) => void,
) {
  const sheets = await loadSheetsByEmail(inactive.map((r) => r.email), onProgress);
  saveWorkbook(buildInactiveSheets(inactive, sheets), "ne-otvaryat");
}

/** Loads everything about these people and downloads it. Throws rather than save a partial file. */
export async function exportSubscribers(
  format: "xlsx" | "csv",
  subscribers: Subscriber[],
  ctx: ExportContext,
  onProgress?: (done: number) => void,
) {
  const sheets = await loadSubscriberSheets(subscribers, ctx, onProgress);
  const filename = `subscribers-${new Date().toISOString().slice(0, 10)}.${format}`;
  if (format === "xlsx") {
    XLSX.writeFile(buildSubscriberWorkbook(sheets), filename);
    return;
  }

  const blob = new Blob([`\uFEFF${buildSubscriberCsv(sheets[0])}`], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
