"use server";

import {
  AdminAccessError,
  AdminSessionUnavailableError,
  requireAdmin,
} from "@/lib/admin/auth";
import { getAdminClient } from "@/lib/supabase/admin";

export type ImportFactLabel = { label: string; count: number };

const PAGE = 1000;
const MAX_PAGES = 200;

/**
 * The lines already under „Информация за човека“ (Държава, Килограми…), most
 * used first. The import offers them as places a column can go.
 */
export async function getImportFactLabels(): Promise<
  { ok: true; labels: ImportFactLabel[] } | { ok: false; message: string }
> {
  try {
    await requireAdmin("subscribers");
  } catch (err) {
    if (err instanceof AdminAccessError || err instanceof AdminSessionUnavailableError) {
      return { ok: false, message: err.message };
    }
    throw err;
  }

  const supabase = getAdminClient();
  const counts = new Map<string, ImportFactLabel>();
  let after: string | null = null;

  // PostgREST returns at most 1000 rows: page by id.
  for (let page = 0; page < MAX_PAGES; page += 1) {
    let query = supabase
      .from("subscriber_facts")
      .select("id, label")
      .order("id", { ascending: true })
      .limit(PAGE);
    if (after) query = query.gt("id", after);
    const { data, error } = await query;
    if (error) return { ok: false, message: error.message };

    const rows = (data ?? []) as { id: string; label: string }[];
    for (const row of rows) {
      const label = row.label?.trim();
      if (!label) continue;
      const key = label.toLowerCase();
      const prior = counts.get(key);
      if (prior) prior.count += 1;
      else counts.set(key, { label, count: 1 });
    }
    if (rows.length < PAGE) break;
    after = rows[rows.length - 1].id;
  }

  return {
    ok: true,
    labels: [...counts.values()].sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label, "bg"),
    ),
  };
}
