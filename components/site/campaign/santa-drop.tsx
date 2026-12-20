"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import type { Locale } from "@/i18n/config";
import type { SantaDictionary } from "@/i18n/types";
import type {
  SantaOfferPublic,
  SantaStatus,
} from "@/lib/black-friday/santa-types";
import { formatCents } from "@/lib/site/price-format";
import { isCtaPreviewPage } from "@/lib/site/cta-preview";
import {
  releaseAutoPopup,
  reserveAutoPopup,
  takeAutoPopup,
} from "@/lib/site/auto-popup-slot";
import { cn } from "@/lib/utils";
import { BlackFridayBuyButton } from "@/components/site/black-friday/buy-button";
import { Bow, GiftTag } from "@/components/site/campaign/christmas-ornaments";

const SLOT = "santa";
/** Used when the server does not say how long to wait. */
const DEFAULT_DELAY_S = 10;
/** The lid flies off and the light fades; matches xmas-lid-off and xmas-burst in globals.css. */
const OPEN_MS = 950;
const RETRY_MS = 1000;
/** How long the visitor must leave forms and popups alone before the sleigh comes. */
const QUIET_MS = 8000;
const FIELD =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"]';

/** She is filling in a form or reading a popup: the sleigh must not cut in. */
function busy(): boolean {
  if (document.querySelector('[aria-modal="true"], dialog[open]')) return true;
  const el = document.activeElement;
  if (!el || el === document.body) return false;
  return el.matches(FIELD) || el.closest("form") !== null;
}
/** Sleigh across, gift falls and lands; matches the timings in globals.css. */
const FLIGHT_MS = 5800;
/** Payment and forms: nothing should fly over those. */
const SKIP_PATH = /^\/(?:bg|en)\/(?:checkout|forms|unsubscribe)(?:\/|$)/;

type Mode = "idle" | "flight" | "gift" | "card" | "chip";

function clock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mmss = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return h > 0 ? `${h}:${mmss}` : mmss;
}

function useRemaining(expiresAt: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (expiresAt === null) return;
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [expiresAt]);
  return expiresAt === null ? 0 : Math.max(0, expiresAt - now);
}

/**
 * Santa's sleigh crosses the screen on every page the visitor opens (after the set delay), drops a gift
 * in the corner and the gift opens into a card: one item at a lower price, held for a fixed number of
 * minutes from that moment. While a claimed price is still running, the sleigh leaves the timer chip instead.
 */
