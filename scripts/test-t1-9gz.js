// scripts/test-t1-9gz.js
// T1.9GZ: only extensions the customer paid for give credit on a historic case. Free pilot
// extensions (amount 0) still count towards the limit of two.
//   node .\scripts\test-t1-9gz.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const lt = require(path.join(root, "server", "lib", "longTermWatch.js"));

const order = (extra = {}) => ({
  product_code: "REPORT_REACTIVATION",
  status: "ACTIVE",
  amount_ore: 4900,
  paid_at: "2026-12-01T12:00:00Z",
  ...extra,
});
const free = () => order({ amount_ore: 0 });

assert.strictEqual(lt.extensionCredits([free(), free()], false), 0, "free extensions give no credit");
assert.strictEqual(lt.extensionCredits([free(), order()], false), 1, "one free and one paid give one credit");
assert.strictEqual(lt.extensionCredits([order(), order()], false), 2, "two paid give two credits");
assert.strictEqual(lt.extensionCredits([order({ amount_ore: undefined })], false), 0, "unknown amount gives no credit");
assert.strictEqual(lt.extensionCredits([order({ refunded_at: "2026-12-02T12:00:00Z" })], false), 0, "refunded gives no credit");
assert.strictEqual(lt.paidExtensionCount([free(), free()]), 2, "free extensions still count towards the limit");
assert.strictEqual(lt.extensionCredits(null, false), 0, "no orders");

// The route must load the amount, or every credit would be lost.
const route = fs.readFileSync(path.join(root, "server", "routes", "reportCommerce.js"), "utf8").replace(/\r\n/g, "\n");
const start = route.indexOf("async function loadLongTermContext");
const block = route.slice(start, route.indexOf("async function resolveLongTermProduct"));
assert.ok(start > 0 && /\.select\("[^"]*\bamount_ore\b[^"]*"\)/.test(block), "the route loads amount_ore");

console.log("OK: T1.9GZ, 8 checks");
