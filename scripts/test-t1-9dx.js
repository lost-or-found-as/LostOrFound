// scripts/test-t1-9dx.js
// T1.9DX: address suggestions while typing on every map with an address field (Places through the
// server, geocoder as fallback), address search and movable pin on observation and «Sist sett»,
// and a colour chosen by the photo check is always visible in the short colour list.
//   node .\scripts\test-t1-9dx.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };
const eq = (a, b, msg) => { assert.deepStrictEqual(a, b, msg); n++; };

process.env.SUPABASE_URL = process.env.SUPABASE_URL || "https://example.supabase.co";
process.env.SUPABASE_SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE || "test";

const geo = require(path.join(root, "server/lib/placesSuggest.js"));
eq(geo.autocompleteBody({ q: "Storgata 1", language: "no", lat: 59.9, lng: 10.7, session: "s1" }), { input: "Storgata 1", languageCode: "no", sessionToken: "s1", locationBias: { circle: { center: { latitude: 59.9, longitude: 10.7 }, radius: 50000 } } }, "bias near the map");
eq(geo.suggestionsFromPlaces({ suggestions: [{ placePrediction: { placeId: "abc", text: { text: "Storgata 1, Oslo" }, structuredFormat: { mainText: { text: "Storgata 1" }, secondaryText: { text: "Oslo" } } } }] }), [{ id: "abc", label: "Storgata 1, Oslo", main: "Storgata 1", secondary: "Oslo" }], "suggestions shape");
eq(geo.suggestionsFromPlaces(null), [], "nothing on error");
const gs = read("server/routes/geo.js");
ok(/require\("\.\.\/lib\/placesSuggest"\)/.test(gs) && /router\.get\("\/autocomplete", requireUserOrGuest/.test(gs) && /using geocode/.test(gs), "autocomplete with geocoder fallback");
ok(/router\.get\("\/place\/:id", requireUserOrGuest/.test(gs) && /"X-Goog-FieldMask": "location,formattedAddress"/.test(gs), "position of a pick, smallest field mask");
ok(!/&region=no`/.test(gs), "search no longer locked to Norway");

const lib = read("src/lib/addressSearch.ts");
ok(/SUGGEST_MIN_CHARS = 3/.test(lib) && /SUGGEST_DELAY_MS = 350/.test(lib) && /session\.current = newSession\(\)/.test(lib), "after 3 letters and a short pause; new session after a pick");
for (const f of ["app/(report)/map.tsx", "app/alert-areas.tsx"]) ok(/useAddressSuggestions\(/.test(read(f)) && /typeahead\.resolve\(raw\)/.test(read(f)), `${f} suggests while typing`);
for (const f of ["app/observation-create.tsx", "app/sighting-add.tsx"]) {
  const s = read(f);
  ok(/<AddressSearch/.test(s) && /animateToRegion/.test(s) && /<MapPickerModal/.test(s), `${f}: address search and full-screen pin picker (T1.9EO)`);
}

const reg = read("app/(report)/register.tsx");
ok(/!COMMON_COLOR_KEYS\.includes\(c\) && ALL_COLOR_KEYS\.includes\(c\)/.test(reg) && /\[\.\.\.new Set\(\[\.\.\.chosen, \.\.\.COMMON_COLOR_KEYS\]\)\]/.test(reg), "a chosen uncommon colour shows first");

console.log(`OK: T1.9DX address suggestions and colour fix ${n} checks`);
