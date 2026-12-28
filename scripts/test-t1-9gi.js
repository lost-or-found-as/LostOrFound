// scripts/test-t1-9gi.js
// T1.9GI: terms of 28 December 2026, section 6 «Betalte tjenester» / «Paid services»: 14-day right
// of withdrawal for services (pay for the time used; lapses when fully provided, § 22 first
// paragraph (c)), no refund of a prepaid period after the deadline when the case is solved early,
// price reduction or refund for faults (digitalytelsesloven). No more blanket loss of the right.
//   node .\scripts\test-t1-9gi.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const no = read("server/legal/terms.no.html");
ok(no.includes("Sist oppdatert 28. desember 2026"), "no: date");
ok(no.includes("<strong>Angrerett:</strong> Du har 14 dagers angrerett fra kjøpet."), "no: 14 days");
ok(no.includes("betaler du for den delen av perioden som er brukt, og får resten tilbake"), "no: pay for time used");
ok(no.includes("(angrerettloven § 22 første ledd bokstav c)"), "no: fully provided services");
ok(no.includes("<strong>Saken løses tidligere:</strong>") && no.includes("betales resten av perioden ikke tilbake"), "no: no refund when solved early");
ok(no.includes("<strong>Feil:</strong>") && no.includes("(digitalytelsesloven)"), "no: faults");
ok(no.includes("ikke abonnement. Ingenting fornyes automatisk."), "no: one-time purchases");
ok(!no.includes("erkjenner at angreretten da faller bort"), "no: old blanket wording gone");
ok(no.includes("Dette begrenser ikke rettigheter du har etter ufravikelig lov."), "no: mandatory law kept");

const en = read("server/legal/terms.en.html");
ok(en.includes("Last updated 28 December 2026"), "en: date");
ok(en.includes("<strong>Right of withdrawal:</strong> You have a 14-day right of withdrawal from the purchase."), "en: 14 days");
ok(en.includes("you pay for the part of the period that has been used and get the rest back"), "en: pay for time used");
ok(en.includes("<strong>If the case is solved earlier:</strong>") && en.includes("the rest of the period is not refunded"), "en: no refund when solved early");
ok(en.includes("<strong>Faults:</strong>"), "en: faults");
ok(!en.includes("acknowledge that the right of withdrawal then lapses"), "en: old blanket wording gone");
ok(en.includes("This does not limit rights you have under mandatory law."), "en: mandatory law kept");
console.log(`T1.9GI OK (${n} checks)`);
