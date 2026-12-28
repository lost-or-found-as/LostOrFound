// scripts/test-t1-9go.js
// T1.9GO: cheaper address search. The map and alert-area search take the first suggestion
// (a Places session) instead of a full text search, and the server answers the same point or
// search from a 10-minute memory.
//   node .\scripts\test-t1-9go.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const gc = require("../server/lib/geoCache");
let clock = 1000;
const cache = gc.createGeoCache({ ttlMs: 100, max: 2, now: () => clock });
cache.set("a", { v: 1 });
ok(cache.get("a").v === 1, "hit");
clock += 101;
ok(cache.get("a") === undefined, "expires");
cache.set("a", 1); cache.set("b", 2); cache.get("a"); cache.set("c", 3);
ok(cache.get("b") === undefined && cache.get("a") === 1 && cache.get("c") === 3 && cache.size === 2, "oldest dropped first");
ok(gc.TTL_MS === 10 * 60 * 1000, "10 minutes");
ok(gc.reverseKey(59.912345678, 10.7512345, "NO") === "r:59.91235,10.75123:no", "reverse key ~1 m");
ok(gc.searchKey({ q: " Oslo S ", language: "no", region: "NO", lat: 59.9123, lng: 10.7512 }) === "s:oslo s:no:no:59.91,10.75", "search key");
ok(gc.searchKey({ q: "x", language: "no" }).endsWith(":-"), "search without position");

const geo = read("server/routes/geo.js");
ok(geo.includes("const geoCache = createGeoCache();"), "one cache");
ok(geo.includes("const cacheKey = reverseKey(lat, lng, language);") && geo.includes("if (body.label) geoCache.set(cacheKey, body);"), "reverse cached, only with an answer");
ok(geo.includes("searchKey({ q, language, region: req.query.region, lat: req.query.lat, lng: req.query.lng })"), "search cached");
ok(/const cached = geoCache\.get\(cacheKey\);\n    if \(cached\) return res\.json\(cached\);\n    const key = apiKey\(res\)/.test(geo), "memory before Google");
for (const f of ["app/(report)/map.tsx", "app/alert-areas.tsx"]) {
  const src = read(f);
  ok(src.includes("if (typeahead.suggestions.length) {"), `${f}: first suggestion`);
  ok(src.indexOf("typeahead.suggestions[0]") < src.indexOf("/geo/search"), `${f}: before the text search`);
}
console.log(`T1.9GO OK (${n} checks)`);
