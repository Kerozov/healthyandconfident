/** Checks the subscriber export on made-up people: `bun run verify:export`. */
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  buildCampaignInfoSheets,
  buildCampaignSheets,
  buildInactiveSheets,
  buildSubscriberCsv,
  buildSubscriberSheets,
  buildSubscriberWorkbook,
} from "@/lib/admin/export-subscribers";
import {
  CAMPAIGN_EXPORT_COLUMNS as CAMPAIGN_COL,
  readImportSheet,
  suggestImportMapping,
  SUBSCRIBER_EXPORT_COLUMNS as COL,
} from "@/lib/admin/import-subscribers";
import type { SubscriberExtras } from "@/lib/admin/subscriber-export-types";
import type { Subscriber } from "@/lib/supabase/types";

const at = "2026-12-01T10:00:00.000Z";
const person = (id: string, email: string, more: Partial<Subscriber> = {}): Subscriber => ({
  id, email, name: null, first_name: null, last_name: null, facebook_url: null, phone: null,
  locale: "bg", source: "form:energy", status: "subscribed", tags: [], consent: true, notes: null,
  created_at: at, updated_at: at, ...more,
});

const people = [
  person("1", "a@example.com", {
    first_name: "Мария", phone: "+359888123456", tags: ["g1"],
    crm_status_id: "st", crm_status_comment: "Да се обадим", crm_status_changed_by: "Веси",
  }),
  person("2", "b@example.com"),
];
const extras = new Map<string, SubscriberExtras>([
  ["1", {
    id: "1",
    facts: [
      { label: "Килограми", value: "72", main: true },
      { label: "Телефон", value: "0899", main: true },
      { label: "Любим цвят", value: "=1+1", main: false },
    ],
    purchases: [{ title: "21 дни", status: "paid", amountCents: 15200, currency: "eur", at }],
    paidTotals: { eur: 15200 },
    forms: [{ formName: "Енергия", submittedAt: at, rows: [{ label: "Кг", value: "x".repeat(40_000) }] }],
    history: [{ at, kind: "groups", statusName: null, previousStatusName: null, comment: null, details: { added: ["g1"] }, actor: "Веси" }],
    email: { sent: 4, opened: 2, clicks: 1, openRate: 50 },
  }],
]);
const visit = { topic: "Уебинар", joinedAt: at, leftAt: at, minutes: 45, stayPct: 90 };
const sheets = buildSubscriberSheets(
  people,
  extras,
  [
    { ...visit, contactId: "1", email: null },
    { ...visit, contactId: null, email: "b@example.com" },
    { ...visit, contactId: null, email: "not-exported@example.com" },
  ],
  {
    segments: [{ key: "g1", name: "Клиенти", group_id: "sg" }] as never,
    groups: [{ id: "sg", name: "Купили" }] as never,
    statuses: [{ id: "st", name: "Горещ" }] as never,
    formNames: { energy: "Енергия" },
  },
);

assert.deepEqual(sheets.map((s) => s.name), ["Subscribers", "Покупки", "Въпросници", "Zoom", "История"]);
const [first, second] = sheets[0].rows;
assert.equal(first[COL.crmStatus], "Горещ");
assert.equal(first[COL.crmComment], "Да се обадим");
assert.equal(first[COL.groupNames], "Клиенти");
assert.equal(first[COL.segmentNames], "Купили");
assert.equal(first[COL.paidTotal], "152.00 EUR");
assert.equal(first[COL.zoomMinutes], 45);
assert.equal(first["Килограми"], "72");
assert.equal(first[COL.otherInfo], "Телефон: 0899 | Любим цвят: =1+1");
assert.equal(second[COL.zoomSessions], 1);
assert.equal(sheets[3].rows.length, 2);
assert.equal(sheets[4].rows[0]["Добавени групи"], "Клиенти");
for (const s of sheets) {
  assert.equal(new Set(s.header).size, s.header.length, `duplicate column in ${s.name}`);
  for (const row of s.rows) for (const key of Object.keys(row)) assert.ok(s.header.includes(key), key);
}

