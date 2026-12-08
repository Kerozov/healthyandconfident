import "server-only";

import type { Locale } from "@/i18n/config";
import { getBlackFridayConfig } from "@/lib/black-friday/config";
import { getBlackFridayCatalog, priceCatalogItem } from "@/lib/black-friday/catalog";
import { getBlackFridayOffers } from "@/lib/black-friday/offers";
import { blackFridayPhase } from "@/lib/site/black-friday-phase";
import { campaignTheme } from "@/lib/site/campaign-theme";
import type { SantaOfferPublic } from "@/lib/black-friday/santa-types";

export type SantaOffer = SantaOfferPublic & {
  delaySeconds: number;
  deadline: string | null;
  stripeProductId: string;
  priceId: string;
};

/** The Santa gift as it can be sold right now, or null. Price and item are re-derived here, never trusted from the browser. */
export async function getSantaOffer(locale: Locale): Promise<SantaOffer | null> {
  const config = await getBlackFridayConfig();
  if (!config?.enabled || campaignTheme(config) !== "christmas") return null;
  if (blackFridayPhase(config) !== "live") return null;
  const key = config.santa_item_key?.trim();
  const price = Number(config.santa_price);
  if (!config.santa_enabled || !key || !Number.isFinite(price) || price <= 0) return null;
  const santaCents = Math.round(price * 100);

  let item: {
    title: string;
    imageUrl: string | null;
    regularCents: number;
    priceId: string;
    stripeProductId: string;
  } | null = (await getBlackFridayOffers(locale)).find((offer) => offer.key === key) ?? null;
  if (!item) {
    const catalogItem = (await getBlackFridayCatalog(locale)).get(key);
    if (catalogItem?.available) item = await priceCatalogItem(catalogItem);
  }
  if (!item || !item.priceId || !item.stripeProductId) return null;
  if (!Number.isInteger(item.regularCents) || item.regularCents <= 0 || santaCents >= item.regularCents) {
    return null;
  }

  return {
    itemKey: key,
    title: item.title,
    image: item.imageUrl,
    regularCents: item.regularCents,
    santaCents,
    savedPercent: Math.round((1 - santaCents / item.regularCents) * 100),
    minutes: config.santa_minutes ?? 5,
    delaySeconds: config.santa_delay_seconds ?? 10,
    deadline: config.deadline,
    stripeProductId: item.stripeProductId,
    priceId: item.priceId,
  };
}
