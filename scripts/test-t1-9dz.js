// scripts/test-t1-9dz.js
// T1.9DY: the QR sticker sheet fits a phone screen; the pin on «Jeg har sett den» moves on tap.
// T1.9DZ: a found case runs 90 days and can be extended once by 90 days (180 at most).
//   node .\scripts\test-t1-9dz.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

// T1.9DY
const tag = read("server/lib/tagPage.js");
ok(/s\.style\.zoom=w>a\?String\(a\/w\):"1"/.test(tag) && /beforeprint/.test(tag), "sheet scaled to the screen, full size when printing");
ok(!/\.sheet\{width:auto;padding:0 10px\}/.test(tag), "stickers no longer shrink on their own");
const obs = read("app/observation-create.tsx");
ok(/const ObservationMap = React\.memo\(/.test(obs) && /<MapPickerModal/.test(obs) && !/mapTouching/.test(obs) && !/setNativeProps\?\.\(/.test(obs), "T1.9EO: preview map on the page, place chosen in the full-screen picker");
ok(/const pick = useCallback\(/.test(obs) && /const initialRegion = useMemo\(/.test(obs), "T1.9EE: stable props for the memoized map");
ok(/onPress=\{\(e\) => setPoint\(e\.nativeEvent\.coordinate\)\}/.test(read("src/ui/MapPickerModal.tsx")) && /draggable onDragEnd/.test(read("src/ui/MapPickerModal.tsx")), "tap or drag moves the pin (in the picker)");

// T1.9DZ
const rr = read("server/routes/reports.js");
ok(/const FOUND_DAYS = 90;/.test(rr) && /const FOUND_EXTEND_DAYS = 90;/.test(rr) && /const FOUND_MAX_DAYS = 180;/.test(rr) && /const FOUND_MAX_EXTENSIONS = 1;/.test(rr), "90 + 90, once");
ok(/return String\(type\)\.toUpperCase\(\) === "FOUND" \? FOUND_DAYS : 7;/.test(rr), "new found cases get 90 days");
ok(/if \(extensionCount >= FOUND_MAX_EXTENSIONS\)/.test(rr) && /base \+ FOUND_EXTEND_DAYS \* 24/.test(rr) && /createdAt \+ FOUND_MAX_DAYS \* 24/.test(rr), "extension rules");
ok(/export const FOUND_MAX_EXTENSIONS = 1;/.test(read("src/lib/reportLifecycle.ts")), "app agrees");
const mig = read("supabase/migrations/20261212100000_t1_9dz_found_90_days.sql");
ok(/make_interval\(days=>case when opposite='FOUND' then greatest\(p_max_age_days,180\) else p_max_age_days end\)/.test(mig), "matching sees finds up to 180 days old");
ok(/public\.animal_match_radius_m\(/.test(mig) && /least\(p_min_score,55\)/.test(mig), "earlier matching rules kept");
ok(/set visible_until = greatest\(visible_until, created_at \+ interval '90 days'\)/.test(mig) && /visible_until > now\(\)/.test(mig), "open found cases get their 90 days");
const no = read("src/i18n/locales/no.ts"), en = read("src/i18n/locales/en.ts");
ok(/"caseDetail\.next\.extendFound": "Forleng 90 dager"/.test(no) && /"caseDetail\.next\.extendFound": "Extend 90 days"/.test(en), "button text");
ok(no.includes('"caseDetail.confirm.extendFoundTitle"') && en.includes('"caseDetail.confirm.extendFoundTitle"'), "found confirm title");
ok(/caseDetail\.confirm\.extendFoundTitle/.test(read("app/report-details/[id].tsx")) && /caseDetail\.confirm\.extendFoundTitle/.test(read("app/my-reports.tsx")), "used for found cases");
ok(/Funnet: 90 dager/.test(no) && /180 dager/.test(no), "info texts");

console.log(`OK: T1.9DY/DZ sticker sheet, observation pin, found 90 days ${n} checks`);
