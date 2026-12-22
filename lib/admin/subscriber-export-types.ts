/** What the export adds to the subscriber rows the table already has. */

/** People per request: keeps each response small and well inside the time limit. */
export const EXPORT_BATCH = 300;

export type SubscriberExtras = {
  id: string;
  /** `main` facts (Килограми, Проблем…) get a column each; the rest share one. */
  facts: { label: string; value: string; main: boolean }[];
  purchases: {
    title: string;
    status: "paid" | "refunded" | "failed";
    amountCents: number | null;
    currency: string | null;
    at: string;
  }[];
  /** Paid orders, in cents per currency. */
  paidTotals: Record<string, number>;
  forms: { formName: string; submittedAt: string; rows: { label: string; value: string }[] }[];
  history: {
    at: string;
    kind: string;
    statusName: string | null;
    previousStatusName: string | null;
    comment: string | null;
    details: Record<string, unknown>;
    actor: string;
  }[];
  email: { sent: number; opened: number; clicks: number; openRate: number };
};

export type ExportZoomVisit = {
  contactId: string | null;
  email: string | null;
  topic: string;
  joinedAt: string;
  leftAt: string;
  minutes: number;
  stayPct: number | null;
};
