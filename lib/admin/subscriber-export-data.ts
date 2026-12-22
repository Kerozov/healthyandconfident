import "server-only";

import { getAdminClient } from "@/lib/supabase/admin";
import { getEngagementSummaryForEmails } from "@/lib/admin/engagement";
import { crmTablesMissing } from "@/lib/admin/contact-statuses";
import { groupOrders, type PurchaseRecord } from "@/lib/admin/orders";
import { buildPersonFacts, type StoredFact } from "@/lib/admin/person-facts";
import type { PersonFormSubmission } from "@/lib/admin/person-profile";
import { fetchAllRows } from "@/lib/admin/stats-shared";
import { getZoomReport } from "@/lib/admin/zoom-stats";
import { formatSubmissionAnswers } from "@/lib/forms/format-answers";
import type { FormField } from "@/lib/forms/types";
import type { Subscriber, SubscriberHistoryEntry } from "@/lib/supabase/types";
import type { ExportZoomVisit, SubscriberExtras } from "@/lib/admin/subscriber-export-types";
import { chunkArray } from "@/lib/utils";

/** Keeps the `in()` filter inside PostgREST's URL limit. */
const IN_CHUNK = 100;

type Page<T> = { data: T[] | null; error: { code?: string; message: string } | null };

/**
 * Every row for the given ids or e-mails. Throws on a failed read: an export
 * that is quietly missing people's data is worse than one that does not start.
 */
async function readFor<T>(
  keys: string[],
  page: (batch: string[], from: number, to: number) => PromiseLike<Page<T>>,
): Promise<T[]> {
  const parts = await Promise.all(
    chunkArray(keys, IN_CHUNK).map((batch) =>
      fetchAllRows<T>((from, to) => page(batch, from, to), { strict: true }),
    ),
  );
  return parts.flat();
}

function pushTo<T>(map: Map<string, T[]>, key: string, value: T) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function one<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

type SubscriberKeys = {
  id: string;
  email: string;
  phone: string | null;
  facebook_url: string | null;
  notes: string | null;
};

type PurchaseRow = PurchaseRecord & {
  id: string;
  site_products: { title_bg: string } | { title_bg: string }[] | null;
};

type SubmissionRow = {
  id: string;
  email: string | null;
  submitted_at: string;
  answers: Record<string, string | string[] | boolean> | null;
  form_templates: { name: string; fields: FormField[] } | { name: string; fields: FormField[] }[] | null;
};

/** The contacts behind these addresses; ones no longer in the list are left out. */
export async function getSubscribersByEmail(emails: string[]): Promise<Subscriber[]> {
  const db = getAdminClient();
  return readFor<Subscriber>(
    [...new Set(emails.map((e) => e.trim().toLowerCase()))],
    (batch, from, to) =>
      db
        .from("subscribers")
        .select("*")
        .in("email", batch)
        .order("id")
        .range(from, to) as unknown as PromiseLike<Page<Subscriber>>,
  );
}

