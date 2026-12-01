/**
 * Freemium entitlements. Every conversion feature is free; purchases only
 * unlock customisation (extra looks) and the Mega Super Fan thank-you tier.
 *
 * The store (StoreKit 2 / Play Billing) is the source of truth. localStorage
 * only caches what the store last said, so the unlocked looks still show when
 * the phone is offline at launch. Desktop and the PWA have no store billing,
 * so every look is unlocked there.
 */

export const PRODUCT_LOOKS = "looks_pack";
export const PRODUCT_CUTE = "cute_pack";
export const PRODUCT_FAN = "mega_super_fan";
export const PRODUCT_IDS = [PRODUCT_LOOKS, PRODUCT_CUTE, PRODUCT_FAN] as const;
export type ProductId = (typeof PRODUCT_IDS)[number];

export interface Entitlements {
  /** Film Pack (product id kept as looks_pack). */
  looksPack: boolean;
  cutePack: boolean;
  superFan: boolean;
}

export interface StoreProduct {
  id: ProductId;
  price: string | null;
}

const CACHE_KEY = "deac-currency-entitlements-v1";

type IapApi = typeof import("@choochmeque/tauri-plugin-iap-api");

/** Owned product ids → what they unlock. Mega Super Fan includes every pack. */
export function entitlementsFrom(owned: Iterable<string>): Entitlements {
  const set = new Set(owned);
  const superFan = set.has(PRODUCT_FAN);
  return {
    superFan,
    looksPack: superFan || set.has(PRODUCT_LOOKS),
    cutePack: superFan || set.has(PRODUCT_CUTE),
  };
}

export function loadCachedOwned(storage: Pick<Storage, "getItem"> = localStorage): string[] {
  try {
    const raw = storage.getItem(CACHE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((id): id is ProductId => (PRODUCT_IDS as readonly string[]).includes(id))
      : [];
  } catch {
    return [];
  }
}

function saveCachedOwned(owned: Iterable<string>) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify([...new Set(owned)]));
  } catch {
    /* unavailable storage is non-fatal */
  }
}

export type PurchaseOutcome = "purchased" | "pending" | "cancelled" | "failed";

export interface Store {
  /** False on desktop and the web: no billing, everything unlocked. */
  readonly billing: boolean;
  entitlements(): Entitlements;
  products(): StoreProduct[];
  /** Loads prices and re-checks ownership with the store. */
  refresh(): Promise<void>;
  buy(id: ProductId): Promise<PurchaseOutcome>;
  /** Re-syncs with the store (Apple requires a visible Restore button). */
  restore(): Promise<number>;
  onChange(listener: () => void): void;
}

export function createStore(billing: boolean, log: (msg: string) => void = () => {}): Store {
  let owned = new Set<string>(billing ? loadCachedOwned() : PRODUCT_IDS);
  let prices: Partial<Record<ProductId, string>> = {};
  const listeners: (() => void)[] = [];
  let api: Promise<IapApi> | null = null;
  const iap = () => (api ??= import("@choochmeque/tauri-plugin-iap-api"));

  const emit = () => listeners.forEach((fn) => fn());
  const setOwned = (next: Set<string>) => {
    const changed =
      next.size !== owned.size || [...next].some((id) => !owned.has(id));
    owned = next;
    saveCachedOwned(next);
    if (changed) emit();
  };
  const grant = (id: string) => {
    if (!owned.has(id)) setOwned(new Set([...owned, id]));
  };

  /** Android refunds purchases that aren't acknowledged within 3 days. */
  const acknowledge = async (p: { purchaseToken: string; isAcknowledged: boolean }) => {
    if (p.isAcknowledged || !p.purchaseToken) return;
    try {
      await (await iap()).acknowledgePurchase(p.purchaseToken);
    } catch (error) {
      log(`Acknowledge failed: ${String(error)}`);
    }
  };

  let listening = false;
  const listen = async () => {
    if (listening) return;
    listening = true;
    const { onPurchaseUpdated, PurchaseState } = await iap();
    await onPurchaseUpdated((p) => {
      if (p.purchaseState !== PurchaseState.PURCHASED) return;
      grant(p.productId);
      void acknowledge(p);
    });
  };

  /**
   * Asks the store what this account owns. When the store answered (prices
   * loaded) its list replaces the cache, so refunds are honoured; otherwise it
   * only adds, so a launch without network never locks a paid look.
   */
  const sync = async (replace: boolean): Promise<number> => {
    const { restorePurchases, PurchaseState } = await iap();
    const { purchases } = await restorePurchases("inapp");
    const valid = purchases.filter(
      (p) =>
        p.purchaseState === PurchaseState.PURCHASED &&
        (PRODUCT_IDS as readonly string[]).includes(p.productId),
    );
    valid.forEach((p) => void acknowledge(p));
    const ids = valid.map((p) => p.productId);
    setOwned(new Set(replace ? ids : [...owned, ...ids]));
    return valid.length;
  };

  return {
    billing,
    entitlements: () => entitlementsFrom(owned),
    products: () => PRODUCT_IDS.map((id) => ({ id, price: prices[id] ?? null })),
    async refresh() {
      if (!billing) return;
      let reachable = false;
      try {
        await listen();
        const { getProducts } = await iap();
        const { products } = await getProducts([...PRODUCT_IDS], "inapp");
        prices = Object.fromEntries(
          products.map((p) => [p.productId, p.formattedPrice ?? null]),
        );
        reachable = products.length > 0;
        emit();
      } catch (error) {
        log(`Store products unavailable: ${String(error)}`);
      }
      try {
        await sync(reachable);
      } catch (error) {
        // offline or store unavailable: keep the cached entitlements
        log(`Store sync failed: ${String(error)}`);
      }
    },
    async buy(id) {
      if (!billing) return "failed";
      try {
        await listen();
        const { purchase, PurchaseState } = await iap();
        const p = await purchase(id, "inapp");
        if (p.purchaseState === PurchaseState.PENDING) return "pending";
        if (p.purchaseState !== PurchaseState.PURCHASED) return "cancelled";
        grant(p.productId);
        await acknowledge(p);
        return "purchased";
      } catch (error) {
        const text = String(error);
        log(`Purchase ${id}: ${text}`);
        return /cancel/i.test(text) ? "cancelled" : "failed";
      }
    },
    async restore() {
      if (!billing) return 0;
      return sync(false); // never takes anything away; refunds are applied at launch
    },
    onChange(listener) {
      listeners.push(listener);
    },
  };
}

/**
 * Browser stand-in for the store (`?mockStore`): fixed prices, purchases
 * succeed instantly. For e2e tests and store screenshots only.
 */
export function createMockStore(): Store {
  let owned = new Set<string>(loadCachedOwned());
  const listeners: (() => void)[] = [];
  const prices: Record<ProductId, string> = {
    looks_pack: "$1.99",
    cute_pack: "$1.99",
    mega_super_fan: "$9.99",
  };
  return {
    billing: true,
    entitlements: () => entitlementsFrom(owned),
    products: () => PRODUCT_IDS.map((id) => ({ id, price: prices[id] })),
    async refresh() {},
    async buy(id) {
      owned = new Set([...owned, id]);
      saveCachedOwned(owned);
      listeners.forEach((fn) => fn());
      return "purchased";
    },
    async restore() {
      return owned.size;
    },
    onChange(listener) {
      listeners.push(listener);
    },
  };
}
