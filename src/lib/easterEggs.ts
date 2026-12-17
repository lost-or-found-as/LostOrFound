// T1.9BO: small hidden things for fun. No money value, nothing that changes how the app works.
export type Season = "halloween" | "christmas" | "valentine" | "april" | "national" | null;
export type EggKind = Exclude<Season, null> | "plain";

/**
 * 31 October gives a pumpkin, December a gift; T1.9DJ: 14 February a heart, 1 April a joke and
 * 17 May (Norwegian language only) a flag. Other days the plain pin.
 */
export function seasonFor(date = new Date(), language?: string): Season {
  const m = date.getMonth();
  const d = date.getDate();
  if (m === 9 && d === 31) return "halloween";
  if (m === 11) return "christmas";
  if (m === 1 && d === 14) return "valentine";
  if (m === 3 && d === 1) return "april";
  if (m === 4 && d === 17 && language === "no") return "national";
  return null;
}

/** Icon, colour and text key for each logo egg. */
export const EGG_LOOK: Record<EggKind, { icon: string; color: string; key: string }> = {
  plain: { icon: "location", color: "#DC2626", key: "home.egg.pin" },
  halloween: { icon: "moon", color: "#EA580C", key: "home.egg.halloween" },
  christmas: { icon: "gift", color: "#B91C1C", key: "home.egg.christmas" },
  valentine: { icon: "heart", color: "#DB2777", key: "home.egg.valentine" },
  april: { icon: "happy-outline", color: "#3150CD", key: "home.egg.april" },
  national: { icon: "flag", color: "#BA0C2F", key: "home.egg.national" },
};

export const LOGO_TAPS_FOR_PIN = 7;
export const LOGO_TAP_WINDOW_MS = 2500;

/** Counts quick taps on the Home logo; returns the new tap list and whether the pin drops. */
export function registerLogoTap(taps: number[], now = Date.now()): { taps: number[]; drop: boolean } {
  const recent = [...taps.filter((t) => now - t <= LOGO_TAP_WINDOW_MS), now];
  if (recent.length >= LOGO_TAPS_FOR_PIN) return { taps: [], drop: true };
  return { taps: recent, drop: false };
}

/** Lost-item search for keys gets a friendly nudge before the results. */
export function keysNudge(query: string): boolean {
  const q = String(query || "").trim().toLowerCase();
  return /^(nøkl|nokl|nøkkel|nokkel|keys?\b|key)/.test(q);
}

export type SearchNudge = { key: string; icon: string };
/** T1.9DJ: friendly «have you checked?» tips in the lost-item search (keys first, as before). */
export function searchNudge(query: string): SearchNudge | null {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return null;
  if (keysNudge(q)) return { key: "register.egg.keys", icon: "key-outline" };
  if (/^(brill|glasses\b|specs\b|spectacles)/.test(q)) return { key: "register.egg.glasses", icon: "glasses-outline" };
  if (/^(telefon|mobil|smarttelefon|iphone|phone\b|cell ?phone|mobile)/.test(q)) return { key: "register.egg.phone", icon: "call-outline" };
  if (/^(fjernkontroll|tv-?kontroll|remote\b|remote control)/.test(q)) return { key: "register.egg.remote", icon: "tv-outline" };
  if (/^(lommebok|lommeboka|kortholder|wallet|card holder)/.test(q)) return { key: "register.egg.wallet", icon: "card-outline" };
  return null;
}

export type HiddenBadge =
  | "NIGHT_WATCH"
  | "DOG_WHISPERER"
  | "UMBRELLA_HUNTER"
  | "MITTEN_HUNTER"
  | "TIME_TRAVELER"
  | "QUICK_RETURN"
  | "SANTA";
export const HIDDEN_BADGES: HiddenBadge[] = [
  "NIGHT_WATCH",
  "DOG_WHISPERER",
  "UMBRELLA_HUNTER",
  "MITTEN_HUNTER",
  "TIME_TRAVELER",
  "QUICK_RETURN",
  "SANTA",
];
export const BADGE_ICONS: Record<HiddenBadge, string> = {
  NIGHT_WATCH: "moon-outline",
  DOG_WHISPERER: "paw-outline",
  UMBRELLA_HUNTER: "umbrella-outline",
  MITTEN_HUNTER: "hand-left-outline",
  TIME_TRAVELER: "hourglass-outline",
  QUICK_RETURN: "flash-outline",
  SANTA: "gift-outline",
};

/** T1.9DJ: paw confetti once per solved lost-animal case (the key is per case). */
export const pawConfettiKey = (reportId: string) => `lof.egg.pawConfetti.${reportId}`;
// T1.9FE: confetti for any solved case, once per case on the phone.
export const solvedConfettiKey = (reportId: string) => `lof.egg.solvedConfetti.${reportId}`;
