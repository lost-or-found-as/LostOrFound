// src/lib/whereElse.ts
// T1.9DK: «Hvor ellers bør du lete?» on a lost case (not animals; they have PetSearchTips).
// Places to ask that fit the item and the country. Norway gets real lost-property links; other
// countries get general advice until we have links for them. Links are checked by hand (Dec 2026).
export type WhereElseItem = { id: string; title: string; body: string; url?: string };

export const WHERE_ELSE_LINKS = {
  police: "https://www.politiet.no/tjenester/hittegods",
  ruter: "https://ruter.no/hjelp/hittegods",
  vy: "https://www.vy.no/kundeservice/hittegods",
  airport: "https://avinor.no/flyplass/praktisk-informasjon/tjenester-og-fasiliteter/hittegods",
  findApple: "https://www.icloud.com/find",
  findGoogle: "https://www.google.com/android/find",
} as const;

const CARD_ITEMS = new Set(["WALLET", "CARD_HOLDER", "BANK_CARD"]);
const ID_ITEMS = new Set(["PASSPORT", "ID_CARD", "DRIVER_LICENSE"]);
const FINDABLE = new Set(["MOBILE_PHONE", "TABLET", "LAPTOP", "SMARTWATCH", "EARBUDS", "SINGLE_EARBUD", "HEADPHONES"]);

/** Roughly Oslo and the old Akershus, where Ruter runs. */
export function inRuterArea(lat?: number | null, lng?: number | null): boolean {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= 59.5 && lat <= 60.4 && lng >= 10.2 && lng <= 11.4;
}

export function whereElseItems(input: { regionCode?: string | null; subcategoryKey?: string | null; lat?: number | null; lng?: number | null }): WhereElseItem[] {
  const key = String(input.subcategoryKey || "").toUpperCase();
  const norway = String(input.regionCode || "").toUpperCase() === "NO";
  const out: WhereElseItem[] = [];
  if (CARD_ITEMS.has(key)) out.push({ id: "blockCards", title: "whereElse.blockCards.title", body: "whereElse.blockCards.body" });
  if (ID_ITEMS.has(key)) out.push({ id: "idDocs", title: "whereElse.idDocs.title", body: "whereElse.idDocs.body" });
  if (FINDABLE.has(key)) {
    out.push({ id: "findApple", title: "whereElse.findApple.title", body: "whereElse.findApple.body", url: WHERE_ELSE_LINKS.findApple });
    out.push({ id: "findGoogle", title: "whereElse.findGoogle.title", body: "whereElse.findGoogle.body", url: WHERE_ELSE_LINKS.findGoogle });
  }
  out.push({ id: "askPlace", title: "whereElse.askPlace.title", body: "whereElse.askPlace.body" });
  if (norway) {
    out.push({ id: "police", title: "whereElse.police.title", body: "whereElse.police.body", url: WHERE_ELSE_LINKS.police });
    if (inRuterArea(input.lat, input.lng)) out.push({ id: "ruter", title: "whereElse.ruter.title", body: "whereElse.ruter.body", url: WHERE_ELSE_LINKS.ruter });
    out.push({ id: "vy", title: "whereElse.vy.title", body: "whereElse.vy.body", url: WHERE_ELSE_LINKS.vy });
    out.push({ id: "airport", title: "whereElse.airport.title", body: "whereElse.airport.body", url: WHERE_ELSE_LINKS.airport });
  } else {
    out.push({ id: "policeAbroad", title: "whereElse.policeAbroad.title", body: "whereElse.policeAbroad.body" });
    out.push({ id: "transport", title: "whereElse.transport.title", body: "whereElse.transport.body" });
  }
  return out;
}
