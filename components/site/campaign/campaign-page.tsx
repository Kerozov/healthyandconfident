import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowDown } from "lucide-react";
import { isLocale, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import type { CampaignDictionary } from "@/i18n/types";
import { getBlackFridayConfig } from "@/lib/black-friday/config";
import {
  getBlackFridayBundleOffers,
  getBlackFridayOffers,
} from "@/lib/black-friday/offers";
import { pageOpenGraph, publicSiteOrigin } from "@/lib/site";
import { blackFridayOffersOpen, blackFridayPhase } from "@/lib/site/black-friday-phase";
import { CAMPAIGN_PATH, campaignTheme, type CampaignTheme } from "@/lib/site/campaign-theme";
import { BlackFridayCountdown } from "@/components/site/black-friday/countdown";
import {
  BlackFridayBundleCard,
  BlackFridayOfferCard,
  type BlackFridayCardCopy,
} from "@/components/site/black-friday/offer-cards";
import { ChristmasCampaign } from "@/components/site/campaign/christmas-page";

/**
 * The offers page of the discount campaign, for every season: `/black-friday`
 * and `/christmas` render this with their theme. Offers, bundles, dates and
 * checkout come from the one campaign row; the theme picks copy and look.
 * Christmas has its own layout (christmas-page.tsx); Black Friday is below.
 */

export type CampaignPageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function campaignCopy(locale: Locale, theme: CampaignTheme): CampaignDictionary {
  const dict = getDictionary(locale);
  return theme === "christmas" ? dict.christmas : dict.blackFriday;
}

/** Both lines of the headline as plain text, for the tab title and notices. */
function fullTitle(copy: CampaignDictionary): string {
  return [copy.title, copy.titleAccent].filter(Boolean).join(" ");
}

function formatDeadline(value: string | null, locale: Locale): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "bg-BG", {
    timeZone: "Europe/Sofia",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export async function campaignMetadata(
  theme: CampaignTheme,
  params: Promise<{ locale: string }>,
): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const copy = campaignCopy(locale, theme);
  const title = fullTitle(copy);
  const path = `/${locale}${CAMPAIGN_PATH[theme]}`;
  return {
    title,
    description: copy.subtitle,
    alternates: {
      canonical: `${publicSiteOrigin()}${path}`,
    },
    openGraph: pageOpenGraph(locale, path, title, copy.subtitle),
  };
}

/** A database or Stripe hiccup shows „offers coming soon“, never an error page. */
async function loadOffers(locale: Locale) {
  try {
    return await Promise.all([getBlackFridayOffers(locale), getBlackFridayBundleOffers(locale)]);
  } catch (err) {
    console.error("[campaign] offers:", err instanceof Error ? err.message : err);
    return [[], []] as const;
  }
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <section className="mx-auto max-w-2xl px-4 py-24 text-center">
      <h1 className="font-display text-3xl font-semibold text-slate-800">{title}</h1>
      <p className="mt-4 text-ink-soft">{text}</p>
    </section>
  );
}

function BlackFridayHero({
  copy,
  countdown,
  showCta,
}: {
  copy: CampaignDictionary;
  /** Countdown and deadline, when the offers are open and have an end. */
  countdown: ReactNode;
  /** Button down to the offers, when there are any. */
  showCta: boolean;
}) {
  return (
    <section className="bg-forest-900 text-white">
      <div className="mx-auto max-w-6xl px-4 py-16 text-center sm:py-20">
        <p className="text-sm font-semibold uppercase tracking-widest text-gold-400">
          {copy.eyebrow}
        </p>
        <h1 className="mt-4 font-display text-4xl font-semibold leading-tight sm:text-6xl">
          {copy.title}
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-white/80">
          {copy.subtitle}
        </p>

        {countdown && <div className="mt-10">{countdown}</div>}

        {showCta && (
          <a
            href="#offers"
            className="mt-10 inline-flex min-h-12 items-center gap-2 rounded-full bg-gold-400 px-7 py-3 text-base font-bold text-forest-900 transition-colors hover:bg-gold-500"
          >
            {copy.offersTitle} <ArrowDown className="h-5 w-5" aria-hidden />
          </a>
        )}
      </div>
    </section>
  );
}

function SectionTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="font-display text-3xl font-semibold text-slate-800">
      {children}
    </h2>
  );
}

