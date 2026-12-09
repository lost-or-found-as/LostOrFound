// scripts/test-t1-9cp.js
// T1.9CP: a crash while drawing a screen shows the friendly error screen (sketch "Feilskjerm").
//   node .\scripts\test-t1-9cp.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const b = read("src/ui/AppErrorBoundary.tsx");
const layout = read("app/_layout.tsx");
const keys = (p) => new Set([...read(p).matchAll(/^\s*"([^"]+)"\s*:/gm)].map((m) => m[1]));
const no = keys("src/i18n/locales/no.ts");
const en = keys("src/i18n/locales/en.ts");
ok(/static getDerivedStateFromError/.test(b) && /componentDidCatch/.test(b), "error boundary");
ok(/Sentry\.captureException/.test(b) && /isSentryEnabled\(\)/.test(b), "crash goes to Sentry");
ok(/router\.replace\("\/\(tabs\)"\)/.test(b), "to the home screen");
ok(/mailto:\$\{SUPPORT_EMAIL\}/.test(b) && /support@lostorfound\.app/.test(b), "support e-mail");
ok(/<I18nProvider>\s*<AppErrorBoundary>/.test(layout), "inside the language provider, around the app");
for (const k of ["errorScreen.title", "errorScreen.body", "errorScreen.retry", "errorScreen.home", "errorScreen.contact"]) ok(no.has(k) && en.has(k), k);
ok(![...b.matchAll(/\bt\("([^"]+)"/g)].some((m) => !en.has(m[1])), "all keys exist");
console.log(`OK: T1.9CP error screen ${n} checks`);
