// src/lib/rewardCurrency.ts
// T1.9DR: the finder's reward in the owner's own currency, so the app works in every country from
// day one. The phone's region decides the currency (NOK in Norway, SEK in Sweden, EUR in the euro
// countries, USD in the US …). The amount is stored × 100 in that currency and never converted:
// the reward is only between the two people.

/** Older rewards (before T1.9DR) were in Norwegian kroner. */
export const LEGACY_REWARD_CURRENCY = "NOK";
export const FALLBACK_REWARD_CURRENCY = "EUR";

/** Quick choices that feel natural in each currency (0 = no reward). */
const PRESETS: Record<string, number[]> = {
  NOK: [0, 200, 500],
  SEK: [0, 200, 500],
  DKK: [0, 150, 400],
  ISK: [0, 3000, 7500],
  PLN: [0, 100, 200],
  CZK: [0, 500, 1000],
  HUF: [0, 8000, 20000],
  CHF: [0, 20, 50],
  EUR: [0, 20, 50],
  GBP: [0, 20, 50],
  USD: [0, 20, 50],
  CAD: [0, 25, 75],
  AUD: [0, 30, 75],
  NZD: [0, 30, 75],
  JPY: [0, 3000, 7500],
  INR: [0, 1000, 2500],
};
const DEFAULT_PRESETS = [0, 20, 50];

export function normalizeCurrency(value: unknown): string | null {
  const c = String(value ?? "").trim().toUpperCase();
  return /^[A-Z]{3}$/.test(c) ? c : null;
}

/** The currency of the phone's region. */
export function deviceRewardCurrency(): string {
  try {
    // Loaded here so plain Node tests can load this file without the native module.
    const Localization = require("expo-localization");
    return normalizeCurrency(Localization.getLocales()[0]?.currencyCode) || FALLBACK_REWARD_CURRENCY;
  } catch {
    return FALLBACK_REWARD_CURRENCY;
  }
}

export function rewardPresets(currency: string): number[] {
  return PRESETS[normalizeCurrency(currency) || ""] || DEFAULT_PRESETS;
}

/** The currency of a stored case's reward. */
export function rewardCurrencyOf(report: { reward_currency?: string | null } | null | undefined): string {
  return normalizeCurrency(report?.reward_currency) || LEGACY_REWARD_CURRENCY;
}
