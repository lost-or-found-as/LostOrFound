// scripts/test-t1-9gx.js
// T1.9GX: an area alert is priced by how many people get it: 149 / 299 / 499 kr.
//   node .\scripts\test-t1-9gx.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };
const eq = (a, b, msg) => { assert.deepStrictEqual(a, b, msg); n++; };

const p = require("../server/lib/geoAlertPricing");
const { MAX_PUSH_RECIPIENTS } = require("../server/lib/areaAlertCaps");
eq([0, 9, 99, 100, 499, 500, 1500, 20000].map(p.tierForRecipients), [1, 1, 1, 2, 2, 3, 3, 3], "limits");
const quote = (count, extra = {}, env = {}) => p.calculateGeoAlertQuote({ estimatedEligibleInstallations: count, ...extra }, env);
eq([40, 250, 900].map((c) => [quote(c).productCode, quote(c).amountOre]), [["GEO_ALERT_TIER_1", 14900], ["GEO_ALERT_TIER_2", 29900], ["GEO_ALERT_TIER_3", 49900]], "149, 299 and 499 kr");
eq([quote(40, { radiusM: 500 }).tier, quote(40, { radiusM: 50000 }).tier, quote(40, { places: [{}], areaSqKm: 300 }).tier], [1, 1, 1], "the size no longer matters");
eq([quote(900, {}, { GEO_ALERT_PILOT_FREE: "true" }).amountOre, quote(900, {}, { GEO_ALERT_PILOT_FREE: "true" }).tier], [0, 3], "still free in the pilot");

// The range the customer sees never spans two prices.
for (const [min, max] of p.RECIPIENT_RANGES) eq(p.tierForRecipients(min), p.tierForRecipients(max - 1), `${min}-${max}: one price`);
for (let c = 0; c <= MAX_PUSH_RECIPIENTS + 5; c += 1) {
  const band = p.recipientBand(c, MAX_PUSH_RECIPIENTS);
  if (band.min) assert.strictEqual(p.tierForRecipients(band.min), p.tierForRecipients(c), `${c} people`);
}
n++;

// Never more than the price that was shown.
eq([p.costsMoreThanShown(quote(120), 1), p.costsMoreThanShown(quote(120), 2), p.costsMoreThanShown(quote(80), 2)], [true, false, false], "only a higher price stops the order");
eq([p.costsMoreThanShown(quote(120), undefined), p.costsMoreThanShown(quote(900, {}, { GEO_ALERT_PILOT_FREE: "true" }), 1)], [false, false], "older builds and free alerts go through");
const commerce = read("server/routes/reportCommerce.js");
const replay = commerce.indexOf("if (existing) return res.json({ order: existing, idempotentReplay: true });");
const stop = commerce.indexOf('return res.status(409).json({ error: "PRICE_CHANGED" });');
ok(replay > 0 && stop > replay && stop < commerce.indexOf(".insert(payload)"), "checked before a new order, never on one already made");
const screen = read("app/geo-alert-create.tsx");
ok(screen.includes("shownTier: result.quote.tier,") && screen.includes('retry: isPriceChanged(info) ? "calculate" : "activate"'), "the app sends the price it showed and calculates again");

const mig = read("supabase/migrations/20261230180000_t1_9gx_area_alert_price_by_recipients.sql");
for (const [tier, price] of Object.entries(p.TIER_PRICES_ORE)) ok(mig.includes(`('GEO_ALERT_TIER_${tier}', ${price},`), `catalog tier ${tier}`);
for (const l of ["no", "en", "sv"]) {
  const loc = read(`src/i18n/locales/${l}.ts`);
  ok(loc.includes('"areaAlertCreate.priceChangedTitle"') && loc.includes('"areaAlertCreate.priceChangedBody"'), `${l}: price changed`);
  ok(/"areaAlertCreate\.info\.body": ".*100–500/.test(loc) && !/hvor stort området|how large the area|hur stort området/.test(loc), `${l}: explains the price`);
}
console.log(`T1.9GX OK (${n} checks)`);
