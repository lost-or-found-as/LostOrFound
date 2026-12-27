// src/lib/useStorePrice.ts
// T1.9GE: the store's price for a product code (null while loading, when free or when the store
// gives none; the screen then shows the catalog price).
import { useEffect, useState } from "react";
import { fetchStorePrice, type StorePrice } from "./storePrice";

export function useStorePrice(productCode: string | null | undefined): StorePrice | null {
  const [price, setPrice] = useState<StorePrice | null>(null);
  useEffect(() => {
    setPrice(null);
    if (!productCode) return;
    let live = true;
    void fetchStorePrice(productCode).then((p) => {
      if (live) setPrice(p);
    });
    return () => {
      live = false;
    };
  }, [productCode]);
  return price;
}
