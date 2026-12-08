import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "@/app/globals.css";
import { geistSans, fraunces } from "@/app/fonts";
import { locales, isLocale, localeHtmlLang, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import { getPublicSiteContent } from "@/lib/site/content";
import { getSiteContactConfig } from "@/lib/site/contact-config";
import {
  getMetaPixelConfig,
  getMetaPixelPublicConfig,
  metaDomainVerification,
} from "@/lib/meta/config";
import { siteConfig, publicSiteOrigin } from "@/lib/site";
import { MetaPixel } from "@/components/site/meta-pixel";
import {
  GoogleTagManagerHead,
  GoogleTagManagerNoScript,
} from "@/components/site/google-tag-manager";
import { SiteHeader } from "@/components/site/site-header";
import { Footer } from "@/components/site/footer";
import { MessengerWidget } from "@/components/site/messenger-widget";
import { Popup } from "@/components/site/popup";
import { CheckoutNotice } from "@/components/site/checkout-notice";
import { SiteAnalytics } from "@/components/site/site-analytics";
import { MenuPopupProvider } from "@/components/site/menu-popup";
import { HashScroll } from "@/components/site/hash-scroll";
import { CtaPreviewHighlighter } from "@/components/site/cta-preview";
import { OfferPopupProvider } from "@/components/site/offer-popup";
import { getPopupThankYouConfig } from "@/lib/site/popup-config";
import { getSiteQuestionnaireCta } from "@/lib/site/questionnaire-cta-data";
import { navItemsWithQuestionnaire, questionnaireCtaForLocale } from "@/lib/site/questionnaire-cta";
import { getBlackFridayConfig } from "@/lib/black-friday/config";
import { blackFridayHref, blackFridayPhase } from "@/lib/site/black-friday-phase";
import { campaignTheme } from "@/lib/site/campaign-theme";
import { BlackFridayPopup } from "@/components/site/black-friday-popup";
import { SantaDrop } from "@/components/site/campaign/santa-drop";

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const dict = getDictionary(locale);

  const origin = publicSiteOrigin();
  // Meta refuses to run ads to a domain it cannot verify.
  const domainVerification = metaDomainVerification(await getMetaPixelConfig());

  return {
    metadataBase: new URL(origin),
    title: {
      default: dict.meta.title,
      template: `%s · ${siteConfig.brand}`,
    },
    description: dict.meta.description,
    keywords: dict.meta.keywords,
    authors: [{ name: siteConfig.brand }],
    alternates: {
      canonical: `${origin}/${locale}`,
      languages: {
        bg: "/bg",
        en: "/en",
        "x-default": "/bg",
      },
    },
    openGraph: {
      type: "website",
      locale: locale === "bg" ? "bg_BG" : "en_GB",
      url: `${origin}/${locale}`,
      siteName: siteConfig.brand,
      title: dict.meta.title,
      description: dict.meta.description,
      images: [{ url: siteConfig.ogImage, width: 1200, height: 630, alt: dict.meta.ogAlt }],
    },
    // Card type only: X falls back to each page's og:* tags. A full block here
    // would be inherited by every page that sets no `twitter` of its own.
    twitter: { card: "summary_large_image" },
    robots: { index: true, follow: true },
    ...(domainVerification
      ? { verification: { other: { "facebook-domain-verification": domainVerification } } }
      : {}),
  };
}

export default async function SiteLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const l = locale as Locale;
  const [dict, site, contactConfig, metaPixel, popupConfig, questionnaire, blackFriday] =
    await Promise.all([
      getDictionary(l),
      getPublicSiteContent(),
      getSiteContactConfig(),
      getMetaPixelPublicConfig(),
      getPopupThankYouConfig(l),
      getSiteQuestionnaireCta(),
      getBlackFridayConfig(),
    ]);
  const blackFridayOn =
    blackFriday !== null &&
    blackFridayPhase(blackFriday) !== "off" &&
    blackFridayPhase(blackFriday) !== "ended";
  const campaign = blackFriday ? campaignTheme(blackFriday) : "black_friday";
  const campaignCopy = campaign === "christmas" ? dict.christmas : dict.blackFriday;
  // Only what the bar shows: the row also holds the secret early-access key.
  const blackFridayBar = blackFridayOn
    ? {
        data: {
          text:
            (l === "bg" ? blackFriday.banner_text_bg : blackFriday.banner_text_en)?.trim() ||
            campaignCopy.bar.defaultText,
          href: blackFridayHref(blackFriday, l),
          startsAt: blackFriday.early_access_deadline ?? null,
          endsAt: blackFriday.deadline ?? null,
          theme: campaign,
        },
        copy: campaignCopy.bar,
      }
    : null;
  const navItems = navItemsWithQuestionnaire(
    dict.nav.items,
    questionnaireCtaForLocale(questionnaire, l),
  );

  return (
    <html
      lang={localeHtmlLang[l]}
      className={`${geistSans.variable} ${fraunces.variable}`}
    >
      <head>
        <GoogleTagManagerHead />
      </head>
      <body className="min-h-screen pb-[env(safe-area-inset-bottom)]">
        <GoogleTagManagerNoScript />
        <OfferPopupProvider
          placements={site.ctaPlacements}
          offersById={site.offersById}
          locale={l}
        >
          <MenuPopupProvider
            locale={l}
            copy={{
              title: dict.leadMagnet.title,
              subtitle: dict.leadMagnet.subtitle,
              button: dict.leadMagnet.button,
              consent: dict.leadMagnet.consent,
              success: popupConfig?.success_message?.trim() || dict.leadMagnet.success,
            }}
            segmentTag={popupConfig?.segment_tag}
            successButton={popupConfig?.success_button}
          >
            <HashScroll />
            <SiteHeader
              locale={l}
              items={navItems}
              cta={dict.nav.cta}
              blackFriday={blackFridayBar}
            />
            <main>{children}</main>
            <Footer locale={l} dict={dict} contactConfig={contactConfig} />
            {contactConfig.messenger_enabled && contactConfig.messenger_url.trim() && (
              <MessengerWidget
                url={contactConfig.messenger_url}
                label={dict.contact.messengerText}
              />
            )}
            {/* First: when Santa is on, the sleigh claims the visit's one auto popup before the others. */}
            {blackFridayOn && <SantaDrop locale={l} copy={dict.santa} />}
            {/* Before <Popup>: during the campaign the offer takes the visit's one auto popup. */}
            {blackFridayOn && (
              <BlackFridayPopup
                locale={l}
                href={blackFridayHref(blackFriday, l)}
                theme={campaign}
                copy={{ ...campaignCopy.popup, units: campaignCopy.countdownUnits }}
              />
            )}
            <Popup locale={l} />
            <Suspense fallback={null}>
              <CheckoutNotice locale={l} successButton={popupConfig?.checkout_button} />
            </Suspense>
            <Suspense fallback={null}>
              <SiteAnalytics />
            </Suspense>
            <MetaPixel config={metaPixel} />
            {/* Inert unless the admin opened this page to point at a button. */}
            <CtaPreviewHighlighter />
          </MenuPopupProvider>
        </OfferPopupProvider>
      </body>
    </html>
  );
}
