import "server-only";

import type { Locale } from "@/i18n/config";
import { getBlackFridayConfig } from "@/lib/black-friday/config";
import { getBlackFridayCatalog, priceCatalogItem } from "@/lib/black-friday/catalog";
import { getBlackFridayOffers } from "@/lib/black-friday/offers";
import { blackFridayItemKey } from "@/lib/black-friday/pricing";
import { blackFridayPhase } from "@/lib/site/black-friday-phase";
import { campaignTheme } from "@/lib/site/campaign-theme";
import type { SantaOfferPublic } from "@/lib/black-friday/santa-types";

export type SantaOffer = SantaOfferPublic & {
  delaySeconds: number;
  deadline: string | null;
  stripeProductId: string;
  priceId: string;
};

/**
 * The full price the gift is compared against, when it is above the Stripe
 * price. „21 дни“ sells for 69 € and its own page shows „вместо €152“, so the
 * gift reads 152 € → 49 €. Only the gift uses this: the Christmas page
 * discounts still start from the Stripe price.
 */
const SANTA_LIST_CENTS: Record<string, number> = {
  [blackFridayItemKey("program", "product_po-stroyni-i-shtastlivi_pricing_0")]: 15_200,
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
  const listCents = Math.max(item.regularCents, SANTA_LIST_CENTS[key] ?? 0);

  return {
    itemKey: key,
    title: item.title,
    image: item.imageUrl,
    regularCents: listCents,
    santaCents,
    savedPercent: Math.round((1 - santaCents / listCents) * 100),
    minutes: config.santa_minutes ?? 5,
    delaySeconds: config.santa_delay_seconds ?? 10,
    deadline: config.deadline,
    stripeProductId: item.stripeProductId,
    priceId: item.priceId,
  };
}
