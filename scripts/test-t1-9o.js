"use strict";
// T1.9O: one tap confirms a match, clearer text for the finder, a closed chat shows no prompts.
//   node .\scripts\test-t1-9o.js
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
// Line endings as in the repository (a Windows checkout has CRLF).
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
let n = 0;
const ok = (cond, label) => {
  assert.ok(cond, label);
  n++;
};

const match = read("app/matches/[matchId].tsx");
// T1.9GK: still one tap when no claim is needed; with a claim the description sheet opens instead.
ok(/onPress=\{confirmAsOwner\}/.test(match) && match.includes('if (claimRequired) openClaim();\n    else void setStatus("CONFIRMED");'), "Bekreft treff confirms with one tap");
ok(!/sheet === "confirm"/.test(match), "no second confirmation sheet");
ok(/visible=\{sheet === "dismiss"\}/.test(match), "Ikke min still asks first");
const chat = read("app/chat/[matchId].tsx");
ok(/else if \(match && !safety\.state\.closed\)/.test(chat), "no Merk som løst in a closed chat");
ok(/safety\.state\.closed \? (null|undefined) : \(/.test(chat), "no 'write the first message' in a closed chat");
const no = read("src/i18n/locales/no.ts");
ok(/"matchDetail\.waiting\.for\.approval\.from\.the\.owner":\s*"Du kan ikke skrive til eieren ennå"/.test(no), "finder is told chat waits for the owner");

console.log(`OK: T1.9O checks passed (${n} assertions).`);
