// scripts/test-t1-9de.js
// T1.9DE: a strip when the phone has no connection (grey), «Tilkoblet igjen» when it is back
// (green, 3 s); sending a report waits for the connection; the draft is kept.
//   node .\scripts\test-t1-9de.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { requireTs } = require("./lib/ts-modules");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const lib = requireTs(path.join(root, "src/lib/connectivity.ts"), {
  react: { useSyncExternalStore: () => "online" },
  "react-native": { AppState: { addEventListener: () => ({ remove() {} }) } },
  "./config": { API_BASE_URL: "https://api.test" },
});
ok(lib.isNetworkFailure(new TypeError("Network request failed")), "no connection counts");
ok(!lib.isNetworkFailure(Object.assign(new Error("x"), { name: "AbortError" })), "a timeout does not");
ok(!lib.isNetworkFailure(new Error("HTTP_500")), "a server error does not");
// T1.9EL: flight mode wording differs; any fetch that throws without an answer (not aborted) counts.
ok(lib.isNetworkFailure(new Error("fetch failed")) && lib.isNetworkFailure(new Error("Network Error")) && lib.isNetworkFailure(new Error("The Internet connection appears to be offline.")), "other wordings count");
ok(lib.noAnswer(new Error("anything")) && !lib.noAnswer(Object.assign(new Error("x"), { name: "AbortError" })) && !lib.noAnswer(null), "no answer, not aborted");

const src = read("src/lib/connectivity.ts");
ok(/POLL_MS = 10_000/.test(src) && /BACK_MS = 3_000/.test(src), "checks every 10 s, «back» for 3 s");
ok(/url\.startsWith\(API_BASE_URL\) \|\| \/\\\.supabase\\\.co\\\/\/\.test\(url\)/.test(src), "only our own requests are watched");

const layout = read("app/_layout.tsx");
ok(/installConnectivityWatch\(\);/.test(layout) && /<OfflineBanner \/>/.test(layout), "installed once, shown on every screen");
const banner = read("src/ui/OfflineBanner.tsx");
ok(/pointerEvents="none"/.test(banner) && /accessibilityLiveRegion="polite"/.test(banner), "lets taps through and is read aloud");
const reg = read("app/(report)/register.tsx");
ok(/disabled=\{offline\}/.test(reg) && /offline\.sendLater/.test(reg) && /offline\.draftSaved/.test(reg), "send waits, draft kept");
for (const f of ["src/i18n/locales/no.ts", "src/i18n/locales/en.ts"])
  for (const k of ["offline.title", "offline.body", "offline.back", "offline.sendLater", "offline.draftSaved"]) ok(read(f).includes(`"${k}":`), `${k} in ${f}`);
console.log(`T1.9DE OK (${n} checks)`);
