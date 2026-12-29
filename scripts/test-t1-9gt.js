// scripts/test-t1-9gt.js
// T1.9GT: «Bekreftelse på tap» – a one-page PDF made in the app for the insurance company.
//   node .\scripts\test-t1-9gt.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

// Load the PDF writer (plain TypeScript, no React Native imports).
const src = ts.transpileModule(read("src/lib/simplePdf.ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 } }).outputText;
const mod = { exports: {} };
new Function("module", "exports", "require", src)(mod, mod.exports, require);
const pdf = mod.exports;

ok(pdf.winAnsiCode("A") === 65 && pdf.winAnsiCode("æ") === 0xe6 && pdf.winAnsiCode("Ø") === 0xd8 && pdf.winAnsiCode("å") === 0xe5, "Norwegian letters");
ok(pdf.winAnsiCode("–") === 0x96 && pdf.winAnsiCode("€") === 0x80 && pdf.winAnsiCode("·") === 0xb7, "dash, euro, middle dot");
ok(pdf.winAnsiCode("😀") === 63 && pdf.winAnsiCode("Ж") === 63, "unknown characters become ?");
ok(pdf.pdfString("a(b)c\\d") === "a\\(b\\)c\\\\d", "parentheses and backslash escaped");
ok(pdf.wrapText("ord ".repeat(60), 12).length > 1, "long text wraps");

const bytes = pdf.buildPdf([
  { text: "Bekreftelse på tap", size: 22, bold: true },
  { text: "Gjenstand: Lommebok (svart)", size: 12 },
], "Bekreftelse på tap");
const text = Buffer.from(bytes).toString("latin1");
ok(text.startsWith("%PDF-1.4\n") && text.trimEnd().endsWith("%%EOF"), "header and end");
ok(text.includes("(Bekreftelse p\xe5 tap) Tj") && text.includes("(Gjenstand: Lommebok \\(svart\\)) Tj"), "text in the page");
ok(text.includes("/BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding"), "fonts");
// Every xref offset points at its object.
const xrefAt = Number(/startxref\n(\d+)/.exec(text)[1]);
ok(text.slice(xrefAt, xrefAt + 4) === "xref", "startxref points at xref");
const entries = text.slice(xrefAt).split("\n").slice(3, 10);
entries.forEach((e, i) => ok(text.slice(Number(e.slice(0, 10)), Number(e.slice(0, 10)) + `${i + 1} 0 obj`.length) === `${i + 1} 0 obj`, `object ${i + 1} offset`));
const len = Number(/\/Length (\d+) >>\nstream\n/.exec(text)[1]);
const start = text.indexOf("stream\n") + 7;
ok(text.slice(start + len, start + len + 9) === "endstream", "stream length");

const lib = read("src/lib/lossConfirmation.ts");
ok(lib.includes("`LOF-${String(id || \"\").replace(/[^0-9a-f]/gi, \"\").slice(0, 8).toUpperCase()}`"), "case number");
ok(lib.includes('row("lossConfirmation.place", r.location_label || null)') && !lib.includes("r.lat"), "approximate place only, never coordinates");
ok(lib.includes('t("lossConfirmation.notPolice")'), "not a police report");
ok(lib.includes('mimeType: "application/pdf"'), "shared as PDF");
const screen = read("app/report-details/[id].tsx");
ok(screen.includes("{lost && !animal && (") && screen.includes('t("lossConfirmation.button")'), "card for lost items");
for (const l of ["en", "no", "sv"]) {
  const loc = read(`src/i18n/locales/${l}.ts`);
  for (const k of ["issuer", "cardTitle", "cardBody", "button", "title", "caseNumber", "reported", "lostAt", "item", "place", "statusLabel", "status.open", "status.found", "status.closed", "notPolice", "contact", "made", "needsUpdate", "failed"]) {
    ok(loc.includes(`  "lossConfirmation.${k}": "`), `${l}: lossConfirmation.${k}`);
  }
}
ok(read("src/i18n/locales/no.ts").includes("Det er ikke en politianmeldelse."), "no: wording");
console.log(`T1.9GT OK (${n} checks)`);
