import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Tree ornaments for the Christmas page: glass balls on gold strings, the big
 * one with Vesi's portrait, a gift tag, a ribbon bow and the guarantee seal.
 * Decoration only; every number shown in them comes from the caller.
 */

export type OrnamentTone = "red" | "pine" | "gold";

const SPHERE: Record<OrnamentTone, string> = {
  red: "bg-[radial-gradient(circle_at_32%_28%,#e2553f_0%,#b3261b_28%,#6d150f_70%,#3a0b07_100%)] text-white",
  pine: "bg-[radial-gradient(circle_at_32%_28%,#3f9068_0%,#1f5a40_32%,#10301f_72%,#06140d_100%)] text-white",
  gold: "bg-[radial-gradient(circle_at_32%_28%,#fff4d6_0%,#e8c872_26%,#b8923a_68%,#6e521a_100%)] text-xmas-950",
};

const GOLD_RIM =
  "bg-[conic-gradient(from_210deg,#8a6a24,#f3dfa2_18%,#d4ad4f_32%,#7a5b1c_50%,#f3dfa2_68%,#b8923a_84%,#8a6a24)]";

/** The gold cap and loop an ornament hangs by. */
function Cap({ className }: { className?: string }) {
  return (
    <span aria-hidden className="relative z-10 flex flex-col items-center">
      <span className="h-3 w-3 rounded-full border-2 border-tinsel-400" />
      <span
        className={cn(
          "-mt-0.5 h-3 w-8 rounded-t-[5px] bg-[repeating-linear-gradient(90deg,#8a6a24_0_3px,#f3dfa2_3px_6px,#d4ad4f_6px_9px)] shadow-[0_2px_0_#5c4514]",
          className,
        )}
      />
    </span>
  );
}

/** The gold thread from the garland down to the cap. */
function Thread({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "w-px bg-gradient-to-b from-tinsel-300/0 via-tinsel-300/60 to-tinsel-400",
        className,
      )}
    />
  );
}

/** A glass ball on a string. Size the ball with `className`, the string with `stringClassName`. */
export function Ornament({
  tone,
  className,
  stringClassName,
  capClassName,
  band = false,
  swing = true,
  delay,
  children,
}: {
  tone: OrnamentTone;
  className?: string;
  stringClassName?: string;
  capClassName?: string;
  /** A gold band round the middle; only for balls with nothing written on them. */
  band?: boolean;
  swing?: boolean;
  /** Negative delays start the swing mid-way, so neighbours never move in step. */
  delay?: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn("flex flex-col items-center", swing && "xmas-swing")}
      style={delay ? { animationDelay: delay } : undefined}
    >
      <Thread className={stringClassName} />
      <Cap className={capClassName} />
      <div
        className={cn(
          "relative -mt-1 flex items-center justify-center overflow-hidden rounded-full text-center shadow-[inset_0_-14px_26px_rgb(0_0_0/0.35),0_18px_30px_-12px_rgb(0_0_0/0.5)]",
          SPHERE[tone],
          className,
        )}
      >
        {band && (
          <span
            aria-hidden
            className="absolute inset-x-0 top-1/2 h-[16%] -translate-y-1/2 bg-[linear-gradient(180deg,#8a6a24,#f3dfa2_45%,#b8923a)] opacity-90"
          />
        )}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(circle_at_30%_24%,rgb(255_255_255/0.55),transparent_24%)]"
        />
        {children}
      </div>
    </div>
  );
}

/** Vesi's portrait inside a big gold-rimmed ball that hangs from the garland. */
export function PortraitBauble({
  src,
  alt,
  tag,
}: {
  src: string;
  alt: string;
  /** Something hanging off the ball, e.g. the gift tag with the biggest discount. */
  tag?: ReactNode;
}) {
  return (
    <div className="xmas-swing relative flex flex-col items-center [animation-duration:7.5s]">
      <Thread className="h-8 sm:h-20 lg:h-32" />
      <Cap className="h-6 w-16 rounded-t-[7px] sm:h-7 sm:w-20" />
      <div
        className={cn(
          "relative -mt-1 aspect-square w-52 rounded-full p-2 shadow-[0_40px_90px_-25px_rgb(0_0_0/0.75),0_0_100px_-20px_rgb(232_200_114/0.45)] sm:w-72 sm:p-2.5 lg:w-[22rem]",
          GOLD_RIM,
        )}
      >
        {/* Out of the flow, so the photo's own height cannot stretch the ball into an egg. */}
        <div className="absolute inset-2 overflow-hidden rounded-full sm:inset-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            fetchPriority="high"
            className="h-full w-full origin-[50%_35%] scale-110 object-cover object-[50%_22%]"
          />
          <span
            aria-hidden
            className="absolute inset-0 rounded-full shadow-[inset_0_-44px_70px_rgb(42_8_6/0.5),inset_0_0_0_1px_rgb(0_0_0/0.25)]"
          />
          <span
            aria-hidden
            className="absolute inset-0 rounded-full bg-[radial-gradient(ellipse_at_30%_16%,rgb(255_255_255/0.45),transparent_30%)]"
          />
        </div>
        {tag}
      </div>
    </div>
  );
}