export function SantaDrop({
  locale,
  copy,
}: {
  locale: Locale;
  copy: SantaDictionary;
}) {
  const pathname = usePathname();
  const [mode, setMode] = useState<Mode>("idle");
  const [offer, setOffer] = useState<SantaOfferPublic | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [opening, setOpening] = useState(false);
  const [fromGift, setFromGift] = useState(false);
  const [delaySeconds, setDelaySeconds] = useState<number | null>(null);
  const expiresRef = useRef(0);
  const modeRef = useRef<Mode>("idle");
  const lastBusy = useRef(0);
  const remaining = useRemaining(expiresAt);
  const expired = expiresAt !== null && remaining <= 0;

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const hold = useCallback(
    (status: Extract<SantaStatus, { expiresAt: string }>) => {
      const end = Date.now() + Math.max(0, status.remainingMs);
      expiresRef.current = end;
      setOffer(status.offer);
      setExpiresAt(end);
    },
    [],
  );

  // Whether Santa is on, and whether this visitor already holds a running price.
  useEffect(() => {
    if (isCtaPreviewPage()) return;
    // Local testing only: ?santa=reset forgets this browser's claim.
    const reset =
      process.env.NODE_ENV !== "production" &&
      new URLSearchParams(window.location.search).get("santa") === "reset";
    reserveAutoPopup(SLOT);
    const controller = new AbortController();
    const forget = reset
      ? fetch("/api/christmas/santa", {
          method: "DELETE",
          signal: controller.signal,
        }).catch(() => null)
      : Promise.resolve(null);
    forget
      .then(() =>
        fetch(`/api/christmas/santa?locale=${locale}`, {
          signal: controller.signal,
          cache: "no-store",
        }),
      )
      .then((r) => (r.ok ? (r.json() as Promise<SantaStatus>) : null))
      .then((status) => {
        if (status?.state === "ready") {
          setDelaySeconds(status.delaySeconds);
          return;
        }
        if (status?.state === "active") {
          hold(status);
          setMode("chip");
          setDelaySeconds(status.delaySeconds ?? DEFAULT_DELAY_S);
          return;
        }
        releaseAutoPopup(SLOT);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        releaseAutoPopup(SLOT);
      });
    return () => controller.abort();
  }, [locale, hold]);

  // Typing counts as busy even after the field loses focus, e.g. while she reads what she wrote.
  useEffect(() => {
    const mark = (e: Event) => {
      const t = e.target;
      if (t instanceof Element && (t.matches(FIELD) || t.closest("form"))) {
        lastBusy.current = Date.now();
      }
    };
    document.addEventListener("input", mark, true);
    document.addEventListener("focusin", mark, true);
    return () => {
      document.removeEventListener("input", mark, true);
      document.removeEventListener("focusin", mark, true);
    };
  }, []);

  // The sleigh comes on every page: the set time after the page opened, once she is not busy.
  useEffect(() => {
    if (delaySeconds === null || SKIP_PATH.test(pathname)) return;
    const pageStart = Date.now();
    let timer = 0;
    let flown = false;
    const fly = () => {
      if (flown) return;
      // She is reading the open gift card: no flight over it on this page.
      if (modeRef.current === "card" || modeRef.current === "flight") return;
      // A form or popup she is in comes first; the sleigh waits until she has been done with it for a while.
      if (busy()) lastBusy.current = Date.now();
      if (Date.now() - lastBusy.current < QUIET_MS) {
        timer = window.setTimeout(fly, RETRY_MS);
        return;
      }
      if (!takeAutoPopup(SLOT)) return;
      flown = true;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setMode(expiresRef.current > Date.now() ? "chip" : "gift");
      } else {
        setMode("flight");
      }
    };
    timer = window.setTimeout(fly, Math.max(0, delaySeconds * 1000 - (Date.now() - pageStart)));
    return () => window.clearTimeout(timer);
  }, [delaySeconds, pathname]);

  useEffect(() => {
    if (mode !== "flight") return;
    // The present lands in the corner; with a price still running, the timer chip is shown instead.
    const t = window.setTimeout(() => {
      setMode(expiresRef.current > Date.now() ? "chip" : "gift");
    }, FLIGHT_MS);
    return () => window.clearTimeout(t);
  }, [mode]);

  // The tap starts the claim (and with it the server's timer) while the lid comes off.
  const openGift = useCallback(() => {
    if (opening) return;
    setOpening(true);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const animation = new Promise<void>((done) =>
      window.setTimeout(done, still ? 0 : OPEN_MS),
    );
    const claim = fetch("/api/christmas/santa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locale }),
      cache: "no-store",
    })
      .then((r) => (r.ok ? (r.json() as Promise<SantaStatus>) : null))
      .catch(() => null);
    Promise.all([animation, claim]).then(([, status]) => {
      setOpening(false);
      if (status?.state === "new" || status?.state === "active") {
        hold(status);
        setFromGift(true);
        setMode("card");
        return;
      }
      setMode("idle");
      releaseAutoPopup(SLOT);
    });
  }, [opening, locale, hold]);

  const minimize = useCallback(() => {
    setFromGift(false);
    setMode("chip");
  }, []);

  // Hidden until the sleigh comes again on the next page.
  const dismiss = useCallback(() => {
    setFromGift(false);
    setMode("idle");
  }, []);

  useEffect(() => {
    if (mode !== "card") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") minimize();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, minimize]);

  if (mode === "idle" || SKIP_PATH.test(pathname)) return null;

  if (mode === "flight") return <Flight />;

  if (mode === "gift") return <GiftBox opening={opening} onOpen={openGift} copy={copy} />;

  // Time's up: the card and the chip go away; the next page brings a new gift.
  if (!offer || expired) return null;

  if (mode === "chip") {
    return (
      <div className="xmas-card-pop fixed bottom-4 left-4 z-[60] flex items-center gap-1.5 sm:bottom-6 sm:left-6">
        <button
          type="button"
          onClick={() => setMode("card")}
          className="flex items-center gap-3 rounded-full bg-xmas-800 py-1.5 pl-1.5 pr-5 text-cream shadow-[0_14px_34px_-10px_rgba(70,8,8,0.7)] ring-1 ring-tinsel-400/50 transition-colors hover:bg-xmas-700"
        >
          <GiftIcon size="sm" />
          <span className="text-left leading-tight">
            <span className="block text-xs font-medium text-cream/80">
              {copy.open}
            </span>
            <span className="block text-lg font-bold tabular-nums text-tinsel-300">
              {clock(remaining)}
            </span>
          </span>
        </button>
        <button
          type="button"
          onClick={dismiss}
          aria-label={copy.dismiss}
          className="grid h-8 w-8 place-items-center rounded-full bg-cream text-xmas-900 shadow-md ring-1 ring-xmas-900/10 transition-colors hover:bg-white"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
    );
  }

  return (
    <GiftCard
      locale={locale}
      copy={copy}
      offer={offer}
      remaining={remaining}
      onMinimize={minimize}
      fromGift={fromGift}
    />
  );
}

function GiftCard({
  locale,
  copy,
  offer,
  remaining,
  onMinimize,
  fromGift,
}: {
  locale: Locale;
  copy: SantaDictionary;
  offer: SantaOfferPublic;
  remaining: number;
  onMinimize: () => void;
  fromGift: boolean;
}) {
  const titleId = useId();
  const money = (cents: number) => formatCents(cents, "eur", locale);

  return (
    <section
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      className={cn(
        fromGift ? "xmas-card-in" : "xmas-card-pop",
        "fixed inset-x-3 bottom-3 z-[100] sm:inset-x-auto sm:bottom-6 sm:left-6 sm:w-[23rem]",
      )}
    >
      <div className="relative overflow-hidden rounded-[1.75rem] bg-cream shadow-[0_34px_80px_-24px_rgba(70,8,8,0.6)] ring-1 ring-xmas-900/10">
        {/* The lid: wrapping paper, ribbon, bow. */}
        <div className="xmas-wrap relative h-24 bg-xmas-700 sm:h-28">
          <span
            aria-hidden
            className="absolute inset-y-0 left-1/2 w-5 -translate-x-1/2 bg-tinsel-400"
          />
          <Bow
            id="santa-card"
            className="absolute left-1/2 top-2 w-24 -translate-x-1/2 drop-shadow-md"
          />
          <GiftTag className="absolute right-4 top-5 rotate-6 text-lg">
            −{offer.savedPercent}%
          </GiftTag>
          <p className="absolute bottom-3 left-5 max-w-[45%] text-xs font-semibold uppercase leading-snug tracking-[0.14em] text-cream">
            {copy.eyebrow}
          </p>
          <button
            type="button"
            onClick={onMinimize}
            aria-label={copy.minimize}
            className="absolute left-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-cream/95 text-xmas-900 shadow ring-1 ring-xmas-900/10 transition-colors hover:bg-white"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="px-5 pb-5 pt-4 sm:px-6">
          <div className="flex items-start gap-3">
            {offer.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={offer.image}
                alt=""
                className="mt-1 h-14 w-14 shrink-0 rounded-2xl object-cover ring-1 ring-xmas-900/10"
              />
            )}
            <div className="min-w-0">
              <h2
                id={titleId}
                className="font-display text-xl leading-snug text-xmas-900 sm:text-[1.35rem]"
              >
                {offer.title}
              </h2>
              <p className="mt-1 text-sm text-ink-soft">{copy.text}</p>
            </div>
          </div>

          <p className="mt-4 flex items-baseline gap-3">
            <span className="font-display text-4xl font-semibold text-xmas-800">
              {money(offer.santaCents)}
            </span>
            <span className="text-base text-slate">
              {copy.instead} <s>{money(offer.regularCents)}</s>
            </span>
          </p>

          <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-pine-900 px-4 py-2.5">
            <span className="text-sm leading-snug text-cream/85">
              {copy.timerLabel}
            </span>
            <span
              className="text-2xl font-bold tabular-nums text-tinsel-300"
              aria-live="off"
            >
              {clock(remaining)}
            </span>
          </div>

          <div className="mt-4">
            <BlackFridayBuyButton
              santa
              locale={locale}
              label={copy.buy}
              theme="christmas"
            />
          </div>
          <p className="mt-2 text-center text-xs text-ink-soft">
            {copy.note.replace("{minutes}", String(offer.minutes))}
          </p>
        </div>
      </div>
    </section>
  );
}

