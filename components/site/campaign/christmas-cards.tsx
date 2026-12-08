import Link from "next/link";
import type { Locale } from "@/i18n/config";
import { cn } from "@/lib/utils";
import { formatCents } from "@/lib/site/price-format";
import type {
  BlackFridayBundleOffer,
  BlackFridayOffer,
} from "@/lib/black-friday/offers";
import { BlackFridayBuyButton } from "@/components/site/black-friday/buy-button";
import type { BlackFridayCardCopy } from "@/components/site/black-friday/offer-cards";
import {
  Bow,
  GiftTag,
  Ornament,
  type OrnamentTone,
} from "@/components/site/campaign/christmas-ornaments";

/**
 * Offer cards of the Christmas page. A bundle is a wrapped present: red paper,
 * a gold ribbon and bow, a tag with the discount and a cream label with the
 * price. A single item is a white card with a glass ball hanging off its corner.
 */

function eur(cents: number, locale: Locale): string {
  return formatCents(cents, "eur", locale);
}

function Thumb({ src, alt, className }: { src: string | null; alt: string; className: string }) {
  if (!src) {
    return (
      <div
        className={`${className} bg-gradient-to-br from-cream-2 to-forest-100`}
        aria-hidden
      />
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" className={`${className} object-cover`} />;
}

export function ChristmasGiftCard({
  bundle,
  locale,
  copy,
  earlyKey,
  wide,
}: {
  bundle: BlackFridayBundleOffer;
  locale: Locale;
  copy: BlackFridayCardCopy;
  earlyKey?: string;
  /** The only bundle: takes the whole row. */
  wide: boolean;
}) {
  const saved = bundle.regularCents - bundle.finalCents;
  return (
    <article
      className={cn(
        "xmas-reveal xmas-wrap relative flex flex-col rounded-[28px] bg-xmas-800 text-white shadow-[0_40px_70px_-35px_rgb(75_14_10/0.85)]",
        wide && "lg:col-span-2",
      )}
    >
      {/* Ribbon down the paper, tied in a bow at the top. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-8 flex w-6 justify-center sm:right-14"
      >
        <span className="h-full w-full bg-[linear-gradient(90deg,#8a6a24,#f3dfa2_40%,#d4ad4f_60%,#8a6a24)]" />
        <Bow
          id={bundle.id}
          className="absolute -top-10 left-1/2 h-[4.5rem] w-32 -translate-x-1/2 drop-shadow-[0_8px_8px_rgb(42_8_6/0.35)]"
        />
      </div>

      {bundle.savedPercent > 0 && (
        <GiftTag className="absolute -left-3 -top-6 z-20 -rotate-[8deg]">
          <span className="font-display text-3xl font-semibold leading-none text-xmas-700">
            −{bundle.savedPercent}%
          </span>
        </GiftTag>
      )}

      <div className="relative flex flex-1 flex-col pb-6 pl-6 pr-20 pt-12 sm:pl-8 sm:pr-28 sm:pt-14">
        {bundle.badge && (
          <span className="mb-3 self-start rounded-full bg-tinsel-400 px-3 py-1 text-xs font-bold text-xmas-900">
            {bundle.badge}
          </span>
        )}
        <h3 className="font-display text-3xl font-semibold leading-tight sm:text-[2rem]">
          {bundle.title}
        </h3>
        {bundle.description && (
          <p className="mt-3 whitespace-pre-line leading-relaxed text-white/80">
            {bundle.description}
          </p>
        )}
        <p className="mt-6 text-xs font-bold uppercase tracking-[0.18em] text-tinsel-300">
          {copy.includedLabel}
        </p>
        <ul className={cn("mt-3 grid gap-2", wide && "md:grid-cols-2")}>
          {bundle.items.map((item) => (
            <li
              key={item.key}
              className="flex items-center gap-3 rounded-2xl bg-black/20 p-2 pr-4 ring-1 ring-white/10"
            >
              <Thumb src={item.imageUrl} alt="" className="h-12 w-12 shrink-0 rounded-xl" />
              <p className="line-clamp-2 min-w-0 flex-1 text-sm font-semibold">
                {item.href ? (
                  <Link href={item.href} className="hover:underline">
                    {item.title}
                  </Link>
                ) : (
                  item.title
                )}
              </p>
              <span className="shrink-0 text-sm text-white/60">
                <span className="sr-only">{copy.wasLabel} </span>
                {eur(item.regularCents, locale)}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* The label on the present: sits over the ribbon. */}
      <div className="relative z-10 mx-3 mb-3 flex flex-wrap items-end justify-between gap-4 rounded-[22px] bg-cream p-5 text-slate-800 sm:mx-4 sm:mb-4 sm:p-6">
        <div>
          <p className="text-sm text-ink-soft">
            {copy.separatelyLabel}: <del>{eur(bundle.regularCents, locale)}</del>
          </p>
          <p className="mt-1 font-display text-4xl font-semibold leading-none text-xmas-800">
            {eur(bundle.finalCents, locale)}
          </p>
          {saved > 0 && (
            <p className="mt-2 text-sm font-semibold text-pine-700">
              {copy.savingsLabel} {eur(saved, locale)}
            </p>
          )}
        </div>
        <div className="w-full sm:w-auto sm:min-w-60">
          <BlackFridayBuyButton
            bundleId={bundle.id}
            earlyKey={earlyKey}
            locale={locale}
            label={copy.bundleCta}
            theme="christmas"
          />
        </div>
      </div>
    </article>
  );
}

export function ChristmasOfferCard({
  offer,
  locale,
  copy,
  earlyKey,
  tone,
}: {
  offer: BlackFridayOffer;
  locale: Locale;
  copy: BlackFridayCardCopy;
  earlyKey?: string;
  /** Colour of the ball with the discount; neighbours alternate. */
  tone: OrnamentTone;
}) {
  const saved = offer.regularCents - offer.finalCents;
  return (
    <article className="xmas-reveal relative flex flex-col rounded-[28px] bg-white text-slate-800 shadow-[0_30px_60px_-30px_rgb(0_0_0/0.6)]">
      <div className="overflow-hidden rounded-t-[28px]">
        <Thumb src={offer.imageUrl} alt={offer.title} className="aspect-[4/3] w-full" />
      </div>
      {offer.savedPercent > 0 && (
        <div className="absolute -top-10 right-5">
          <Ornament
            tone={tone}
            stringClassName="h-5"
            className="h-[5.5rem] w-[5.5rem]"
            delay={tone === "gold" ? "-3s" : undefined}
          >
            <span className="relative font-display text-2xl font-semibold leading-none">
              −{offer.savedPercent}%
            </span>
          </Ornament>
        </div>
      )}
      <div className="flex flex-1 flex-col p-6">
        <h3 className="font-display text-xl font-semibold leading-snug text-slate-800">
          {offer.title}
        </h3>
        {offer.description && (
          <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-ink-soft">
            {offer.description}
          </p>
        )}
        <div className="mt-auto space-y-4 pt-6">
          <div>
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <strong className="font-display text-4xl font-semibold text-xmas-800">
                {eur(offer.finalCents, locale)}
              </strong>
              <span className="text-ink-soft">
                <span className="sr-only">{copy.wasLabel} </span>
                <del>{eur(offer.regularCents, locale)}</del>
              </span>
            </p>
            {saved > 0 && (
              <p className="mt-1 text-sm font-semibold text-pine-700">
                {copy.savingsLabel} {eur(saved, locale)}
              </p>
            )}
          </div>
          <BlackFridayBuyButton
            itemKey={offer.key}
            earlyKey={earlyKey}
            locale={locale}
            label={copy.buyCta}
            theme="christmas"
          />
          {offer.href && (
            <Link
              href={offer.href}
              className="block text-center text-sm font-medium text-pine-700 underline-offset-4 hover:underline"
            >
              {copy.detailsLink}
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
