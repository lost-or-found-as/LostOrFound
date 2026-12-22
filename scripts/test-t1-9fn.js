// scripts/test-t1-9fn.js
// T1.9FN: a found item in the portal opens on its own page: photos, details, who registered it,
// its matches (the lost case behind them stays hidden), edit, and «handed over outside the app».
//   node .\scripts\test-t1-9fn.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const org = read("server/routes/org.js");
const detail = org.slice(org.indexOf('router.get("/:orgId/reports/:reportId"'), org.indexOf('router.patch("/:orgId"'));
ok(/requireUser, orgs\.requireOrgMember\(\)/.test(detail), "members only");
ok(/\.eq\("user_id", req\.org\.account_user_id\)/.test(detail) && /\.eq\("type", "FOUND"\)/.test(detail) && /\.is\("deleted_at", null\)/.test(detail), "only the organization's own found items");
ok(/neq\("status", "DISMISSED"\)/.test(detail), "dismissed matches left out");
ok(!/lost_id|lost:/.test(detail), "the lost case behind a match is not shown");
ok(/createSignedUrl\(split\.objectPath, 3600\)/.test(detail), "photos through short-lived links");

const js = read("server/portal/portal.js");
ok(/itemScreen\(m\[1\], m\[2\]\)/.test(js), "item route");
ok(/class="rowlink" href="#\/org\/\$\{state\.orgId\}\/item\//.test(js), "title is a real link");
ok(/tr\[data-open\]/.test(js), "the whole row opens it");
ok(/\/as\/reports\/\$\{r\.id\}`, \{\s*method: "PATCH"/.test(js), "edit through the app's own route");
ok(/window\.confirm\(tRaw\("item\.handedOutsideConfirm"\)\)/.test(js) && /\/as\/reports\/\$\{r\.id\}\/close/.test(js), "handed over outside the app asks first");
ok(/images\/remove/.test(js) && /removePhotoConfirm/.test(js), "remove a photo asks first");

const no = JSON.parse(read("server/portal/locales/no.json"));
const en = JSON.parse(read("server/portal/locales/en.json"));
ok(Object.keys(no).sort().join() === Object.keys(en).sort().join(), "portal locale parity");
for (const k of new Set((js.match(/tR?a?w?\("((?:item|error)\.[A-Za-z.]+)"/g) || []).map((x) => x.replace(/^tR?a?w?\("/, "").slice(0, -1)))) ok(k in no, `locale key ${k}`);

ok(/function loginErrorText/.test(js) && /login\.noAccount/.test(js) && /login\.rateLimited/.test(js), "sign-in says why it failed");

ok(/loadThumbnailUrls\(supaAdmin, ids\)/.test(org) && /thumbnailUrl: thumbs\.get\(r\.id\)/.test(org), "T1.9FP: photo per item in the list");
ok(/class="rowthumb"/.test(js) && /overview\.col\.photo/.test(js), "T1.9FP: photo column in the overview");

{
  // T1.9FQ: short names for the app's long titles; typed titles unchanged.
  const state = { lang: "no", catalog: { items: { ball: { no: "Ball" } }, categories: { sport: { no: "Sport og friluft" } }, colors: { yellow: { no: "Gul" } } } };
  const nameIn = (e) => (e ? e[state.lang] || e.en || "" : "");
  const src = js.slice(js.indexOf("function itemName"), js.indexOf("\n}\n", js.indexOf("function itemName")) + 2);
  const itemName = new Function("state", "nameIn", `${src}; return itemName;`)(state, nameIn);
  ok(itemName({ title: "Funnet • Sport og friluft • Ball • Wilson • Gul", subcategory_key: "ball", category: "sport", color: "yellow", brand: "Wilson" }) === "Ball, Wilson, gul", "T1.9FQ: app title shortened");
  ok(itemName({ title: "Lue" }) === "Lue", "T1.9FQ: typed title kept");
  ok((js.match(/esc\(itemName\(/g) || []).length >= 4, "T1.9FQ: used in overview, item, inbox");
}

{
  const src = js.slice(js.indexOf("const COUNTRIES"), js.indexOf("\n}\n", js.indexOf("function shortPlace")) + 2);
  const shortPlace = new Function(`${src}; return shortPlace;`)();
  ok(shortPlace("Storåsveien 8, 1169 Oslo, Norge") === "Storåsveien 8, Oslo", "T1.9FR: country and postcode left out");
  ok(shortPlace("Testhotell, lobbyen") === "Testhotell, lobbyen", "T1.9FR: typed place unchanged");
  ok((js.match(/shortPlace\(r\.location(_l|L)abel\)/g) || []).length >= 3, "T1.9FR: used in overview, item and inbox");
}

console.log(`OK: T1.9FN ${n} checks`);
