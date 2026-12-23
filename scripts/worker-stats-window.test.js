import { beforeEach, expect, mock, test } from "bun:test";

// The nightly run asks the worker about recent mail only. Supabase and the
// worker are replaced; the filters are evaluated the way PostgREST reads them.
const DAY = 24 * 60 * 60_000;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();

let tables, askedJobs;

/** Splits "a,and(b,c),d" on the commas that are not inside brackets. */
function parts(text) {
  const out = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i <= text.length; i++) {
    if (text[i] === "(") depth++;
    if (text[i] === ")") depth--;
    if (i === text.length || (text[i] === "," && depth === 0)) {
      out.push(text.slice(from, i));
      from = i + 1;
    }
  }
  return out;
}

function holds(row, condition) {
  const group = /^(and|or)\((.*)\)$/s.exec(condition);
  if (group) {
    const inner = parts(group[2]);
    return group[1] === "and" ? inner.every((c) => holds(row, c)) : inner.some((c) => holds(row, c));
  }
  const [, column, op, value] = /^(\w+)\.(\w+)\.(.*)$/s.exec(condition);
  const actual = row[column] ?? null;
  if (op === "is") return value === "null" ? actual === null : String(actual) === value;
  if (actual === null) return false;
  if (op === "eq") return actual === value;
  if (op === "in") return value.slice(1, -1).split(",").includes(actual);
  if (op === "gte") return actual >= value;
  if (op === "lte") return actual <= value;
  if (op === "lt") return actual < value;
  throw new Error(`operator ${op}`);
}

function query(table) {
  const filters = [];
  let updating = false;
  const chain = {
    select: () => chain,
    order: () => chain,
    abortSignal: () => chain,
    neq: () => chain,
    update: () => ((updating = true), chain),
    eq: (column, value) => (filters.push((row) => row[column] === value), chain),
    in: (column, values) => (filters.push((row) => values.includes(row[column])), chain),
    is: (column) => (filters.push((row) => (row[column] ?? null) === null), chain),
    not: (column) => (filters.push((row) => (row[column] ?? null) !== null), chain),
    or: (text) => (updating || filters.push((row) => parts(text).some((c) => holds(row, c))), chain),
    range: () => chain,
    then: (resolve) =>
      resolve({
        data: updating ? null : (tables[table] ?? []).filter((row) => filters.every((f) => f(row))),
        error: null,
      }),
  };
  return chain;
}

const report = { status: "sent", sentAt: ago(1), recipients: [] };
mock.module("server-only", () => ({}));
mock.module("@/lib/supabase/admin", () => ({ getAdminClient: () => ({ from: query }) }));
mock.module("@/lib/worker/config", () => ({ isNotificationWorkerConfigured: () => true }));
mock.module("@/lib/worker/email", () => ({
  getJobReport: async (jobId) => (askedJobs.push(jobId), report),
}));
mock.module("@/lib/worker/sms", () => ({ getSmsJobReport: async () => null }));
mock.module("@/lib/campaign/worker-sync", () => ({
  persistCampaignSync: async (id) => (askedJobs.push(id), { ok: true }),
  persistSmsCampaignSync: async () => ({ ok: true }),
}));

const { syncNightlyWorkerStats } = await import("@/lib/worker/sync-stats");
const { syncDeliveries } = await import("@/lib/automation/sync");

const campaign = (id, values) => ({
  id, worker_job_id: id, status: "sent", scheduled_at: null, recipients_count: 10,
  created_at: ago(200), sent_at: ago(200), last_synced_at: ago(1), ...values,
});
const delivery = (id, values) => ({
  id, worker_job_id: id, channel: "email", status: "sent", recipient_status: "sent", automation_id: "a",
  scheduled_for: null, sent_at: ago(200), opened_at: null, last_synced_at: ago(1), ...values,
});

beforeEach(() => {
  askedJobs = [];
  tables = { email_campaigns: [], sms_campaigns: [], automation_deliveries: [] };
});

test("the nightly run asks about recent and unfinished campaigns, not about every one ever sent", async () => {
  tables.email_campaigns = [
    campaign("old", {}),
    campaign("old-partial", { status: "partial" }),
    campaign("recent", { sent_at: ago(5) }),
    campaign("recent-partial", { status: "partial", sent_at: ago(29) }),
    campaign("written-long-ago-sent-now", { created_at: ago(90), sent_at: ago(2) }),
    campaign("no-sent-date-yet", { sent_at: null, created_at: ago(1) }),
    campaign("never-checked", { last_synced_at: null }),
    campaign("still-sending", { status: "sending", sent_at: null }),
    campaign("due", { status: "scheduled", scheduled_at: ago(0.1), sent_at: null }),
    campaign("next-week", { status: "scheduled", scheduled_at: ago(-7), sent_at: null }),
  ];
  const result = await syncNightlyWorkerStats();
  expect(result.ok).toBe(true);
  expect(askedJobs.sort()).toEqual([
    "due", "never-checked", "no-sent-date-yet", "recent", "recent-partial", "still-sending",
    "written-long-ago-sent-now",
  ]);
});

test("the nightly run leaves old unopened automation emails alone", async () => {
  tables.automation_deliveries = [
    delivery("old-unopened", {}),
    delivery("recent-unopened", { sent_at: ago(3) }),
    delivery("never-checked", { last_synced_at: null }),
    delivery("due", { status: "scheduled", scheduled_for: ago(0.1) }),
    delivery("next-week", { status: "scheduled", scheduled_for: ago(-7) }),
  ];
  await syncNightlyWorkerStats();
  expect(askedJobs.sort()).toEqual(["due", "never-checked", "recent-unopened"]);
});

test("the refresh button still reaches old mail", async () => {
  tables.automation_deliveries = [delivery("old-unopened", {})];
  await syncDeliveries(["a"], { force: true });
  expect(askedJobs).toEqual(["old-unopened"]);
});