/** [dx, dy in px, size in px, colour] for the sparkles that fly out of the opening box. */
const SPARKLES: Array<[number, number, number, string]> = [
  [-46, -52, 7, "#e2cf9f"],
  [-24, -74, 5, "#fff7e6"],
  [0, -84, 8, "#e2cf9f"],
  [26, -72, 5, "#1f5a40"],
  [48, -50, 7, "#b3261b"],
  [-58, -22, 5, "#fff7e6"],
  [60, -26, 6, "#e2cf9f"],
  [14, -58, 4, "#b3261b"],
];

/** The wrapped present waiting in the corner; a tap opens it. */
function GiftBox({
  opening,
  onOpen,
  copy,
}: {
  opening: boolean;
  onOpen: () => void;
  copy: SantaDictionary;
}) {
  const uid = useId().replace(/:/g, "");
  const id = (name: string) => `${name}-${uid}`;
  const ref = (name: string) => `url(#${id(name)})`;
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={opening}
      aria-busy={opening}
      aria-label={copy.openGift}
      className="xmas-present group fixed bottom-4 left-4 z-[60] flex flex-col items-center rounded-3xl p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tinsel-400 focus-visible:ring-offset-2 sm:bottom-6 sm:left-6"
    >
      <span className="xmas-present-in relative block">
        <span
          className={cn(
            "relative block h-28 w-28 sm:h-32 sm:w-32",
            !opening && "xmas-present-hop",
          )}
        >
          <span
            aria-hidden
            className="xmas-present-glow pointer-events-none absolute -inset-5 rounded-full"
            style={{
              background:
                "radial-gradient(circle, rgb(239 224 180 / 0.55) 0%, transparent 68%)",
            }}
          />
          {opening && (
            <>
              <span
                aria-hidden
                className="xmas-burst pointer-events-none absolute z-10 left-1/2 top-[30%] -ml-16 -mt-16 h-32 w-32 rounded-full"
                style={{
                  background:
                    "radial-gradient(circle, rgb(255 244 214) 0%, rgb(232 200 128 / 0.9) 28%, rgb(214 178 104 / 0.4) 50%, transparent 70%)",
                }}
              />
              {SPARKLES.map(([dx, dy, size, color], i) => (
                <span
                  key={i}
                  aria-hidden
                  className="xmas-sparkle pointer-events-none absolute z-10 left-1/2 top-[30%]"
                  style={
                    {
                      "--dx": `${dx * 1.3}px`,
                      "--dy": `${dy * 1.3}px`,
                      width: size * 2.4,
                      height: size * 2.4,
                      marginLeft: -size * 1.2,
                      marginTop: -size * 1.2,
                      background: color,
                      clipPath:
                        "polygon(50% 0, 61% 39%, 100% 50%, 61% 61%, 50% 100%, 39% 61%, 0 50%, 39% 39%)",
                    } as React.CSSProperties
                  }
                />
              ))}
            </>
          )}
          <svg
            viewBox="0 0 120 120"
            aria-hidden
            className="relative block h-full w-full overflow-visible"
          >
            <defs>
              <linearGradient id={id("body")} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#b3261b" />
                <stop offset="1" stopColor="#6d150f" />
              </linearGradient>
              <linearGradient id={id("lid")} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#cc3a2c" />
                <stop offset="1" stopColor="#a52318" />
              </linearGradient>
              <linearGradient id={id("gold")} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#efe0b4" />
                <stop offset="1" stopColor="#b8a07a" />
              </linearGradient>
              <linearGradient id={id("goldDark")} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#c9ad74" />
                <stop offset="1" stopColor="#8f7648" />
              </linearGradient>
              <pattern id={id("paper")} width="12" height="12" patternUnits="userSpaceOnUse">
                <circle cx="3" cy="3" r="1.1" fill="#fff" opacity="0.22" />
                <circle cx="9" cy="9" r="1.1" fill="#f3e2b0" opacity="0.3" />
              </pattern>
              <filter id={id("blur")} x="-30%" y="-100%" width="160%" height="300%">
                <feGaussianBlur stdDeviation="2.5" />
              </filter>
            </defs>
            <ellipse
              cx="60"
              cy="112"
              rx="40"
              ry="5"
              fill="#000"
              opacity="0.18"
              filter={ref("blur")}
            />
            <g className={opening ? "xmas-present-shake" : undefined}>
              {/* Box in dotted wrapping paper; the right face sits in shadow. */}
              <rect x="18" y="52" width="84" height="56" rx="4" fill={ref("body")} />
              <rect x="18" y="52" width="84" height="56" rx="4" fill={ref("paper")} />
              <path
                d="M74 52H98a4 4 0 0 1 4 4V104a4 4 0 0 1-4 4H74Z"
                fill="#000"
                opacity="0.16"
              />
              <rect x="18" y="72" width="84" height="10" fill={ref("gold")} />
              <rect x="18" y="80.8" width="84" height="1.2" fill="#7a6440" opacity="0.45" />
              <rect x="54" y="52" width="12" height="56" fill={ref("gold")} />
              <rect x="64.8" y="52" width="1.2" height="56" fill="#7a6440" opacity="0.45" />
              <g className={cn("xmas-lid", opening && "xmas-lid-off")}>
                <rect x="12" y="38" width="96" height="18" rx="4" fill={ref("lid")} />
                <rect x="12" y="38" width="96" height="18" rx="4" fill={ref("paper")} />
                <rect x="15" y="39.5" width="90" height="2.5" rx="1.25" fill="#fff" opacity="0.22" />
                <rect x="14" y="56" width="92" height="2.5" rx="1.25" fill="#000" opacity="0.28" />
                <rect x="54" y="38" width="12" height="18" fill={ref("gold")} />
                <rect x="64.8" y="38" width="1.2" height="18" fill="#7a6440" opacity="0.45" />
                {/* Bow: two tails, two loops with their inner fold, a knot. */}
                <path d="M57 38C52 44 47 50 44 57L50 55.5L53 60C55 52 58 45 60 40Z" fill={ref("goldDark")} />
                <path d="M63 38C68 44 73 50 76 57L70 55.5L67 60C65 52 62 45 60 40Z" fill={ref("goldDark")} />
                <path d="M60 36C50 21 29 16 29 29C29 40 48 41 60 36Z" fill={ref("gold")} />
                <path d="M60 36C70 21 91 16 91 29C91 40 72 41 60 36Z" fill={ref("gold")} />
                <path d="M58 35C50 27 38 24 37 30C36.5 35 48 37 58 35Z" fill={ref("goldDark")} opacity="0.75" />
                <path d="M62 35C70 27 82 24 83 30C83.5 35 72 37 62 35Z" fill={ref("goldDark")} opacity="0.75" />
                <g fill="none" stroke="#fff" strokeOpacity="0.5" strokeWidth="1.2" strokeLinecap="round">
                  <path d="M33 25C37 20 46 21 53 28" />
                  <path d="M87 25C83 20 74 21 67 28" />
                </g>
                <rect x="54.5" y="30.5" width="11" height="10" rx="3.5" fill={ref("gold")} />
                <rect x="54.5" y="30.5" width="11" height="10" rx="3.5" fill="none" stroke="#8f7648" strokeOpacity="0.5" />
                <circle cx="58" cy="33.5" r="1.6" fill="#fff" opacity="0.45" />
              </g>
            </g>
          </svg>
        </span>
      </span>
      <span className="mt-1 block rounded-full bg-xmas-800 px-3.5 py-1.5 text-center leading-tight text-cream shadow-[0_10px_24px_-8px_rgba(70,8,8,0.7)] ring-1 ring-tinsel-400/50">
        <span className="block text-sm font-bold">{copy.giftLabel}</span>
        <span className="block text-[11px] text-cream/80">{copy.giftHint}</span>
      </span>
    </button>
  );
}

