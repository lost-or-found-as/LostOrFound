// scripts/test-t1-9ge.js
// T1.9GE: paid screens show the store's price in the user's country (via RevenueCat), with the
// catalog price in NOK as the fallback. Free (pilot) offers ask the store nothing.
//   node .\scripts\test-t1-9ge.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const lib = read("src/lib/storePrice.ts");
ok(lib.includes('os === "ios" ? row.apple_product_id : os === "android" ? row.google_product_id : null'), "store id per platform from the catalog");
ok(lib.includes("fetchReportProductCatalog()"), "ids come from /catalog");
ok(lib.includes("catalogIds = null; // try again next time"), "a failed catalog load is retried");
ok(lib.includes("Purchases.getProducts([storeId], category)"), "price asked from the store");
ok(lib.includes("priceString: String(product.priceString)") && lib.includes("currencyCode: product.currencyCode"), "price text and currency kept");
ok(/prices\.set\(storeId, price\);/.test(lib) && !/prices\.set\(storeId, null/.test(lib), "only answers are cached");
ok(/\} catch \{\s*return null;\s*\}/.test(lib), "never throws");
ok(read("src/lib/useStorePrice.ts").includes("if (!productCode) return;"), "no product code, no store call");

const geo = read("app/geo-alert-create.tsx");
ok(geo.includes("useStorePrice(result && !result.quote.pilotFree ? result.quote.productCode : null)"), "area alert asks only when paid");
ok(geo.includes("storePrice?.priceString ?? formatMoney(result.quote.amountOre / 100, STORED_MONEY_CURRENCY, language)"), "area alert falls back to NOK");
ok(geo.includes('t("areaAlertCreate.sendPaid", { price: paidPrice })') && geo.includes('t("areaAlertCreate.pilotFree") : paidPrice'), "row and button show the same price");

const vis = read("app/area-visibility-create.tsx");
ok(vis.includes("useStorePrice(quote && !quote.pilotFree ? quote.productCode : null)"), "visibility asks only when paid");
ok(vis.includes("storePrice?.priceString ?? formatMoney(quote.amountOre / 100, STORED_MONEY_CURRENCY, language)"), "visibility falls back to NOK");

const det = read("app/report-details/[id].tsx");
ok(det.includes('useStorePrice(reactivationPrice ? "REPORT_REACTIVATION" : null)'), "extension asks only when paid");
ok(det.includes("reactivationStorePrice?.priceString ?? formatMoney(reactivationPrice, STORED_MONEY_CURRENCY, language)"), "extension falls back to NOK");

const sheet = read("src/ui/LongTermSheet.tsx");
ok(sheet.includes("useStorePrice(quote && !quote.pilotFree ? quote.productCode : null)"), "historic case asks only when paid");
ok(sheet.includes('storePrice.currencyCode !== (quote?.currency || "NOK")'), "another currency is detected");
ok(sheet.includes("{!foreignStore && <Row") && sheet.includes("{!foreignStore && quote.creditOre > 0 &&"), "NOK breakdown hidden in another currency");
ok(sheet.includes("storePrice?.priceString ?? money(quote.amountOre)"), "historic case falls back to NOK");
console.log(`T1.9GE OK (${n} checks)`);
