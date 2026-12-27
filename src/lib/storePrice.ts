// src/lib/storePrice.ts
// T1.9GE: the price the store charges in the user's own country. The App Store and Google Play
// set a price per country from our base price in NOK (in SEK in Sweden, and so on), so the app
// asks the store through RevenueCat and shows that price. If the store does not answer (no
// network, product not set up yet, web), the screens show the catalog price in NOK as before.
import { Platform } from "react-native";
import { supabase } from "./supabase";
import { fetchReportProductCatalog } from "./reportCommerce";
import { ensureStoreReady } from "./storePurchases";

export type StorePrice = { priceString: string; currencyCode: string | null };

type CatalogRow = { code?: string; apple_product_id?: string | null; google_product_id?: string | null };

/** The store product id for this platform, from a catalog row. */
export function storeIdForPlatform(row: CatalogRow | null | undefined, os: string = Platform.OS): string | null {
  if (!row) return null;
  const id = os === "ios" ? row.apple_product_id : os === "android" ? row.google_product_id : null;
  return id ? String(id) : null;
}

let catalogIds: Promise<Map<string, string>> | null = null;
const prices = new Map<string, StorePrice>();

function storeIdsByCode(): Promise<Map<string, string>> {
  if (!catalogIds) {
    catalogIds = fetchReportProductCatalog()
      .then(({ products }) => {
        const map = new Map<string, string>();
        for (const row of (products || []) as CatalogRow[]) {
          const id = storeIdForPlatform(row);
          if (row?.code && id) map.set(String(row.code), id);
        }
        return map;
      })
      .catch((e) => {
        catalogIds = null; // try again next time
        throw e;
      });
  }
  return catalogIds;
}

/** The store price for a catalog product code, or null when the store gives none. Never throws. */
export async function fetchStorePrice(productCode: string): Promise<StorePrice | null> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return null;
  try {
    const storeId = (await storeIdsByCode()).get(productCode);
    if (!storeId) return null;
    const cached = prices.get(storeId);
    if (cached) return cached;
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user?.id;
    if (!userId) return null;
    const Purchases = await ensureStoreReady(userId);
    const category = Purchases.PRODUCT_CATEGORY?.NON_SUBSCRIPTION ?? "NON_SUBSCRIPTION";
    const products = await Purchases.getProducts([storeId], category);
    const product = (products || []).find((p: any) => p?.identifier === storeId);
    if (!product?.priceString) return null;
    const price: StorePrice = {
      priceString: String(product.priceString),
      currencyCode: product.currencyCode ? String(product.currencyCode) : null,
    };
    prices.set(storeId, price);
    return price;
  } catch {
    return null;
  }
}