/** A cream gift tag with a punched hole. */
export function GiftTag({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("[filter:drop-shadow(0_12px_14px_rgb(42_8_6/0.35))]", className)}>
      <div className="relative bg-cream py-2.5 pl-9 pr-5 [clip-path:polygon(22px_0,100%_0,100%_100%,22px_100%,0_50%)]">
        <span
          aria-hidden
          className="absolute left-[11px] top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-xmas-900/80"
        />
        {children}
      </div>
    </div>
  );
}

/** A gold ribbon bow. `id` keeps the gradient unique when several bows share a page. */
export function Bow({ id, className }: { id: string; className?: string }) {
  const gradient = `xmas-bow-${id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const fill = `url(#${gradient})`;
  return (
    <svg viewBox="0 0 120 70" aria-hidden className={className}>
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f6e4ad" />
          <stop offset="0.5" stopColor="#d4ad4f" />
          <stop offset="1" stopColor="#8a6a24" />
        </linearGradient>
      </defs>
      <path d="M56 40 L42 68 L50 66 L60 44 Z" fill={fill} />
      <path d="M64 40 L78 68 L70 66 L60 44 Z" fill={fill} />
      <path d="M60 36 C44 8 8 4 10 28 C12 48 42 46 60 36 Z" fill={fill} />
      <path d="M60 36 C76 8 112 4 110 28 C108 48 78 46 60 36 Z" fill={fill} />
      <path d="M58 36 C46 20 24 18 24 30 C24 40 44 40 58 36 Z" fill="#6e521a" opacity="0.35" />
      <path d="M62 36 C74 20 96 18 96 30 C96 40 76 40 62 36 Z" fill="#6e521a" opacity="0.35" />
      <ellipse cx="60" cy="37" rx="10" ry="9" fill={fill} stroke="#8a6a24" strokeWidth="1.5" />
    </svg>
  );
}

/** A red seal with the guarantee days in the middle and its name running round the edge. */
export function GuaranteeSeal({
  number,
  unit,
  ring,
}: {
  number: string;
  unit: string;
  ring: string;
}) {
  // Short names go round twice so the ring never looks sparse.
  const repeats = ring.length > 20 ? 1 : 2;
  const text = Array.from({ length: repeats }, () => `${ring.toUpperCase()}  ✦  `).join("");
  return (
    <div className="relative aspect-square w-56 sm:w-64">
      <svg viewBox="0 0 200 200" aria-hidden className="xmas-spin absolute inset-0 h-full w-full">
        <defs>
          <path id="xmas-seal-ring" d="M100,100 m-80,0 a80,80 0 1,1 160,0 a80,80 0 1,1 -160,0" />
        </defs>
        <text className="fill-xmas-800 text-[12px] font-bold">
          <textPath href="#xmas-seal-ring" textLength={500} lengthAdjust="spacing">
            {text}
          </textPath>
        </text>
      </svg>
      <div className="absolute inset-[19%] flex flex-col items-center justify-center rounded-full bg-xmas-700 bg-[radial-gradient(circle_at_32%_28%,#c8392a,#8f1d16_55%,#4b0e0a)] text-white shadow-[0_20px_40px_-18px_rgb(75_14_10/0.8)] ring-4 ring-tinsel-400 ring-offset-4 ring-offset-cream">
        <span className="font-display text-6xl font-semibold leading-none">{number}</span>
        <span className="mt-1 text-sm font-bold uppercase tracking-[0.2em] text-tinsel-300">
          {unit}
        </span>
      </div>
    </div>
  );
}
