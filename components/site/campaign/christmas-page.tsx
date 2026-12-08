import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Gift, Plus, Snowflake } from "lucide-react";
import type { Locale } from "@/i18n/config";
import type {
  CampaignDictionary,
  ChristmasPageDictionary,
  Dictionary,
} from "@/i18n/types";
import type {
  BlackFridayBundleOffer,
  BlackFridayOffer,
} from "@/lib/black-friday/offers";
import { cn } from "@/lib/utils";
import { BlackFridayCountdown } from "@/components/site/black-friday/countdown";
import type { BlackFridayCardCopy } from "@/components/site/black-friday/offer-cards";
import { Garland, Snowfall, TreeLine } from "@/components/site/campaign/christmas-decor";
import {
  GiftTag,
  GuaranteeSeal,
  Ornament,
  PortraitBauble,
  type OrnamentTone,
} from "@/components/site/campaign/christmas-ornaments";
import {
  ChristmasGiftCard,
  ChristmasOfferCard,
} from "@/components/site/campaign/christmas-cards";

/**
 * The Christmas offers page, top to bottom: Vesi in a gold ball over a red
 * night, a row of what the programs give, the bundles wrapped as
 * presents, single offers on a pine-green night, a card from Vesi, client
 * results hanging like ornaments, the guarantee seal with the questions, and
 * the countdown once more before the footer.
 */

const HERO_PORTRAIT = "/images/3.jpg";
const LETTER_PORTRAIT = "/images/5.jpg";

const NIGHT_RED =
  "bg-xmas-900 bg-[radial-gradient(110%_80%_at_70%_10%,var(--color-xmas-700)_0%,var(--color-xmas-900)_50%,var(--color-xmas-950)_100%)]";

const GOLD_BUTTON =
  "inline-flex min-h-14 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-tinsel-400 px-9 py-3.5 text-lg font-bold text-xmas-900 shadow-[0_14px_36px_-10px_rgb(232_200_114/0.75)] transition-[background-color,transform] hover:bg-tinsel-300 active:scale-[0.98]";

export type ChristmasCampaignProps = {
  locale: Locale;
  copy: CampaignDictionary;
  page: ChristmasPageDictionary;
  proof: Dictionary["proof"]["items"];
  /** Offers can be bought now (public phase, or early with the right key). */
  open: boolean;
  offers: readonly BlackFridayOffer[];
  bundles: readonly BlackFridayBundleOffer[];
  cardCopy: BlackFridayCardCopy;
  earlyKey?: string;
  /** End of the campaign in ms, NaN when there is none. */
  deadline: number;
  now: number;
  deadlineLabel: string;
  formHref: string | null;
};

function Countdown({
  copy,
  deadline,
  now,
  deadlineLabel,
}: {
  copy: CampaignDictionary;
  deadline: number;
  now: number;
  deadlineLabel: string;
}) {
  return (
    <div className="inline-flex flex-col items-center rounded-3xl border border-tinsel-400/25 bg-black/25 px-5 py-5 shadow-[0_20px_60px_-20px_rgb(0_0_0/0.6)] backdrop-blur-sm sm:px-7">
      <BlackFridayCountdown
        deadline={deadline}
        now={now}
        label={copy.countdownLabel}
        units={copy.countdownUnits}
      />
      {deadlineLabel && (
        <p className="mt-3 text-sm text-white/70">
          {copy.deadlineLabel}: {deadlineLabel}
        </p>
      )}
    </div>
  );
}

/** Soft gold lights out of focus behind the hero. */
function Bokeh() {
  const lights: [string, string, string, string][] = [
    ["6%", "18%", "h-28 w-28", "0s"],
    ["38%", "8%", "h-16 w-16", "-2s"],
    ["58%", "62%", "h-36 w-36", "-4s"],
    ["86%", "30%", "h-24 w-24", "-1s"],
    ["20%", "70%", "h-20 w-20", "-5s"],
  ];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {lights.map(([left, top, size, delay]) => (
        <span
          key={`${left}-${top}`}
          className={cn("xmas-bokeh absolute rounded-full bg-tinsel-300/25 blur-2xl", size)}
          style={{ left, top, animationDelay: delay }}
        />
      ))}
    </div>
  );
}