export async function CampaignPage({
  theme,
  params,
  searchParams,
}: CampaignPageProps & { theme: CampaignTheme }) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  if (!isLocale(locale)) notFound();
  const l = locale as Locale;
  const copy = campaignCopy(l, theme);
  const config = await getBlackFridayConfig();

  // Server time for this render — the countdown starts from it so the first
  // paint matches the HTML.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const phase = blackFridayPhase(config, now);
  // The early-access email links here with `?early=<key>`; with the right
  // key the offers open before the public start.
  const earlyKey = typeof query.early === "string" ? query.early.trim() : "";

  if (!config || phase === "off") {
    return <Notice title={fullTitle(copy)} text={copy.comingSoonText} />;
  }

  const active = campaignTheme(config);
  if (active !== theme) {
    // Another season is running: old links (emails, bookmarks) land on its offers.
    if (phase !== "ended") {
      const early = earlyKey ? `?early=${encodeURIComponent(earlyKey)}` : "";
      redirect(`/${l}${CAMPAIGN_PATH[active]}${early}`);
    }
    return <Notice title={fullTitle(copy)} text={copy.comingSoonText} />;
  }
  if (phase === "ended") return <Notice title={fullTitle(copy)} text={copy.endedText} />;

  const open = blackFridayOffersOpen(config, earlyKey, now);
  const [offers, bundles] = open ? await loadOffers(l) : [[], []];

  const deadlineLabel = formatDeadline(config.deadline, l);
  const deadline = config.deadline ? new Date(config.deadline).getTime() : NaN;
  const hasOffers = offers.length > 0 || bundles.length > 0;
  const formHref = config.early_access_form_slug
    ? `/${l}/forms/${config.early_access_form_slug}`
    : null;
  const cardCopy: BlackFridayCardCopy = {
    wasLabel: copy.wasLabel,
    savingsLabel: copy.savingsLabel,
    separatelyLabel: copy.separatelyLabel,
    includedLabel: copy.includedLabel,
    buyCta: copy.buyCta,
    bundleCta: copy.bundleCta,
    detailsLink: copy.detailsLink,
  };
  const checkoutEarlyKey = phase === "early" ? earlyKey : undefined;

  if (theme === "christmas") {
    const dict = getDictionary(l);
    return (
      <ChristmasCampaign
        locale={l}
        copy={copy}
        page={dict.christmasPage}
        proof={dict.proof.items}
        open={open}
        offers={offers}
        bundles={bundles}
        cardCopy={cardCopy}
        earlyKey={checkoutEarlyKey}
        deadline={deadline}
        now={now}
        deadlineLabel={deadlineLabel}
        formHref={formHref}
      />
    );
  }

  const countdown =
    open && Number.isFinite(deadline) ? (
      <>
        <BlackFridayCountdown
          deadline={deadline}
          now={now}
          label={copy.countdownLabel}
          units={copy.countdownUnits}
        />
        {deadlineLabel && (
          <p className="mt-4 text-sm text-white/70">
            {copy.deadlineLabel}: {deadlineLabel}
          </p>
        )}
      </>
    ) : null;

  return (
    <div>
      <BlackFridayHero copy={copy} countdown={countdown} showCta={open && hasOffers} />

      {!open ? (
        <section className="mx-auto max-w-2xl px-4 py-16">
          <div className="rounded-3xl border border-forest-100 bg-white p-8 text-center shadow-card sm:p-12">
            <p className="text-sm font-semibold uppercase tracking-widest text-forest-600">
              {copy.earlyAccessEyebrow}
            </p>
            <h2 className="mt-3 font-display text-3xl font-semibold text-slate-800">
              {copy.earlyAccessTitle}
            </h2>
            <p className="mt-4 leading-relaxed text-ink-soft">{copy.earlyAccessText}</p>
            {formHref && (
              <Link
                href={formHref}
                className="mt-8 inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-gold-400 px-8 py-4 text-base font-bold text-forest-900 transition-colors hover:bg-gold-500"
              >
                {copy.earlyAccessCta}
              </Link>
            )}
          </div>
        </section>
      ) : (
        <>
          <div id="offers" className="mx-auto max-w-6xl scroll-mt-24 space-y-14 px-4 py-14">
            {bundles.length > 0 && (
              <section aria-labelledby="bf-bundles">
                <div className="mb-6 max-w-2xl">
                  <SectionTitle id="bf-bundles">{copy.bundlesTitle}</SectionTitle>
                  <p className="mt-2 text-ink-soft">{copy.bundlesText}</p>
                </div>
                <div className="grid gap-6 lg:grid-cols-2">
                  {bundles.map((bundle) => (
                    <BlackFridayBundleCard
                      key={bundle.id}
                      bundle={bundle}
                      locale={l}
                      copy={cardCopy}
                      earlyKey={checkoutEarlyKey}
                      wide={bundles.length === 1}
                      theme={theme}
                    />
                  ))}
                </div>
              </section>
            )}

            {offers.length > 0 && (
              <section aria-labelledby="bf-offers">
                <div className="mb-6 max-w-2xl">
                  <SectionTitle id="bf-offers">{copy.offersTitle}</SectionTitle>
                  <p className="mt-2 text-ink-soft">{copy.offersText}</p>
                </div>
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {offers.map((offer) => (
                    <BlackFridayOfferCard
                      key={offer.key}
                      offer={offer}
                      locale={l}
                      copy={cardCopy}
                      earlyKey={checkoutEarlyKey}
                      theme={theme}
                    />
                  ))}
                </div>
              </section>
            )}

            {!hasOffers && <p className="py-10 text-center text-ink-soft">{copy.emptyText}</p>}
          </div>

          <section className="mx-auto max-w-3xl px-4 pb-14">
            <div className="rounded-3xl bg-forest-900 p-8 text-white sm:p-10">
              <h2 className="font-display text-2xl font-semibold">{copy.guaranteeTitle}</h2>
              <p className="mt-3 leading-relaxed text-white/80">{copy.guaranteeText}</p>
            </div>
          </section>

          <section className="mx-auto max-w-3xl px-4 pb-20">
            <h2 className="font-display text-2xl font-semibold text-slate-800">{copy.faqTitle}</h2>
            <div className="mt-6 space-y-4">
              {copy.faq.map((item) => (
                <div key={item.q} className="rounded-2xl border border-forest-100 bg-white p-5">
                  <p className="font-semibold text-slate-800">{item.q}</p>
                  <p className="mt-1.5 text-ink-soft">{item.a}</p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
