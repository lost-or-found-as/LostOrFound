// scripts/test-t1-9gk.js
// T1.9GK: the app side of claims (server: T1.9GJ). The owner describes something that does not
// show in the photo before the chat opens; the finder answers yes, no or «doesn't seem genuine».
//   node .\scripts\test-t1-9gk.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
// Line endings as in the repository (a Windows checkout has CRLF).
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

const lib = read("src/lib/matchClaims.ts");
ok(lib.includes("export const CLAIM_DETAIL_MIN = 5;") && lib.includes("export const CLAIM_DETAIL_MAX = 500;"), "same limits as the server");
ok(lib.includes('/matches/${encodeURIComponent(matchId)}/claim`'), "send route");
ok(lib.includes('/matches/${encodeURIComponent(matchId)}/claim/decide`'), "decide route");
ok(lib.includes('return claim?.status === "REJECTED" || claim?.status === "FLAGGED";'), "rejected and flagged look the same to the owner");

const s = read("app/matches/[matchId].tsx");
ok(s.includes("setClaimRequired(!!data.claim_required);") && s.includes("setClaim((data.claim as MatchClaim | null) ?? null);"), "reads what the server says");
ok(s.includes("if (claimRequired) openClaim();\n    else void setStatus(\"CONFIRMED\");"), "confirm opens the description when needed, else as before");
ok(s.includes('e?.code === "CLAIM_REQUIRED"'), "server refusal opens the description");
ok(s.includes('e?.code === "CLAIM_NOT_NEEDED"'), "falls back to confirming when switched off");
ok(s.includes("disabled={ownerClaimPending}"), "owner waits while the finder decides");
ok(s.includes('t("claim.owner.tryAgain")'), "owner may describe again");
ok(s.includes('onPress={() => void decide("REJECT")}') && s.includes('onPress={() => void decide("APPROVE")}'), "finder yes and no");
ok(s.includes('onConfirm={() => void decide("FLAG")}'), "finder can flag (after a confirm sheet)");
ok(s.includes('if (decision === "APPROVE") router.push(`/chat/${matchId}`);'), "yes opens the chat");
ok(s.includes("confirmDisabled={!claimDetailReady(claimText)}") && s.includes("maxLength={CLAIM_DETAIL_MAX}"), "length checked before sending");
ok(s.includes("!finderClaimPending && ("), "the old waiting notice is not shown on top of the claim card");

const err = read("src/lib/userError.ts");
for (const code of ["CLAIM_DETAIL_TOO_SHORT", "CLAIM_DETAIL_TOO_LONG", "CLAIM_PENDING", "NO_PENDING_CLAIM"]) ok(err.includes(`${code}: "claim.err.`), `${code} has a text`);

const keys = ["claim.sheet.title", "claim.sheet.body", "claim.sheet.bodyRetry", "claim.sheet.placeholder", "claim.sheet.help", "claim.sheet.send", "claim.owner.hint", "claim.owner.pendingTitle", "claim.owner.pendingBody", "claim.owner.rejectedTitle", "claim.owner.rejectedBody", "claim.owner.waitingButton", "claim.owner.tryAgain", "claim.finder.title", "claim.finder.question", "claim.finder.help", "claim.finder.flag", "claim.finder.yes", "claim.finder.no", "claim.flag.title", "claim.flag.body", "claim.err.tooShort", "claim.err.tooLong", "claim.err.pending", "claim.err.noPending", "claim.err.failed"];
for (const lang of ["en", "no", "sv"]) {
  const t = read(`src/i18n/locales/${lang}.ts`);
  for (const k of keys) ok(t.includes(`"${k}":`), `${lang}: ${k}`);
  ok(/"claim\.owner\.pendingBody": ".*\{\{detail\}\}/.test(t), `${lang}: detail in pending text`);
}
console.log(`T1.9GK OK (${n} checks)`);