// A 40 000-character answer must not stop the whole file.
const file = XLSX.write(buildSubscriberWorkbook(sheets), { type: "buffer", bookType: "xlsx" });
const back = XLSX.read(file);
assert.deepEqual(back.SheetNames, sheets.map((s) => s.name));

const csv = buildSubscriberCsv({ name: "", header: ["a", "b"], rows: [{ a: "=1+1", b: "+359 88" }] });
assert.equal(csv, `"a";"b"\n"'=1+1";"+359 88"`);

// Importing the file back: computed columns are skipped, facts are kept.
const matrix = XLSX.utils
  .sheet_to_json<string[]>(back.Sheets.Subscribers, { header: 1, raw: false, defval: "" })
  .map((cells, i) => ({ line: i + 1, cells }));
const sheet = readImportSheet(matrix);
const choices = suggestImportMapping(sheet);
const targetOf = (header: string) => choices[sheet.columns.findIndex((c) => c.header === header)]?.target;
for (const column of Object.values(COL)) assert.equal(targetOf(column)?.kind, "ignore", column);
assert.deepEqual(targetOf("email"), { kind: "field", field: "email" });
assert.equal(targetOf("Килограми")?.kind, "fact");

// One campaign: its result plus everything about the person, also for people since deleted.
const sent = { sentAt: at, openedAt: null, clicks: 0, boughtAt: null };
const campaign = buildCampaignSheets(
  "Коледа",
  [
    { ...sent, email: "a@example.com", name: "Мария", state: "clicked", openedAt: at, clicks: 3 },
    { ...sent, email: "gone@example.com", name: null, state: "waiting" },
  ],
  sheets,
);
assert.deepEqual(campaign.map((s) => s.name), ["Получатели", "Покупки", "Въпросници", "Zoom", "История"]);
const [maria, gone] = campaign[0].rows;
assert.equal(maria[CAMPAIGN_COL.result], "Кликнал");
assert.equal(maria[CAMPAIGN_COL.clicks], 3);
assert.equal(maria.phone, "+359888123456");
assert.equal(maria["Килограми"], "72");
assert.equal(gone.email, "gone@example.com");
assert.equal(gone[CAMPAIGN_COL.sentAt], "");
assert.equal(new Set(campaign[0].header).size, campaign[0].header.length);
const campaignSheet = readImportSheet([{ line: 1, cells: campaign[0].header }, { line: 2, cells: campaign[0].header.map((h) => String(maria[h] ?? "")) }]);
const campaignChoices = suggestImportMapping(campaignSheet);
for (const column of Object.values(CAMPAIGN_COL)) {
  const i = campaignSheet.columns.findIndex((c) => c.header === column);
  assert.equal(campaignChoices[i]?.target?.kind, "ignore", column);
}

const [quiet] = buildInactiveSheets(
  [{ id: "1", email: "a@example.com", name: null, locale: "bg", tags: [], created_at: at, sent_count: 7, last_sent_at: at, last_opened_at: null }],
  sheets,
);
assert.equal(quiet.rows[0].phone, "+359888123456");
assert.equal(quiet.rows[0]["Имейли за периода"], 7);
assert.equal(quiet.rows[0]["Последно отваряне на"], "Никога");
assert.equal(new Set(quiet.header).size, quiet.header.length);

const info = buildCampaignInfoSheets(
  { subject: "Коледа", segment_tag: "all", created_at: at, sent_at: at, total_count: 2, opened_count: 1 } as never,
  "Изпратена",
  "Здравей",
  [{ label: "Виж", url: "https://example.com", clicks: 3, people: 1 }],
);
assert.deepEqual(info.map((s) => s.name), ["Кампания", "Линкове"]);
assert.equal(info[0].rows.find((r) => r["Поле"] === "Отворили")?.["Стойност"], 1);
XLSX.write(buildSubscriberWorkbook([campaign[0], ...info]), { type: "buffer", bookType: "xlsx" });

console.log("subscriber export: ok");
