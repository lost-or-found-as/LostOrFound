// src/lib/petSearchTips.ts
// T1.9BR: «Slik leter du» on a lost animal: a short tip and a checklist by kind of animal.
// The ticks stay on this phone only.
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { TranslationKey } from "../i18n/locales/en";

export type PetKind = "DOG" | "CAT" | "OTHER";
export const DYREID_URL = "https://www.dyreid.no";
// T1.9FU: Sweden's register is Jordbruksverket's (one for dogs, one for cats).
export const SE_DOG_REGISTER_URL = "https://jordbruksverket.se/hundregistret";
export const SE_CAT_REGISTER_URL = "https://jordbruksverket.se/kattregistret";

export function petKind(subcategoryKey: string | null | undefined): PetKind {
  const k = String(subcategoryKey || "").toUpperCase();
  return k === "DOG" ? "DOG" : k === "CAT" ? "CAT" : "OTHER";
}

export type TipItem = { id: string; label: TranslationKey; link?: string; linkLabel?: TranslationKey };

/**
 * T1.9BR: DyreID is the Norwegian chip registry, so the link is for phones set to Norway (the
 * phone's region, not the app language). Elsewhere the tip points to the local registry in words.
 */
export function chipTip(regionCode: string | null | undefined, kind: PetKind = "DOG"): TipItem {
  const region = String(regionCode || "").toUpperCase();
  if (region === "NO") return { id: "chip", label: "petTips.item.chip", link: DYREID_URL };
  if (region === "SE")
    return { id: "chip", label: "petTips.item.chipSe", link: kind === "CAT" ? SE_CAT_REGISTER_URL : SE_DOG_REGISTER_URL, linkLabel: "petTips.openLinkSe" };
  return { id: "chip", label: "petTips.item.chipGeneric" };
}

/** The checklist for this phone's region. */
export function tipItems(kind: PetKind, regionCode: string | null | undefined): TipItem[] {
  return PET_TIPS[kind].items.map((i) => (i.id === "chip" ? chipTip(regionCode, kind) : i));
}

const CHIP: TipItem = { id: "chip", label: "petTips.item.chip", link: DYREID_URL };
const POSTER: TipItem = { id: "poster", label: "petTips.item.poster" };

export const PET_TIPS: Record<PetKind, { lead: TranslationKey; items: TipItem[] }> = {
  CAT: {
    lead: "petTips.lead.cat",
    items: [
      { id: "sheds", label: "petTips.item.catSheds" },
      { id: "scent", label: "petTips.item.catScent" },
      { id: "dusk", label: "petTips.item.catDusk" },
      CHIP,
      POSTER,
    ],
  },
  DOG: {
    lead: "petTips.lead.dog",
    items: [
      { id: "route", label: "petTips.item.dogRoute" },
      { id: "home", label: "petTips.item.dogHome" },
      { id: "calm", label: "petTips.item.dogCalm" },
      CHIP,
      POSTER,
    ],
  },
  OTHER: {
    lead: "petTips.lead.other",
    items: [
      { id: "near", label: "petTips.item.otherNear" },
      { id: "food", label: "petTips.item.otherFood" },
      { id: "vets", label: "petTips.item.otherVets" },
      POSTER,
    ],
  },
};

const key = (reportId: string) => `lof.petTips.${reportId}`;

export async function loadTicks(reportId: string): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(key(reportId));
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export async function saveTicks(reportId: string, ticks: string[]) {
  try {
    await AsyncStorage.setItem(key(reportId), JSON.stringify(ticks));
  } catch {
    // Ticks are only a help; nothing to do.
  }
}

export function toggleTick(ticks: string[], id: string): string[] {
  return ticks.includes(id) ? ticks.filter((x) => x !== id) : [...ticks, id];
}