/** A wrapped present: red paper, gold ribbon both ways, bow on top. */
function GiftIcon({ size }: { size: "sm" | "lg" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative block shrink-0",
        size === "lg" ? "h-24 w-24" : "h-11 w-11",
      )}
    >
      <span className="xmas-wrap absolute inset-x-[4%] bottom-0 top-[26%] rounded-[18%] bg-xmas-700 shadow-[0_12px_24px_-8px_rgba(70,8,8,0.65)]" />
      <span className="absolute bottom-0 left-1/2 top-[26%] w-[17%] -translate-x-1/2 bg-tinsel-400" />
      <span className="absolute inset-x-[4%] top-[55%] h-[15%] bg-tinsel-400" />
      <Bow
        id={`santa-gift-${size}`}
        className="absolute left-1/2 top-0 w-[80%] -translate-x-1/2"
      />
    </span>
  );
}

/** Left %, top %, size in px. */
const STARS: Array<[number, number, number]> = [
  [6, 10, 2],
  [15, 32, 1.5],
  [24, 7, 2.5],
  [33, 21, 1.5],
  [42, 5, 2],
  [51, 15, 1.5],
  [58, 34, 2],
  [86, 9, 2.5],
  [93, 27, 1.5],
  [89, 46, 2],
  [10, 52, 1.5],
  [22, 63, 2],
  [80, 61, 1.5],
  [97, 4, 2],
  [3, 30, 2],
  [66, 44, 1.5],
];