/** What the profile screen shows about each person, for many people at once. */
export async function getSubscriberExtras(ids: string[]): Promise<SubscriberExtras[]> {
  const db = getAdminClient();

  const people = await readFor<SubscriberKeys>(ids, (batch, from, to) =>
    db
      .from("subscribers")
      .select("id, email, phone, facebook_url, notes")
      .in("id", batch)
      .order("id")
      .range(from, to),
  );
  const emails = [...new Set(people.map((p) => p.email.trim().toLowerCase()))];

  const [purchaseRows, submissionRows, factRows, historyRows, engagement] = await Promise.all([
    readFor<PurchaseRow>(emails, (batch, from, to) =>
      db
        .from("subscriber_purchases")
        .select(
          "id, email, subscriber_id, product_id, stripe_product_id, stripe_session_id, payment_status, amount_cents, order_total_cents, currency, purchased_at, site_products(title_bg)",
        )
        .in("email", batch)
        .order("purchased_at", { ascending: false })
        .order("id")
        .range(from, to) as unknown as PromiseLike<Page<PurchaseRow>>,
    ),
    readFor<SubmissionRow>(emails, (batch, from, to) =>
      db
        .from("form_submissions")
        .select("id, email, submitted_at, answers, form_templates(name, fields)")
        .in("email", batch)
        .order("submitted_at", { ascending: false })
        .order("id")
        .range(from, to) as unknown as PromiseLike<Page<SubmissionRow>>,
    ),
    readFor<StoredFact & { subscriber_id: string }>(
      people.map((p) => p.id),
      (batch, from, to) =>
        db
          .from("subscriber_facts")
          .select("id, subscriber_id, source, source_label, label, value, updated_at")
          .in("subscriber_id", batch)
          .order("updated_at", { ascending: false })
          .order("id")
          .range(from, to),
    ),
    readFor<SubscriberHistoryEntry>(
      people.map((p) => p.id),
      (batch, from, to) =>
        (
          db
            .from("subscriber_history")
            .select("*")
            .in("subscriber_id", batch)
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to) as unknown as Promise<Page<SubscriberHistoryEntry>>
        ).then((res) => (crmTablesMissing(res.error) ? { data: [], error: null } : res)),
    ),
    getEngagementSummaryForEmails(emails, { strict: true }),
  ]);

  const purchasesByEmail = new Map<string, PurchaseRow[]>();
  for (const row of purchaseRows) pushTo(purchasesByEmail, row.email.toLowerCase(), row);

  const formsByEmail = new Map<string, PersonFormSubmission[]>();
  for (const row of submissionRows) {
    if (!row.email) continue;
    const form = one(row.form_templates);
    pushTo(formsByEmail, row.email.toLowerCase(), {
      formName: form?.name ?? "Форма",
      submittedAt: row.submitted_at,
      rows: formatSubmissionAnswers(
        Array.isArray(form?.fields) ? form.fields : [],
        row.answers ?? {},
      ),
    });
  }

  const factsById = new Map<string, StoredFact[]>();
  for (const row of factRows) pushTo(factsById, row.subscriber_id, row);

  const historyById = new Map<string, SubscriberHistoryEntry[]>();
  for (const row of historyRows) pushTo(historyById, row.subscriber_id, row);

  return people.map((person): SubscriberExtras => {
    const email = person.email.trim().toLowerCase();
    const purchases = purchasesByEmail.get(email) ?? [];
    const forms = formsByEmail.get(email) ?? [];
    const facts = buildPersonFacts({
      subscriber: person,
      formSubmissions: forms,
      stored: factsById.get(person.id) ?? [],
    });
    const mail = engagement.get(email);

    const paidTotals: Record<string, number> = {};
    for (const order of groupOrders(purchases)) {
      if (order.status !== "paid") continue;
      paidTotals[order.currency] = (paidTotals[order.currency] ?? 0) + order.totalCents;
    }

    return {
      id: person.id,
      // The profile's own phone, Facebook and notes already have a column.
      facts: [...facts.main, ...facts.other]
        .filter((f) => !f.sources.some((s) => s.kind === "profile"))
        .filter((f) => f.question !== "Бележка")
        .map((f) => ({ label: f.label, value: f.value, main: f.key !== "other" })),
      purchases: purchases.map((p) => ({
        title: one(p.site_products)?.title_bg?.trim() || p.stripe_product_id || "Продукт",
        status: p.payment_status ?? "paid",
        amountCents: p.amount_cents,
        currency: p.currency,
        at: p.purchased_at,
      })),
      paidTotals,
      forms,
      history: (historyById.get(person.id) ?? []).map((h) => ({
        at: h.created_at,
        kind: h.kind,
        statusName: h.status_name,
        previousStatusName: h.previous_status_name,
        comment: h.comment,
        details: h.details ?? {},
        actor: h.actor_name,
      })),
      email: {
        sent: mail?.emailsSent ?? 0,
        opened: mail?.emailsOpened ?? 0,
        clicks: mail?.totalClicks ?? 0,
        openRate: mail?.openRate ?? 0,
      },
    };
  });
}

/** Everyone's Zoom visits, from the same report as the Zoom screen. */
export async function getZoomVisitsForExport(): Promise<ExportZoomVisit[]> {
  const report = await getZoomReport({ strict: true });
  return report.sessions.flatMap((session) =>
    session.attendees
      .filter((a) => a.contactId || a.email)
      .map((a) => ({
        contactId: a.contactId,
        email: a.email?.trim().toLowerCase() ?? null,
        topic: session.topic,
        joinedAt: a.firstJoin ?? session.startedAt,
        leftAt: a.lastLeave ?? session.endedAt,
        minutes: a.minutes,
        stayPct: a.stayPct,
      })),
  );
}
