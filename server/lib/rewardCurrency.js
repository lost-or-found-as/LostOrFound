"use strict";
// T1.9DR: the reward's currency: an ISO 4217 code chosen by the owner's phone (NOK in Norway,
// SEK in Sweden, EUR in the euro countries, USD in the US …). Never converted.
const DEFAULT_REWARD_CURRENCY = "NOK";

function normalizeRewardCurrency(value) {
  const c = String(value || "").trim().toUpperCase();
  return /^[A-Z]{3}$/.test(c) ? c : null;
}

/** Once a reward is set in a currency, the currency stays (amounts in two currencies can't be compared). */
function keepRewardCurrency(existing, patch) {
  if (!("reward_currency" in patch)) return patch;
  const had = normalizeRewardCurrency(existing?.reward_currency);
  if (had && Number(existing?.reward_ore || 0) > 0) {
    const next = { ...patch };
    delete next.reward_currency;
    return next;
  }
  return patch;
}

module.exports = { DEFAULT_REWARD_CURRENCY, normalizeRewardCurrency, keepRewardCurrency };