/**
 * The one-off show: the page dims to a night sky, the sleigh comes out of the moon towards the
 * screen, Santa waves and tosses the gift into the corner, then the sleigh sweeps past the camera.
 */
function Flight() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-[70] overflow-hidden"
    >
      <div className="xmas-night absolute inset-0">
        <div className="xmas-moon absolute left-[72%] top-[22%] aspect-square w-[46vw] max-w-[18rem] -translate-x-1/2 -translate-y-1/2 rounded-full sm:w-[22vw]" />
        {STARS.map(([left, top, size], i) => (
          <span
            key={`${left}-${top}`}
            className="xmas-star absolute rounded-full bg-cream"
            style={{
              left: `${left}%`,
              top: `${top}%`,
              width: size,
              height: size,
              animationDelay: `${(i % 5) * -0.25}s`,
            }}
          />
        ))}
      </div>
      <div className="xmas-sleigh absolute left-0 top-0 w-[60vw] sm:w-[min(26rem,34vw)]">
        <Sleigh />
      </div>
      <div className="absolute bottom-5 left-5 sm:bottom-8 sm:left-8">
        <div className="xmas-gift-x">
          <div className="xmas-gift-y">
            <div className="xmas-gift-wiggle">
              <GiftIcon size="lg" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** One reindeer mid-leap, drawn facing right around its body centre. */