function Hero({
  copy,
  page,
  countdown,
  showCta,
  maxPercent,
}: {
  copy: CampaignDictionary;
  page: ChristmasPageDictionary;
  countdown: ReactNode;
  showCta: boolean;
  maxPercent: number;
}) {
  return (
    <section className={cn("relative isolate overflow-hidden text-white", NIGHT_RED)}>
      <Snowfall />
      <Bokeh />
      <Garland className="absolute inset-x-0 top-0 z-20" />

      <div className="relative z-10 mx-auto grid max-w-7xl gap-4 px-4 lg:grid-cols-[1.2fr_0.8fr] lg:gap-10">
        <div className="order-2 pb-6 text-center lg:order-1 lg:self-center lg:pb-8 lg:pt-20 lg:text-left">
          <p className="xmas-rise inline-flex items-center gap-2 rounded-full border border-tinsel-400/40 bg-black/25 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.22em] text-tinsel-300 backdrop-blur-sm sm:text-sm">
            <Snowflake className="h-4 w-4" aria-hidden />
            {copy.eyebrow}
          </p>
          <h1 className="xmas-rise mt-6 pb-2 font-display text-[2.35rem] font-semibold leading-[1.05] tracking-tight [animation-delay:120ms] sm:text-6xl lg:text-[3.5rem] xl:text-[4rem]">
            <span className="block">{copy.title}</span>
            {copy.titleAccent && (
              <span className="block italic text-tinsel-400 [text-shadow:0_0_42px_rgb(232_200_114/0.35)]">
                {copy.titleAccent}
              </span>
            )}
          </h1>
          <p className="xmas-rise mx-auto mt-6 max-w-xl text-lg leading-relaxed text-white/85 [animation-delay:240ms] sm:text-xl lg:mx-0">
            {copy.subtitle}
          </p>
          {(showCta || countdown) && (
            // Side by side on wide screens so the button stays above the fold.
            <div className="xmas-rise mt-8 flex flex-col items-center gap-6 [animation-delay:360ms] lg:flex-row lg:items-center">
              {showCta && (
                <a href="#offers" className={GOLD_BUTTON}>
                  {copy.popup.cta} <ArrowDown className="h-5 w-5" aria-hidden />
                </a>
              )}
              {countdown}
            </div>
          )}
        </div>

        <div className="relative order-1 flex justify-center lg:order-2">
          <div aria-hidden className="absolute left-0 top-0 hidden sm:block">
            <Ornament
              tone="pine"
              band
              stringClassName="h-28 lg:h-44"
              className="h-16 w-16 lg:h-20 lg:w-20"
              delay="-2s"
            />
          </div>
          <div aria-hidden className="absolute right-0 top-0 hidden sm:block lg:right-10">
            <Ornament
              tone="gold"
              band
              stringClassName="h-16 lg:h-12"
              className="h-14 w-14 lg:h-[4.5rem] lg:w-[4.5rem]"
              delay="-4s"
            />
          </div>
          <div aria-hidden className="absolute right-0 top-0 hidden lg:block">
            <Ornament
              tone="red"
              band
              stringClassName="h-[24rem]"
              className="h-12 w-12"
              capClassName="h-2.5 w-6"
              delay="-1s"
            />
          </div>
          <PortraitBauble
            src={HERO_PORTRAIT}
            alt={page.portraitAlt}
            tag={
              maxPercent > 0 ? (
                <GiftTag className="absolute -left-4 bottom-[10%] z-20 -rotate-[10deg] sm:-left-10">
                  <span className="block text-[11px] font-bold uppercase tracking-[0.2em] text-xmas-700">
                    {page.upTo}
                  </span>
                  <span className="block font-display text-4xl font-semibold leading-none text-xmas-800 sm:text-5xl">
                    −{maxPercent}%
                  </span>
                </GiftTag>
              ) : null
            }
          />
        </div>
      </div>

      <TreeLine className="relative z-10 -mb-px mt-4" />
    </section>
  );
}

