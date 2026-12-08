/**
 * The season the discount campaign is dressed for. One campaign runs at a
 * time (the `site_black_friday` row, migration 102 adds `theme`): the same
 * offers, bundles, checkout and buyers group, but the theme decides the
 * offers page, the copy and the colors of the top bar, the menu button and
 * the popup.
 */
export const CAMPAIGN_THEMES = ["black_friday", "christmas"] as const;
export type CampaignTheme = (typeof CAMPAIGN_THEMES)[number];

/** Offers page of each theme, without the locale. */
export const CAMPAIGN_PATH: Record<CampaignTheme, string> = {
  black_friday: "/black-friday",
  christmas: "/christmas",
};

/** Text of the menu button that leads to the offers. */
export const CAMPAIGN_NAV_LABEL: Record<CampaignTheme, { bg: string; en: string }> = {
  black_friday: { bg: "Черен петък", en: "Black Friday" },
  christmas: { bg: "Коледа", en: "Christmas" },
};

/** Name of each theme in the admin. */
export const CAMPAIGN_THEME_LABEL: Record<CampaignTheme, string> = {
  black_friday: "Черен петък",
  christmas: "Коледа",
};

export function isCampaignTheme(value: unknown): value is CampaignTheme {
  return typeof value === "string" && (CAMPAIGN_THEMES as readonly string[]).includes(value);
}

/** Theme of a campaign row; rows from before migration 102 are Black Friday. */
export function campaignTheme(
  config: { theme?: string | null } | null | undefined,
): CampaignTheme {
  const theme = config?.theme;
  return isCampaignTheme(theme) ? theme : "black_friday";
}

/**
 * Where the banner, the menu button and the popup send visitors (without the
 * locale): the admin link, unless it is just one of the offers pages — then
 * the page of the current theme, so switching the theme moves every link.
 */
export function campaignPath(config: {
  theme?: string | null;
  banner_href?: string | null;
}): string {
  const own = CAMPAIGN_PATH[campaignTheme(config)];
  const href = config.banner_href?.trim() ?? "";
  if (!href || (Object.values(CAMPAIGN_PATH) as string[]).includes(href)) return own;
  return href;
}
