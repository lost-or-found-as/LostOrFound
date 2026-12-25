// src/lib/whereElse.ts
// T1.9DK: «Hvor ellers bør du lete?» on a lost case (not animals; they have PetSearchTips).
// Places to ask that fit the item and the country. Norway gets real lost-property links; other
// countries get general advice until we have links for them. Links are checked by hand (Dec 2026).
// T1.9FU: Sweden too – the police loss report everywhere, SL and Arlanda around Stockholm,
// Västtrafik and Landvetter around Gothenburg.
export type WhereElseItem = { id: string; title: string; body: string; url?: string };

export const WHERE_ELSE_LINKS = {
  police: "https://www.politiet.no/tjenester/hittegods",
  ruter: "https://ruter.no/hjelp/hittegods",
  vy: "https://www.vy.no/kundeservice/hittegods",
  airport: "https://avinor.no/flyplass/praktisk-informasjon/tjenester-og-fasiliteter/hittegods",
  findApple: "https://www.icloud.com/find",
  findGoogle: "https://www.google.com/android/find",
  policeSe: "https://polisen.se/tjanster-tillstand/hittegods/forlustanmalan/",
  sl: "https://sl.se/en/help-and-contact/lost-property",
  arlanda: "https://www.swedavia.se/arlanda/service/hittegods/",
  vasttrafik: "https://www.nobina.se/vasttrafik/hittegods/lost-and-found",
  landvetter: "https://www.swedavia.com/landvetter/service/lost-property--airport-bus",
} as const;

const CARD_ITEMS = new Set(["WALLET", "CARD_HOLDER", "BANK_CARD"]);
const ID_ITEMS = new Set(["PASSPORT", "ID_CARD", "DRIVER_LICENSE"]);
const FINDABLE = new Set(["MOBILE_PHONE", "TABLET", "LAPTOP", "SMARTWATCH", "EARBUDS", "SINGLE_EARBUD", "HEADPHONES"]);

/** Roughly Oslo and the old Akershus, where Ruter runs. */
export function inRuterArea(lat?: number | null, lng?: number | null): boolean {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= 59.5 && lat <= 60.4 && lng >= 10.2 && lng <= 11.4;
}

/** Roughly Stockholm county, where SL runs and Arlanda is the airport. */
export function inStockholmArea(lat?: number | null, lng?: number | null): boolean {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= 58.7 && lat <= 60.3 && lng >= 17.2 && lng <= 19.4;
}

/** Roughly Gothenburg with Mölndal and Partille, where Västtrafik runs and Landvetter is the airport. */
export function inGothenburgArea(lat?: number | null, lng?: number | null): boolean {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= 57.5 && lat <= 58.0 && lng >= 11.7 && lng <= 12.4;
}

export function whereElseItems(input: { regionCode?: string | null; subcategoryKey?: string | null; lat?: number | null; lng?: number | null }): WhereElseItem[] {
  const key = String(input.subcategoryKey || "").toUpperCase();
  const region = String(input.regionCode || "").toUpperCase();
  const norway = region === "NO";
  const sweden = region === "SE";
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
  } else if (sweden) {
    out.push({ id: "policeSe", title: "whereElse.policeSe.title", body: "whereElse.policeSe.body", url: WHERE_ELSE_LINKS.policeSe });
    if (inStockholmArea(input.lat, input.lng)) {
      out.push({ id: "sl", title: "whereElse.sl.title", body: "whereElse.sl.body", url: WHERE_ELSE_LINKS.sl });
      out.push({ id: "arlanda", title: "whereElse.arlanda.title", body: "whereElse.arlanda.body", url: WHERE_ELSE_LINKS.arlanda });
    } else if (inGothenburgArea(input.lat, input.lng)) {
      out.push({ id: "vasttrafik", title: "whereElse.vasttrafik.title", body: "whereElse.vasttrafik.body", url: WHERE_ELSE_LINKS.vasttrafik });
      out.push({ id: "landvetter", title: "whereElse.landvetter.title", body: "whereElse.landvetter.body", url: WHERE_ELSE_LINKS.landvetter });
    } else {
      out.push({ id: "transport", title: "whereElse.transport.title", body: "whereElse.transport.body" });
    }
  } else {
    out.push({ id: "policeAbroad", title: "whereElse.policeAbroad.title", body: "whereElse.policeAbroad.body" });
    out.push({ id: "transport", title: "whereElse.transport.title", body: "whereElse.transport.body" });
  }
  return out;
}
