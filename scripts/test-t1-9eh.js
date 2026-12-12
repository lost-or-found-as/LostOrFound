// scripts/test-t1-9eh.js
// T1.9EH (tester 12.12): an address field can be cleared in one tap, «Søk» also finds place names
// (Places Text Search, near the map) and a chosen address is shown closer.
//   node .\scripts\test-t1-9eh.js
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n += 1; };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); n += 1; };

const ps = require(path.join(root, "server/lib/placesSuggest.js"));
eq(ps.textSearchBody({ q: "Frognerparken", language: "no", lat: 59.9, lng: 10.7, region: "NO" }),
  { textQuery: "Frognerparken", languageCode: "no", pageSize: 6, regionCode: "no", locationBias: { circle: { center: { latitude: 59.9, longitude: 10.7 }, radius: 50000 } } }, "text search near the map");
eq(ps.textSearchBody({ q: "Bislett", language: "en", lat: NaN, lng: NaN, region: "" }), { textQuery: "Bislett", languageCode: "en", pageSize: 6 }, "no bias without a map point");
eq(ps.resultsFromTextSearch({ places: [{ id: "p1", displayName: { text: "Frognerparken" }, formattedAddress: "Kirkeveien, Oslo", location: { latitude: 59.927, longitude: 10.7 } }] }),
  [{ id: "p1", label: "Frognerparken, Kirkeveien, Oslo", latitude: 59.927, longitude: 10.7 }], "name and address");
eq(ps.resultsFromTextSearch(null), [], "nothing on error");

const geo = read("server/routes/geo.js");
ok(/places:searchText/.test(geo) && /X-Goog-FieldMask": "places\.id,places\.displayName,places\.formattedAddress,places\.location"/.test(geo) && /using geocode/.test(geo), "search: places first, geocoder fallback");

for (const f of ["src/ui/AddressSearch.tsx", "app/(report)/map.tsx", "app/alert-areas.tsx"]) {
  const s = read(f);
  ok(/accessibilityLabel=\{t\("report\.map\.search\.clear"\)\}/.test(s) && /name="close-circle"/.test(s), `${f}: clear button`);
}
const no = read("src/i18n/locales/no.ts"), en = read("src/i18n/locales/en.ts");
ok(/"report\.map\.search\.clear": "Tøm søket"/.test(no) && /"report\.map\.search\.clear": "Clear search"/.test(en), "clear label in both languages");

ok(/latitudeDelta: 0\.006, longitudeDelta: 0\.006 \}, 250\)/.test(read("app/(report)/map.tsx")), "report map closer");
ok(/latitudeDelta: 0\.008, longitudeDelta: 0\.008 \}, 250\)/.test(read("app/alert-areas.tsx")), "alert areas closer");
for (const f of ["app/observation-create.tsx", "app/sighting-add.tsx"]) ok(/latitudeDelta: 0\.006, longitudeDelta: 0\.006 \}, 400\)/.test(read(f)), `${f}: closer`);
ok(/&lat=\$\{center\.latitude\}&lng=\$\{center\.longitude\}/.test(read("app/alert-areas.tsx")) && /"&lat=" \+ encodeURIComponent\(String\(initialRegion\.latitude\)\)/.test(read("app/(report)/map.tsx")), "search sends the map point");

// T1.9EK: shared pictures and pages show the whole photo (contain/meet), never a cut item.
const card = read("server/lib/shareCard.js");
ok(!/xMidYMid slice/.test(card) && (card.match(/xMidYMid meet/g) || []).length >= 2, "share card and Stories picture show the whole photo");
const page = read("server/lib/sharePage.js");
ok(!/object-fit:cover/.test(page) && (page.match(/object-fit:contain/g) || []).length >= 2, "share page and poster show the whole photo");

console.log(`T1_9EH_OK: ${n} checks passed`);
