import { NextRequest, NextResponse } from "next/server";
import { isLocale, type Locale } from "@/i18n/config";
import { getSantaOffer, type SantaOffer } from "@/lib/black-friday/santa";
import { SANTA_COOKIE, readSantaToken, signSantaToken } from "@/lib/black-friday/santa-token";
import type { SantaStatus } from "@/lib/black-friday/santa-types";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const DAY_S = 86_400;

function reply(body: SantaStatus, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function publicOffer({ itemKey, title, image, regularCents, santaCents, savedPercent, minutes }: SantaOffer) {
  return { itemKey, title, image, regularCents, santaCents, savedPercent, minutes };
}

function parseLocale(value: unknown): Locale {
  return typeof value === "string" && isLocale(value) ? value : "bg";
}

export async function GET(req: NextRequest) {
  const offer = await getSantaOffer(parseLocale(req.nextUrl.searchParams.get("locale")));
  // Without a signing secret the claim would fail: say so now rather than after the wait.
  if (!offer || !signSantaToken(Date.now())) return reply({ state: "off" });
  const token = readSantaToken(req.cookies.get(SANTA_COOKIE)?.value);
  // No claim yet, or the last one ran out: every visit gets the sleigh again.
  if (!token || token.exp <= Date.now()) return reply({ state: "ready", delaySeconds: offer.delaySeconds });
  return reply({ state: "active", expiresAt: new Date(token.exp).toISOString(), remainingMs: token.exp - Date.now(), offer: publicOffer(offer), delaySeconds: offer.delaySeconds });
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { locale?: unknown };
  const offer = await getSantaOffer(parseLocale(body.locale));
  if (!offer) return reply({ state: "off" });

  const now = Date.now();
  const token = readSantaToken(req.cookies.get(SANTA_COOKIE)?.value);
  // A live claim keeps its timer; an expired one is simply replaced by a new claim.
  if (token && token.exp > now) {
    return reply({ state: "active", expiresAt: new Date(token.exp).toISOString(), remainingMs: token.exp - Date.now(), offer: publicOffer(offer) });
  }

  const exp = now + offer.minutes * 60_000;
  const signed = signSantaToken(exp);
  if (!signed) return reply({ state: "off" });

  const left = offer.deadline ? Math.floor((new Date(offer.deadline).getTime() - now) / 1000) : NaN;
  const maxAge = Number.isFinite(left) ? Math.min(Math.max(left, 3600), 30 * DAY_S) : 30 * DAY_S;
  const res = reply({ state: "new", expiresAt: new Date(exp).toISOString(), remainingMs: exp - Date.now(), offer: publicOffer(offer) });
  res.cookies.set(SANTA_COOKIE, signed, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge,
  });
  return res;
}

/** Local preview only: forgets this browser's claim so the sleigh can be watched again. */
export async function DELETE() {
  if (process.env.NODE_ENV === "production") return new NextResponse(null, { status: 404 });
  const res = reply({ state: "off" });
  res.cookies.delete(SANTA_COOKIE);
  return res;
}