function Reindeer({
  x,
  y,
  tilt,
  late,
}: {
  x: number;
  y: number;
  tilt: number;
  late?: boolean;
}) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt})`}>
      <g className={cn("xmas-bob", late && "xmas-bob-late")}>
        <ellipse cx="0" cy="0" rx="20" ry="8.5" />
        <path d="M12 -4 C18 -10 22 -16 26 -20 L34 -22 C37 -22 38.5 -19 35.5 -17 L29 -14 C24 -10 20 -4 16 2 Z" />
        <path d="M27 -21 L22.5 -25 L25.5 -19.5 Z" />
        <g
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        >
          <path d="M27 -22 C25.5 -28 24 -32 20 -36 M24.5 -29 L19 -30.5 M22.5 -33 L24 -38.5" />
          <path d="M29.5 -22 C31 -28 32.5 -32 30.5 -37.5 M31.5 -30 L36 -33" />
        </g>
        <g
          fill="none"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M13 5 L24 10 L31.5 8" />
          <path d="M9 6 L19 14 L23 19.5" />
          <path d="M-13 5 L-24 9 L-33 7" />
          <path d="M-9 6 L-19 13 L-26.5 15" />
          <path d="M-19 -3 L-25 -7.5" />
        </g>
      </g>
    </g>
  );
}

const SPARKS: Array<[number, number, number]> = [
  [92, 62, 2.6],
  [77, 68, 2.2],
  [63, 59, 1.9],
  [49, 70, 1.6],
  [35, 61, 1.3],
  [21, 69, 1.1],
  [9, 62, 0.9],
];

/** Drawn facing right; the flight mirrors it so it travels right to left. */
function Sleigh() {
  return (
    <svg
      viewBox="0 -6 360 104"
      className="block h-auto w-full -scale-x-100 text-xmas-950"
    >
      {/* Gold dust behind the runners. */}
      <path
        d="M4 70 C34 58 66 76 100 66"
        fill="none"
        className="stroke-tinsel-300"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="0.5 8"
        opacity="0.8"
      />
      {SPARKS.map(([cx, cy, r], i) => (
        <circle
          key={cx}
          cx={cx}
          cy={cy}
          r={r}
          className="xmas-spark fill-tinsel-300"
          style={{ animationDelay: `${-i * 0.13}s` }}
        />
      ))}
      <path
        d="M66 47 L67.3 50.7 L71 52 L67.3 53.3 L66 57 L64.7 53.3 L61 52 L64.7 50.7 Z"
        className="xmas-spark fill-tinsel-400"
      />
      <path
        d="M30 74 L30.9 76.6 L33.5 77.5 L30.9 78.4 L30 81 L29.1 78.4 L26.5 77.5 L29.1 76.6 Z"
        className="xmas-spark fill-tinsel-400"
        style={{ animationDelay: "-0.4s" }}
      />

      <g fill="currentColor">
        {/* Harness and reins. */}
        <path
          d="M206 58 C220 58 236 56 254 53"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        />
        <path
          d="M179 48 C205 46 230 46 252 45 M262 41 C282 39 300 33 320 30"
          fill="none"
          className="stroke-tinsel-400"
          strokeWidth="1.4"
        />

        {/* Sack, Santa, sleigh. */}
        <path
          d="M110 62 C106 46 111 31 123 29 C131 28 136 35 134 45 L132 62 Z"
          className="fill-pine-700"
        />
        <path
          d="M118 34 L131 32.5"
          fill="none"
          className="stroke-tinsel-400"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* The waving arm, raised behind the body. */}
        <g className="xmas-wave">
          <path
            d="M141 47 C136 38 131 28 127 19"
            fill="none"
            className="stroke-xmas-600"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <circle cx="126" cy="15.5" r="4.8" className="fill-cream" />
          <path
            d="M121.8 20.5 L130.5 18.8"
            fill="none"
            className="stroke-cream"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </g>
        <path
          d="M133 62 C131 48 137 41 147 41 C157 41 163 49 163 62 Z"
          className="fill-xmas-600"
        />
        <path
          d="M158 47 C166 49 172 50 179 48"
          fill="none"
          className="stroke-xmas-600"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle cx="149" cy="34" r="7" className="fill-[#e8cba8]" />
        <path
          d="M142 31 C143 24 149 20 156 22 L165 26 L157 30 Z"
          className="fill-xmas-600"
        />
        <path
          d="M141.5 31 L157 31"
          fill="none"
          className="stroke-cream"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="166" cy="26" r="3" className="fill-cream" />
        <path
          d="M152 36 C158 38 160 44 154 48.5 C150 46.5 148 42 148 38 Z"
          className="fill-cream"
        />
        <path
          d="M104 44 C103 34 114 31 118 39 L126 62 L178 62 C188 62 192 55 197 51 C203 46 211 50 207 57 C201 69 190 77 174 77 L120 77 C108 77 103 67 103 57 Z"
          className="fill-xmas-800"
        />
        <path
          d="M106 88 L186 88 C198 88 206 82 208 73 M122 77 L120 88 M170 77 L172 88"
          fill="none"
          className="stroke-tinsel-400"
          strokeWidth="3.5"
          strokeLinecap="round"
        />

        <g className="text-[#7a5232]">
          <Reindeer x={240} y={52} tilt={-6} />
          <Reindeer x={308} y={40} tilt={-9} late />
        </g>
      </g>
    </svg>
  );
}
