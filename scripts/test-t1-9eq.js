// scripts/test-t1-9eq.js
// T1.9EQ (15.12): the legal pages the app opens (server/legal, same text as the website) carry the
// new business address (c/o Kontas, Brønnøysund 15.12), found cases 90 + 90 days, and terms that
// say a case can be hidden after reports or by us, with no refund when the terms were broken.
//   node .\scripts\test-t1-9eq.js
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const dir = path.join(__dirname, "..", "server", "legal");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n += 1; };
const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");

for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".html"))) {
  const s = read(f);
  ok(!/Storåsveien|1169 Oslo/.test(s), `${f}: no old home address`);
  if (/Org\.? ?n[ro]\.? 938 439 877/.test(s)) ok(/Rosenholmveien 25, 1414 Trollåsen/.test(s), `${f}: new address`);
}
const tno = read("terms.no.html"), ten = read("terms.en.html");
ok(/<h2>4\. Rapportering, skjuling og stenging<\/h2>/.test(tno) && /<h2>4\. Reporting, hiding and suspension<\/h2>/.test(ten), "section 4 covers hiding");
ok(/tre ulike personer har rapportert samme sak, skjules den automatisk/.test(tno) && /three different people have reported the same case, it is hidden automatically/.test(ten), "three reports hide a case");
ok(/får du ikke tilbake betaling for tjenester kjøpt til saken/.test(tno) && /payment for services bought for the case is not refunded/.test(ten), "no refund on a broken-terms removal");
ok(/Er saken skjult ved en feil, gjør vi den synlig igjen/.test(tno) && /hidden by mistake, we make it visible again/.test(ten), "mistakes are put right");
ok(/ufravikelig lov/.test(tno) && /mandatory law/.test(ten), "mandatory rights kept");
const pno = read("privacy.no.html"), pen = read("privacy.en.html");
ok(/Funnet-saker er aktive i 90 dager/.test(pno) && /Found cases are active for 90 days/.test(pen), "found cases 90 days");
ok(!/aktive i 30 dager/.test(pno) && !/active for 30 days/.test(pen), "no 30-day text left");
console.log(`T1_9EQ_OK: ${n} checks passed`);
