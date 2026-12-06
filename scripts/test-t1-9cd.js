// T1.9CD: filters, distance and paging for nearby notices.
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let failed = 0;
const ok = (cond, msg) => { if (!cond) { failed++; console.error("FAIL " + msg); } };

const lib = read("src/lib/nearbyFilters.ts");
["filterNearby", "presentCategories", "distanceMeters", "kmText", "readNearbyFilters", "saveNearbyFilters", "lof.nearbyFilters.v1"].forEach((k) => ok(lib.includes(k), "nearbyFilters has " + k));

const screen = read("app/notifications.tsx");
["filterNearby(", "presentCategories(", "loadMore", "before=", "onEndReached", "notifications.filter.noneTitle", "notifications.about.km", "getLastKnownPositionAsync"].forEach((k) => ok(screen.includes(k), "notifications screen has " + k));

const route = read("server/routes/notifications.js");
ok(route.includes("roundedPoint"), "server sends a rounded point only");
ok(/hasMore/.test(route) && /oldest/.test(route), "server returns hasMore and oldest");
ok(/lt\("created_at", before\)/.test(route), "server pages by created_at");

const no = read("src/i18n/locales/no.ts");
const en = read("src/i18n/locales/en.ts");
const keys = (s) => (s.match(/"notifications\.(filter|about)\.[^"]+"/g) || []).sort().join(",");
ok(keys(no) && keys(no) === keys(en), "no/en filter keys match");

if (failed) { console.error(failed + " check(s) failed"); process.exit(1); }
console.log("test-t1-9cd: ok");
