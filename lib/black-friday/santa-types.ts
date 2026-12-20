export type SantaOfferPublic = {
  itemKey: string;
  title: string;
  image: string | null;
  regularCents: number;
  santaCents: number;
  savedPercent: number;
  minutes: number;
};

export type SantaStatus =
  | { state: "off" }
  | { state: "expired" }
  | { state: "ready"; delaySeconds: number }
  | {
      state: "new" | "active";
      expiresAt: string;
      /** Left at the moment of the reply; the browser counts from its own clock. */
      remainingMs: number;
      offer: SantaOfferPublic;
      /** How long a page waits before the sleigh flies; sent with "active" too, since it flies on every page. */
      delaySeconds?: number;
    };
