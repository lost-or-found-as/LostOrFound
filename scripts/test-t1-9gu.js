// scripts/test-t1-9gu.js
// T1.9GU: the photos of two animal cases in a match are compared once by an AI model; both parties
// see «Ligner mye / noe / lite · KI» as a hint in «Slik ligner sakene».
//   node .\scripts\test-t1-9gu.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const ps = require("../server/lib/photoSimilarity");
const env = { IMAGE_ANALYSIS_ENABLED: "true", ANTHROPIC_API_KEY: "k" };
const quiet = { log() {}, warn() {} };

// Switch
ok(ps.similarityEnabled(env), "on with the photo check");
ok(!ps.similarityEnabled({ ...env, PHOTO_SIMILARITY_ENABLED: "false" }), "own off switch");
ok(!ps.similarityEnabled({ IMAGE_ANALYSIS_ENABLED: "true" }), "needs the key");

// Answers
ok(ps.parseSimilarity('{"similarity":"HIGH"}') === "HIGH", "json");
ok(ps.parseSimilarity('Sure: {"similarity": "some"} done') === "SOME", "wrapped, any case");
ok(ps.parseSimilarity('{"similarity":"LOW"') === "LOW", "cut off");
ok(ps.parseSimilarity('{"similarity":"MAYBE"}') === null, "unknown word");
ok(ps.parseSimilarity("") === null, "empty");
ok(ps.similarityPrompt().includes("SAME individual animal") && ps.similarityPrompt().includes("Ignore background"), "prompt");

// Animals only, approved photos only
const img = (p, status, order = 0) => ({ path: p, moderation_status: status, sort_order: order, created_at: "2026-12-29T10:00:00Z" });
const cat = (imgs) => ({ category: "PETS", subcategory_key: "CAT", report_images: imgs });
ok(ps.isAnimalMatch({ lost: cat([]), found: cat([]) }), "two animals");
ok(!ps.isAnimalMatch({ lost: cat([]), found: { category: "PETS", subcategory_key: "COLLAR" } }), "collar is not an animal");
ok(!ps.isAnimalMatch({ lost: { category: "BAGS", subcategory_key: "BACKPACK" }, found: cat([]) }), "items are not compared");
ok(ps.comparablePhoto(cat([img("b", "OK", 1), img("a", "OK", 0)])).path === "a", "first photo by order");
ok(ps.comparablePhoto(cat([img("h", "HELD", 0), img("u", null, 1), img("ok", "OK", 2)])).path === "ok", "held and unchecked are skipped");
ok(ps.comparablePhoto(cat([img("h", "HELD", 0)])) === null, "no approved photo");

// What the app gets
const shaped = ps.shapeSimilarity({ id: "m", lost: cat([]), found: cat([]), photo_similarity: "LOW", photo_similarity_checked_at: "x", photo_similarity_attempts: 1 });
ok(shaped.photo_similarity === "LOW" && !("photo_similarity_checked_at" in shaped) && !("photo_similarity_attempts" in shaped), "level shown, internals removed");
ok(ps.shapeSimilarity({ lost: cat([]), found: cat([]), photo_similarity: "UNKNOWN" }).photo_similarity === null, "UNKNOWN not shown");
ok(ps.shapeSimilarity({ lost: { category: "BAGS" }, found: cat([]), photo_similarity: "HIGH" }).photo_similarity === null, "never on items");

// Comparing one match (fake storage and model)
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
function fakeSupa() {
  const updates = [];
  return {
    updates,
    storage: { from: () => ({ download: async () => ({ data: { arrayBuffer: async () => jpeg }, error: null }) }) },
    from: () => ({ update: (patch) => ({ eq: () => ({ is: async () => { updates.push(patch); return { error: null }; } }) }) }),
  };
}
const answer = (text, status = 200) => async (url, opts) => {
  const body = JSON.parse(opts.body);
  assert(body.messages[0].content.filter((c) => c.type === "image").length === 2, "two photos sent");
  return { ok: status === 200, status, json: async () => ({ content: [{ type: "text", text }], stop_reason: "end_turn" }) };
};
const row = (extra = {}) => ({ id: "m1", photo_similarity: null, photo_similarity_attempts: 0, lost: cat([img("a", "OK")]), found: cat([img("b", "OK")]), ...extra });

