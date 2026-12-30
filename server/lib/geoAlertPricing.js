"use strict";
// T1.9T: an area alert is one push to everyone who follows the area, and it stays in
// "I nærheten" for 7 days. T1.9GX: the price depends on how many people get the push:
//   under 100: 149 kr · 100-499: 299 kr · 500 or more (at most 1 500): 499 kr.
// GEO_ALERT_PILOT_FREE=true on the server makes it free during the pilot (no new app needed).

const TIER_PRICES_ORE = Object.freeze({
  1: 14900,
  2: 29900,
  3: 49900,
});
// The limits match the ranges shown before the purchase (RECIPIENT_RANGES), so the range the
// customer sees always belongs to one price.
const TIER_MAX_RECIPIENTS = Object.freeze({ 1: 99, 2: 499 });
const MAX_TIER = 3;

function finite(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function isPilotFree(env = process.env) {
  return String(env.GEO_ALERT_PILOT_FREE || "").toLowerCase() === "true";
}

/** Radius from the request, or from the circle's area when only that is known. */
function radiusOf(input) {
  const r = finite(input?.radiusM, 0);
  if (r > 0) return r;
  const areaSqKm = Math.max(0, finite(input?.areaSqKm, 0));
  return Math.sqrt((areaSqKm * 1_000_000) / Math.PI);
}

/** The price tier for a number of push recipients. */
function tierForRecipients(count) {
  const n = Math.max(0, Math.round(finite(count)));
  if (n <= TIER_MAX_RECIPIENTS[1]) return 1;
  if (n <= TIER_MAX_RECIPIENTS[2]) return 2;
  return MAX_TIER;
}

/**
 * True when the alert now reaches so many more people that it costs more than the app showed.
 * The app sends the tier it showed; builds that do not send it are let through.
 */
function costsMoreThanShown(quote, shownTier) {
  const shown = Number(shownTier);
  return !quote.pilotFree && Number.isInteger(shown) && shown >= 1 && quote.tier > shown;
}

/**
 * Push recipients as shown before purchase. Exact small numbers could reveal who lives
 * nearby, so the app gets a band: none, fewer than 10, or a range.
 * T1.9BF: wide ranges (10–50, 50–100, 100–250, 250–500, over 500) instead of "about 40".
 * `value` (rounded to 10) stays for builds from before T1.9BF; newer builds show min/max.
 */
const RECIPIENT_RANGES = Object.freeze([
  [10, 50],
  [50, 100],
  [100, 250],
  [250, 500],
  [500, 1000],
  [1000, 1500],
]);

/**
 * T1.9DT: with `cap` (area alerts: 1 500), more people than the cap gives
 * { kind: "ABOUT", min: cap, max: null, capped: true }: «Ca. 1 500, de nærmeste først» in new
 * builds, «Over 1 500» in older ones.
 */
function recipientBand(count, cap = null) {
  const n = Math.max(0, Math.round(finite(count)));
  if (n === 0) return { kind: "NONE", value: 0 };
  if (n < 10) return { kind: "FEW", value: 10 };
  if (cap && n >= cap) return { kind: "ABOUT", value: cap, min: cap, max: null, capped: true };
  const range = RECIPIENT_RANGES.find(([, max]) => n < max);
  const [min, max] = range || [1500, null];
  return { kind: "ABOUT", value: Math.round(n / 10) * 10, min, max };
}

function calculateGeoAlertQuote(input, env = process.env) {
  const byPlaces = Array.isArray(input?.places) && input.places.length > 0;
  const radiusM = byPlaces ? null : radiusOf(input);
  const areaSqKm = Math.max(0, finite(input?.areaSqKm, 0));
  const pilotFree = isPilotFree(env);
  const pushRecipients = Math.max(0, Math.round(finite(input?.estimatedEligibleInstallations ?? input?.pushRecipients)));
  const tier = tierForRecipients(pushRecipients);
  return {
    productCode: `GEO_ALERT_TIER_${tier}`,
    tier,
    amountOre: pilotFree ? 0 : TIER_PRICES_ORE[tier],
    listPriceOre: TIER_PRICES_ORE[tier],
    pilotFree,
    currency: "NOK",
    validForMinutes: 15,
    recipients: recipientBand(pushRecipients, require("./areaAlertCaps").MAX_PUSH_RECIPIENTS),
    priceSnapshot: {
      version: 4, // 4: tier by recipients (2 and 3: by size)
      radius_m: byPlaces ? null : Math.round(radiusM),
      ...(byPlaces ? { area_sq_km: Math.round(areaSqKm * 100) / 100, places: input.places.length } : {}),
      tier,
      list_price_ore: TIER_PRICES_ORE[tier],
      pilot_free: pilotFree,
      push_recipients: pushRecipients,
    },
  };
}

module.exports = { calculateGeoAlertQuote, recipientBand, isPilotFree, tierForRecipients, costsMoreThanShown, TIER_PRICES_ORE, RECIPIENT_RANGES };
