import { NextResponse } from "next/server";
import { AdminAccessError, requireAdmin } from "@/lib/admin/auth";
import { getSubscriberExtras, getZoomVisitsForExport } from "@/lib/admin/subscriber-export-data";
import { EXPORT_BATCH } from "@/lib/admin/subscriber-export-types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `{ part: "zoom", count }` once at the start of an export, then
 * `{ part: "people", ids }` for each batch of people.
 */
export async function POST(req: Request) {
  let body: { part?: unknown; ids?: unknown; count?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid JSON" }, { status: 400 });
  }

  const zoom = body.part === "zoom";
  try {
    // One audit line per export, not one per batch.
    await requireAdmin(
      "subscribers",
      zoom
        ? { action: "export", summary: `Експорт на абонати (${Number(body.count) || 0})` }
        : undefined,
    );
  } catch (err) {
    const message = err instanceof AdminAccessError ? err.message : "Няма достъп.";
    return NextResponse.json(
      { ok: false, message },
      { status: message === "UNAUTHORIZED" ? 401 : 403 },
    );
  }

  try {
    if (zoom) return NextResponse.json({ ok: true, visits: await getZoomVisitsForExport() });

    const ids = Array.isArray(body.ids)
      ? body.ids.filter((id): id is string => typeof id === "string" && UUID_RE.test(id))
      : [];
    if (ids.length === 0 || ids.length > EXPORT_BATCH) {
      return NextResponse.json({ ok: false, message: "Невалиден списък." }, { status: 400 });
    }
    return NextResponse.json({ ok: true, people: await getSubscriberExtras(ids) });
  } catch (err) {
    console.error("[subscribers-export]", err);
    return NextResponse.json(
      { ok: false, message: "Част от данните не се заредиха. Опитай пак." },
      { status: 500 },
    );
  }
}