(async () => {
  let supa = fakeSupa();
  ok(await ps.compareMatchRow(row(), { supa, env, fetchImpl: answer('{"similarity":"HIGH"}'), log: quiet }) === "HIGH", "saved HIGH");
  ok(supa.updates[0].photo_similarity === "HIGH" && supa.updates[0].photo_similarity_checked_at, "stored with time");

  supa = fakeSupa();
  ok(await ps.compareMatchRow(row(), { supa, env, fetchImpl: answer("no idea"), log: quiet }) === null, "no answer: try later");
  ok(supa.updates[0].photo_similarity_attempts === 1 && !("photo_similarity" in supa.updates[0]), "attempt counted");

  supa = fakeSupa();
  ok(await ps.compareMatchRow(row({ photo_similarity_attempts: ps.MAX_ATTEMPTS - 1 }), { supa, env, fetchImpl: answer("x", 500), log: quiet }) === "UNKNOWN", "gives up as UNKNOWN");

  supa = fakeSupa();
  let called = false;
  ok(await ps.compareMatchRow(row({ found: cat([img("h", "HELD")]) }), { supa, env, fetchImpl: async () => { called = true; }, log: quiet }) === null, "held photo: not compared");
  ok(!called && supa.updates.length === 1 && Object.keys(supa.updates[0]).join() === "photo_similarity_checked_at", "only the try time");

  supa = fakeSupa();
  ok(await ps.compareMatchRow(row({ photo_similarity: "LOW" }), { supa, env, fetchImpl: async () => { called = true; }, log: quiet }) === null && supa.updates.length === 0, "compared only once");
  ok(await ps.compareMatchRow(row({ lost: { category: "BAGS", report_images: [img("a", "OK")] } }), { supa, env, fetchImpl: async () => { called = true; }, log: quiet }) === null && !called, "items never sent");
  ok(await ps.compareMatchRow(row(), { supa, env: { ...env, PHOTO_SIMILARITY_ENABLED: "false" }, fetchImpl: async () => { called = true; }, log: quiet }) === null && !called, "switched off");

  // Server wiring
  const matches = read("server/routes/matches.js");
  ok(matches.includes("photo_similarity, photo_similarity_checked_at, photo_similarity_attempts,"), "select");
  ok(matches.includes(".map(photoSimilarity.shapeSimilarity)"), "match list shaped");
  ok(matches.includes("    shown = photoSimilarity.shapeSimilarity(shown);\n"), "match detail shaped");
  ok(matches.includes('if (access === "full" && !match.photo_similarity && photoSimilarity.isAnimalMatch(match)) {'), "compared when opened");
  const index = read("server/index.js");
  ok(index.includes("schedulePhotoSimilarity({ supa: supaAdmin, log: console });"), "background job");

  // Migration
  const mig = read("supabase/migrations/20261229220000_t1_9gu_pet_photo_similarity.sql");
  ok(mig.includes("add column if not exists photo_similarity text;") && mig.includes("add column if not exists photo_similarity_checked_at timestamptz;"), "columns");
  ok(mig.includes("if not exists (select 1 from pg_constraint where conname = 'matches_photo_similarity_check')"), "repeatable check");
  ok(mig.includes("create index if not exists matches_photo_similarity_pending"), "index");

  // App
  const screen = read("app/matches/[matchId].tsx");
  ok(screen.includes('photo_similarity?: "HIGH" | "SOME" | "LOW" | null;'), "type");
  ok(screen.includes('key: "photos",') && screen.indexOf('key: "photos",') < screen.indexOf('key: "identifier",'), "first row");
  ok(screen.includes('mark: photoLevel === "HIGH" ? "good" : photoLevel === "SOME" ? "partial" : "unknown",'), "LOW is grey, not red");
  ok(screen.includes("{!!row.hint && <Text style={styles.compareHint}>{row.hint}</Text>}"), "hint shown");
  for (const l of ["no", "en", "sv"]) {
    const loc = read(`src/i18n/locales/${l}.ts`);
    for (const k of ["photos", "photosHigh", "photosSome", "photosLow", "photosAi", "photosHint"]) ok(loc.includes(`"matchDetail.compare.${k}":`), `${l}: ${k}`);
  }
  ok(read("src/i18n/locales/no.ts").includes('"matchDetail.compare.photosLow": "Ligner lite",'), "no: text");

  // Privacy policy
  const pno = read("server/legal/privacy.no.html");
  const pen = read("server/legal/privacy.en.html");
  ok(/Sist oppdatert (29|30)\. desember 2026/.test(pno) && pno.includes("<li>Sammenligning av dyrebilder:"), "no: privacy");
  ok(/Last updated (29|30) December 2026/.test(pen) && pen.includes("<li>Comparing pet photos:"), "en: privacy");
  ok(pno.includes("sammenligning av dyrebilder og automatisk kontroll") && pen.includes("comparing pet photos and automatic checks"), "processor row");

  console.log(`T1.9GU OK (${n} checks)`);
})().catch((e) => { console.error(e); process.exit(1); });
