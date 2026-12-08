import "server-only";

import { createHmac, timingSafeEqual } from "crypto";

export const SANTA_COOKIE = "hc_santa";

// Same secret as lib/email/unsubscribe-token.ts; the key is derived per purpose.
function key(): Buffer | null {
  const secret =
    process.env.UNSUBSCRIBE_SECRET?.trim() ||
    process.env.ADMIN_SECRET?.trim() ||
    // Local preview only: production without a secret switches Santa off instead.
    (process.env.NODE_ENV === "production" ? "" : "santa-local-dev-only");
  if (!secret) return null;
  return createHmac("sha256", secret).update("santa-offer:v1").digest();
}

export function signSantaToken(expMs: number): string | null {
  const k = key();
  if (!k) return null;
  const payload = Buffer.from(JSON.stringify({ v: 1, exp: expMs }), "utf8").toString("base64url");
  return `${payload}.${createHmac("sha256", k).update(payload).digest("base64url")}`;
}

export function readSantaToken(raw: string | undefined | null): { exp: number } | null {
  const k = key();
  if (!k || !raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = createHmac("sha256", k).update(payload).digest("base64url");
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      v?: unknown;
      exp?: unknown;
    };
    if (data.v !== 1 || typeof data.exp !== "number" || !Number.isFinite(data.exp)) return null;
    return { exp: data.exp };
  } catch {
    return null;
  }
}