/** One straight row of what the programs give, on the snow under the trees. */
function Perks({ items }: { items: string[] }) {
  return (
    <div className="bg-cream px-4 pb-4 pt-6 sm:pt-8">
      <ul className="mx-auto flex max-w-6xl flex-wrap justify-center gap-x-8 gap-y-3">
        {items.map((text) => (
          <li
            key={text}
            className="flex items-center gap-2 font-display text-lg italic text-xmas-800"
          >
            <Snowflake className="h-4 w-4 shrink-0 text-tinsel-500" aria-hidden />
            {text}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SectionHeading({
  id,
  title,
  text,
  dark = false,
}: {
  id: string;
  title: string;
  text: string;
  dark?: boolean;
}) {
  return (
    <div className="max-w-2xl">
      <h2
        id={id}
        className={cn(
          "font-display text-4xl font-semibold tracking-tight sm:text-5xl",
          dark ? "text-white" : "text-slate-800",
        )}
      >
        {title}
      </h2>
      <p className={cn("mt-3 text-lg leading-relaxed", dark ? "text-white/75" : "text-ink-soft")}>
        {text}
      </p>
    </div>
  );
}

function Letter({ page }: { page: ChristmasPageDictionary }) {
  return (
    <section className="bg-cream px-4 pb-24 pt-20">
      <div className="xmas-reveal relative mx-auto max-w-3xl -rotate-[0.6deg] rounded-md bg-white px-7 pb-12 pt-16 shadow-[0_40px_80px_-40px_rgb(75_14_10/0.45),0_2px_6px_rgb(16_48_31/0.06)] sm:px-14">
        {/* Airmail edge in the Christmas colours. */}
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-2.5 rounded-t-md bg-[repeating-linear-gradient(-45deg,var(--color-xmas-700)_0_12px,#fff_12px_18px,var(--color-pine-800)_18px_30px,#fff_30px_36px)]"
        />
        <div
          aria-hidden
          className="absolute -top-8 right-5 rotate-[6deg] [filter:drop-shadow(0_10px_12px_rgb(42_8_6/0.25))] sm:right-10"
        >
          <div className="xmas-stamp w-24 bg-white sm:w-28">
            <div className="aspect-[4/5] overflow-hidden bg-xmas-700">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={LETTER_PORTRAIT}
                alt=""
                loading="lazy"
                className="h-full w-full origin-[50%_30%] scale-150 object-cover object-[50%_25%]"
              />
            </div>
          </div>
        </div>

        <p className="font-display text-3xl italic text-xmas-800">{page.letterGreeting}</p>
        {page.letterParagraphs.map((paragraph) => (
          <p
            key={paragraph}
            className="mt-5 max-w-[34em] font-display text-xl leading-relaxed text-slate-700 sm:text-[1.35rem]"
          >
            {paragraph}
          </p>
        ))}
        <p className="mt-6 font-display text-xl text-slate-700 sm:text-[1.35rem]">
          {page.letterClosing}
        </p>
        <div className="mt-8 flex flex-wrap items-end gap-x-4 gap-y-1">
          <span className="pb-1 font-display text-5xl italic leading-[1.1] text-xmas-700">
            {page.letterSignature}
          </span>
          <span className="pb-3 text-sm text-ink-soft">{page.letterRole}</span>
        </div>
      </div>
    </section>
  );
}

const RESULT_TONES: OrnamentTone[] = ["red", "gold", "pine"];
/** Strings of different lengths on wide screens, so the row hangs like a real branch. */
const RESULT_STRINGS = ["lg:h-6", "lg:h-20", "lg:h-10", "lg:h-24", "lg:h-8", "lg:h-16"];

function Results({ page, items }: { page: ChristmasPageDictionary; items: Dictionary["proof"]["items"] }) {
  return (
    <section aria-labelledby="xmas-results" className="bg-white">
      <div className="mx-auto max-w-6xl px-4 py-24">
        <h2
          id="xmas-results"
          className="font-display text-4xl font-semibold tracking-tight text-slate-800 sm:text-5xl"
        >
          {page.resultsTitle}
        </h2>
        <div className="relative mt-12">
          <span
            aria-hidden
            className="absolute inset-x-0 top-0 hidden h-[3px] rounded-full bg-[linear-gradient(90deg,transparent,var(--color-tinsel-400)_8%,var(--color-tinsel-500)_92%,transparent)] lg:block"
          />
          <ul className="grid grid-cols-2 gap-x-4 gap-y-12 sm:grid-cols-3 lg:grid-cols-6">
            {items.map((item, i) => (
              <li key={item.name} className="flex flex-col items-center text-center">
                <Ornament
                  tone={RESULT_TONES[i % RESULT_TONES.length]}
                  stringClassName={cn("h-4", RESULT_STRINGS[i % RESULT_STRINGS.length])}
                  className="h-32 w-32 sm:h-36 sm:w-36 lg:h-[9.5rem] lg:w-[9.5rem]"
                  delay={`${-i * 0.9}s`}
                >
                  <span className="relative px-3">
                    <span className="block font-display text-2xl font-semibold leading-tight sm:text-[1.65rem]">
                      {item.value}
                    </span>
                    <span className="mt-1 block text-xs leading-snug opacity-85">{item.label}</span>
                  </span>
                </Ornament>
                <p className="mt-4 font-semibold text-slate-800">{item.name}</p>
                {item.note && (
                  <p className="mt-1 max-w-[14rem] text-sm leading-snug text-ink-soft">
                    {item.note}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-12 text-sm text-ink-soft">{page.resultsNote}</p>
      </div>
    </section>
  );
}

function GuaranteeAndQuestions({
  copy,
  page,
}: {
  copy: CampaignDictionary;
  page: ChristmasPageDictionary;
}) {
  return (
    <section className="bg-cream">
      <div className="mx-auto grid max-w-6xl gap-16 px-4 py-24 lg:grid-cols-[0.85fr_1.15fr] lg:gap-20">
        <div className="flex flex-col items-center text-center lg:sticky lg:top-28 lg:self-start">
          <GuaranteeSeal number={page.sealNumber} unit={page.sealUnit} ring={page.sealRing} />
          <h2 className="mt-8 font-display text-3xl font-semibold text-slate-800">
            {copy.guaranteeTitle}
          </h2>
          <p className="mt-3 max-w-sm leading-relaxed text-ink-soft">{copy.guaranteeText}</p>
        </div>
        <div>
          <h2 className="font-display text-3xl font-semibold text-slate-800 sm:text-4xl">
            {copy.faqTitle}
          </h2>
          <div className="mt-8 space-y-3">
            {copy.faq.map((item, i) => (
              <details
                key={item.q}
                open={i === 0}
                className="group rounded-2xl border border-forest-100 bg-white p-5 open:shadow-card sm:p-6"
              >
                <summary className="flex cursor-pointer list-none items-start justify-between gap-4 font-semibold text-slate-800 [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <Plus
                    className="mt-0.5 h-5 w-5 shrink-0 text-xmas-700 transition-transform group-open:rotate-45"
                    aria-hidden
                  />
                </summary>
                <p className="mt-3 leading-relaxed text-ink-soft">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function FinalCall({
  copy,
  page,
  countdown,
}: {
  copy: CampaignDictionary;
  page: ChristmasPageDictionary;
  countdown: ReactNode;
}) {
  return (
    <section className={cn("relative isolate overflow-hidden text-white", NIGHT_RED)}>
      <Snowfall />
      <Garland className="absolute inset-x-0 top-0 z-10" />
      <div className="relative z-10 mx-auto max-w-4xl px-4 pb-24 pt-28 text-center">
        <h2 className="font-display text-4xl font-semibold leading-[1.08] tracking-tight sm:text-6xl">
          <span className="block">{page.finalTitle}</span>
          <span className="block pb-1 italic text-tinsel-400">{page.finalAccent}</span>
        </h2>
        {countdown && <div className="mt-10">{countdown}</div>}
        <div className="mt-10">
          <a href="#offers" className={GOLD_BUTTON}>
            {copy.popup.cta} <ArrowUp className="h-5 w-5" aria-hidden />
          </a>
        </div>
      </div>
    </section>
  );
}

function EarlyAccess({ copy, formHref }: { copy: CampaignDictionary; formHref: string | null }) {
  return (
    <section className="bg-cream px-4 pb-24 pt-10">
      <div className="mx-auto max-w-2xl rounded-[28px] bg-white p-8 text-center shadow-card sm:p-12">
        <Gift className="mx-auto h-10 w-10 text-xmas-700" aria-hidden />
        <p className="mt-4 text-sm font-semibold uppercase tracking-widest text-xmas-700">
          {copy.earlyAccessEyebrow}
        </p>
        <h2 className="mt-3 font-display text-3xl font-semibold text-slate-800">
          {copy.earlyAccessTitle}
        </h2>
        <p className="mt-4 leading-relaxed text-ink-soft">{copy.earlyAccessText}</p>
        {formHref && (
          <Link
            href={formHref}
            className="mt-8 inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-xmas-700 px-8 py-4 text-base font-bold text-white transition-colors hover:bg-xmas-800"
          >
            {copy.earlyAccessCta}
          </Link>
        )}
      </div>
    </section>
  );
}

export function ChristmasCampaign({
  locale,
  copy,
  page,
  proof,
  open,
  offers,
  bundles,
  cardCopy,
  earlyKey,
  deadline,
  now,
  deadlineLabel,
  formHref,
}: ChristmasCampaignProps) {
  const hasOffers = offers.length > 0 || bundles.length > 0;
  const maxPercent = Math.max(
    0,
    ...offers.map((offer) => offer.savedPercent),
    ...bundles.map((bundle) => bundle.savedPercent),
  );
  const countdown =
    open && Number.isFinite(deadline) ? (
      <Countdown copy={copy} deadline={deadline} now={now} deadlineLabel={deadlineLabel} />
    ) : null;

  return (
    <div>
      <Hero
        copy={copy}
        page={page}
        countdown={countdown}
        showCta={open && hasOffers}
        maxPercent={open ? maxPercent : 0}
      />

      {!open ? (
        <EarlyAccess copy={copy} formHref={formHref} />
      ) : (
        <>
          <Perks items={page.perks} />

          <div id="offers" className="scroll-mt-24">
            {bundles.length > 0 && (
              <section aria-labelledby="xmas-gifts" className="bg-cream">
                <div className="mx-auto max-w-6xl px-4 pb-24 pt-8">
                  <SectionHeading id="xmas-gifts" title={copy.bundlesTitle} text={copy.bundlesText} />
                  <div className="mt-16 grid gap-x-8 gap-y-20 lg:grid-cols-2">
                    {bundles.map((bundle) => (
                      <ChristmasGiftCard
                        key={bundle.id}
                        bundle={bundle}
                        locale={locale}
                        copy={cardCopy}
                        earlyKey={earlyKey}
                        wide={bundles.length === 1}
                      />
                    ))}
                  </div>
                </div>
              </section>
            )}

            {offers.length > 0 && (
              <section
                aria-labelledby="xmas-offers"
                className="relative isolate overflow-hidden bg-pine-900"
              >
                <Snowfall className="opacity-50" />
                <div className="relative mx-auto max-w-6xl px-4 pb-24 pt-20">
                  <SectionHeading
                    id="xmas-offers"
                    title={copy.offersTitle}
                    text={copy.offersText}
                    dark
                  />
                  <div className="mt-20 grid gap-x-6 gap-y-20 sm:grid-cols-2 lg:grid-cols-3">
                    {offers.map((offer, i) => (
                      <ChristmasOfferCard
                        key={offer.key}
                        offer={offer}
                        locale={locale}
                        copy={cardCopy}
                        earlyKey={earlyKey}
                        tone={i % 2 === 0 ? "red" : "gold"}
                      />
                    ))}
                  </div>
                </div>
              </section>
            )}

            {!hasOffers && (
              <p className="bg-cream px-4 py-16 text-center text-ink-soft">{copy.emptyText}</p>
            )}
          </div>

          <Letter page={page} />
          <Results page={page} items={proof} />
          <GuaranteeAndQuestions copy={copy} page={page} />
          {hasOffers && <FinalCall copy={copy} page={page} countdown={countdown} />}
        </>
      )}
    </div>
  );
}
