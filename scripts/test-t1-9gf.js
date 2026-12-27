// scripts/test-t1-9gf.js
// T1.9GF: production accepts sandbox purchases (App Review, TestFlight, Google license testers)
// unless REVENUECAT_ALLOW_SANDBOX is "false". Such orders are marked sandbox and, like test
// activations, never count as revenue in the statistics.
//   node .\scripts\test-t1-9gf.js
"use strict";
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };
const eq = (a, b, msg) => { assert.deepStrictEqual(a, b, msg); n++; };

const rc = require(path.join(root, "server/lib/revenueCat.js"));
eq(rc.sandboxAllowed({}), true, "sandbox accepted by default");
eq(rc.sandboxAllowed({ REVENUECAT_ALLOW_SANDBOX: "true" }), true, "true still accepts");
eq(rc.sandboxAllowed({ REVENUECAT_ALLOW_SANDBOX: "false" }), false, "false refuses");
eq(rc.sandboxAllowed({ REVENUECAT_ALLOW_SANDBOX: " FALSE " }), false, "false in any case");

const fs = require("fs");
const store = fs.readFileSync(path.join(root, "server/lib/storePurchase.js"), "utf8");
ok(store.includes("sandbox: transaction.sandbox === true,"), "the order is marked sandbox");

const lib = require(path.join(root, "server/lib/statsReport.js"));
const now = Date.parse("2026-12-27T12:00:00Z");
const day = (d) => new Date(now - d * 86400000).toISOString();
const s = lib.buildStats(
  {
    users: [], reports: [], matches: [], resolutions: [],
    orders: [
      { product_code: "REPORT_REACTIVATION", status: "ACTIVE", amount_ore: 4900, paid_at: day(1), provider: "REVENUECAT", price_snapshot: { sandbox: false } },
      { product_code: "GEO_ALERT_TIER_1", status: "ACTIVE", amount_ore: 14900, paid_at: day(1), provider: "REVENUECAT", price_snapshot: { sandbox: true } },
      { product_code: "GEO_ALERT_TIER_2", status: "ACTIVE", amount_ore: 24900, paid_at: day(2), provider: "TEST", price_snapshot: {} },
    ],
  },
  { now },
);
eq([s.revenue, s.revenue30], [49, 49], "only the real purchase is revenue");
eq(s.products.map((p) => p.product), ["REPORT_REACTIVATION"], "sandbox and test orders left out of products");
const script = fs.readFileSync(path.join(root, "server/scripts/stats-report.js"), "utf8");
ok(script.includes("refunded_at,provider,price_snapshot"), "the report loads provider and price snapshot");
console.log(`T1.9GF OK (${n} checks)`);
