#!/usr/bin/env node
"use strict";
// T1.9CC: makes a series of printed QR tags. Each code is a tag of its own with no owner yet; the
// person who gets the sticker claims it in the app ("Har du et merke fra Lost or Found?").
// Writes an A4 sheet (HTML; print or save as PDF for the print shop) to a folder outside the
// repository. Without --confirm nothing is saved: the sheet is a sample with codes that do not
// exist. Run from the repository folder with the database's URL and service key set for this run
// only (as for stats-report.js):
//   node server/scripts/create-printed-tags.js --count 40 --out "C:\RN\LOF dokuments\qr-merker"            (sample)
//   node server/scripts/create-printed-tags.js --count 40 --out "C:\RN\LOF dokuments\qr-merker" --confirm  (for real)
// Options: --lang no|en (default no), --base https://api.lostorfound.app (the address in the QR code).
const fs = require("fs");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");
const QRCode = require("qrcode");
const tags = require("../lib/itemTags");
const { renderBatchSheet } = require("../lib/tagPage");

const MAX_COUNT = 500;

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}
const flag = (name) => process.argv.includes(`--${name}`);

async function insertUnclaimed(supa) {
  for (let i = 0; i < 6; i++) {
    const ins = await supa.from("item_tags").insert({ code: tags.newCode(), owner_id: null, kind: "OTHER", active: true }).select("code").single();
    if (!ins.error) return ins.data.code;
    if (ins.error.code !== "23505") throw new Error(`insert failed: ${ins.error.message}`);
  }
  throw new Error("TAG_CODE_EXHAUSTED");
}

async function main() {
  const count = Number(arg("count"));
  const outDir = arg("out");
  const lang = arg("lang") === "en" ? "en" : "no";
  const base = String(arg("base") || process.env.PUBLIC_API_URL || "https://api.lostorfound.app").replace(/\/+$/, "");
  const confirm = flag("confirm");
  if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) throw new Error(`Give --count between 1 and ${MAX_COUNT}`);
  if (!outDir) throw new Error("Give --out (a folder outside the repository)");
  const resolvedOut = path.resolve(outDir);
  if (resolvedOut.startsWith(path.resolve(__dirname, "..", ".."))) throw new Error("--out must be outside the repository");
  if (!/^https:\/\//.test(base)) throw new Error("--base must start with https://");

  let codes;
  if (confirm) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE;
    if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE must be set");
    const supa = createClient(url, key, { auth: { persistSession: false } });
    codes = [];
    for (let i = 0; i < count; i++) codes.push(await insertUnclaimed(supa));
  } else {
    codes = Array.from({ length: count }, () => tags.newCode());
  }

  const items = [];
  for (const code of codes) items.push({ code, qrSvg: await QRCode.toString(`${base}/t/${code}`, { type: "svg", margin: 0, errorCorrectionLevel: "M" }) });
  fs.mkdirSync(resolvedOut, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);
  const file = path.join(resolvedOut, `qr-merker-${stamp}-${confirm ? "ekte" : "PROVE"}-${count}.html`);
  fs.writeFileSync(file, renderBatchSheet({ lang, items }), "utf8");
  fs.writeFileSync(file.replace(/\.html$/, ".txt"), codes.map((c) => tags.formatCode(c)).join("\n") + "\n", "utf8");
  console.log(confirm ? `Saved ${count} printed tags.` : `Sample only: ${count} codes that do NOT exist (add --confirm to save).`);
  console.log(`Sheet: ${file}`);
}

main().catch((e) => {
  console.error(`create-printed-tags failed: ${e.message}`);
  process.exit(1);
});
