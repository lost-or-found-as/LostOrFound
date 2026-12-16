// scripts/test-t1-9cb-images.js
// T1.9CB: a bank card photo was never checked (the model gave no usable answer) and stayed visible
// in matches. Now an unreadable answer holds the photo, unchecked photos are kept from others
// while the check is on, and the owner gets a push with how to fix it.
//   node .\scripts\test-t1-9cb-images.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const mod = require(path.join(root, "server/lib/imageModeration.js"));
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };
const quiet = { warn() {}, log() {}, error() {} };
const on = { IMAGE_ANALYSIS_ENABLED: "true", ANTHROPIC_API_KEY: "k" };
const off = { IMAGE_ANALYSIS_ENABLED: "false" };

(async () => {
  const answer = (text, ok = true, status = 200) => async () => ({ ok, status, json: async () => ({ content: [{ type: "text", text }], stop_reason: "end_turn" }) });
  const unreadable = await mod.judgeImage("x", { env: on, fetchImpl: answer("I can't help with that."), log: quiet });
  ok(unreadable.status === "HELD" && unreadable.reason === "OTHER" && unreadable.silent === true, "unreadable answer holds the photo, silently");
  ok((await mod.judgeImage("x", { env: on, fetchImpl: answer('{"public_ok":false,"reason":"DOCUMENT"}'), log: quiet })).reason === "DOCUMENT", "a card is held as a document");
  ok((await mod.judgeImage("x", { env: on, fetchImpl: answer("", false, 529), log: quiet })) === null, "an API error is retried later");

  const match = () => ({
    lost: { user_id: "me", report_images: [{ path: "a", moderation_status: null }] },
    found: { user_id: "other", report_images: [{ path: "b", moderation_status: null }, { path: "c", moderation_status: "OK" }, { path: "d", moderation_status: "HELD" }] },
  });
  const strict = mod.dropHeldImages(match(), "me", on);
  ok(strict.found.report_images.map((i) => i.path).join() === "c" && strict.lost.report_images.length === 1, "unchecked and held hidden from the other side, own kept");
  const loose = mod.dropHeldImages(match(), "me", off);
  ok(loose.found.report_images.map((i) => i.path).join() === "b,c", "with the check off only held photos are hidden");

  ok(/push: false/.test(read("server/lib/adminAlert.js").slice(read("server/lib/adminAlert.js").indexOf("async function notifyImageHeld"))), "owner gets an in-app notice, no push (T1.9ES)");
  for (const lang of ["no", "en", "de"]) ok(/dekket|covered|verdeckt/.test(JSON.parse(read(`server/locales/${lang}.json`))["image.held.DOCUMENT"]), `document text says how to fix it (${lang})`);
  // The hourly catch-up never sends notices, even with notifyHeld passed in.
  let notices = 0;
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const supa = {
    from: () => ({
      select: () => ({ is: () => ({ order: () => ({ limit: async () => ({ data: [{ id: 1, path: "report-images/reports/r/a.jpg", created_by: "u" }] }) }) }) }),
      update: () => ({ eq: () => ({ is: async () => ({ error: null }) }) }),
    }),
    storage: { from: () => ({ download: async () => ({ data: { arrayBuffer: async () => jpeg } }) }) },
  };
  await mod.moderatePending({ supa, env: on, log: quiet, fetchImpl: answer('{"public_ok":false,"reason":"DOCUMENT"}'), notifyHeld: async () => { notices += 1; } });
  ok(notices === 0, "catch-up is silent");
  console.log(`OK: T1.9CB images ${n} checks`);
})().catch((e) => { console.error(e); process.exit(1); });
