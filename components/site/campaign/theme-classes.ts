import type { CampaignTheme } from "@/lib/site/campaign-theme";

/**
 * The classes that dress the campaign pieces in the season's colors: top bar,
 * menu button, popup and offer cards. Layout and sizes stay in the components.
 */
export type CampaignClasses = {
  bar: string;
  barAccent: string;
  barCta: string;
  navPill: string;
  navPing: string;
  navDot: string;
  navIcon: string;
  popupOverlay: string;
  popupHeader: string;
  popupEyebrow: string;
  popupSaving: string;
  popupCta: string;
  savingsBadge: string;
  bundleBorder: string;
  bundleBadge: string;
  bundlePlus: string;
  /** A strip across the top of a bundle card; empty for none. */
  bundleTop: string;
  link: string;
  buyButton: string;
};

export const CAMPAIGN_CLASSES: Record<CampaignTheme, CampaignClasses> = {
  black_friday: {
    bar: "border-white/10 bg-forest-900",
    barAccent: "text-gold-400",
    barCta: "bg-gold-400 text-forest-900 group-hover:bg-gold-500",
    navPill: "animate-bf-glow border-coral-500/70 bg-black hover:bg-forest-900",
    navPing: "bg-coral-400",
    navDot: "bg-coral-500",
    navIcon: "text-gold-400",
    popupOverlay: "bg-forest-900/60",
    popupHeader: "bg-forest-900",
    popupEyebrow: "text-gold-400",
    popupSaving: "bg-gold-400 text-forest-900",
    popupCta: "bg-gold-400 text-forest-900 hover:bg-gold-500",
    savingsBadge: "bg-coral-700",
    bundleBorder: "border-gold-400",
    bundleBadge: "bg-forest-900",
    bundlePlus: "bg-gold-400 text-forest-900",
    bundleTop: "",
    link: "text-forest-700",
    buyButton: "bg-gold-400 text-forest-900 hover:bg-gold-500",
  },
  christmas: {
    bar: "border-tinsel-400/30 bg-xmas-800 bg-[linear-gradient(90deg,var(--color-xmas-900),var(--color-xmas-700)_50%,var(--color-xmas-900))]",
    barAccent: "text-tinsel-300",
    barCta: "bg-tinsel-400 text-xmas-900 group-hover:bg-tinsel-300",
    navPill: "animate-xmas-glow border-tinsel-400/80 bg-xmas-700 hover:bg-xmas-800",
    navPing: "bg-tinsel-300",
    navDot: "bg-tinsel-400",
    navIcon: "text-tinsel-300",
    popupOverlay: "bg-xmas-950/70",
    popupHeader: "bg-xmas-800",
    popupEyebrow: "text-tinsel-300",
    popupSaving: "bg-xmas-700 text-white",
    popupCta: "bg-xmas-700 text-white hover:bg-xmas-800",
    savingsBadge: "bg-xmas-700",
    bundleBorder: "border-xmas-700",
    bundleBadge: "bg-xmas-700",
    bundlePlus: "bg-tinsel-400 text-xmas-900",
    bundleTop:
      "h-2 bg-[repeating-linear-gradient(-45deg,var(--color-xmas-700)_0_10px,#fff_10px_20px)]",
    link: "text-pine-700",
    buyButton: "bg-xmas-700 text-white hover:bg-xmas-800",
  },
};
