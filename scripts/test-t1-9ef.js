// scripts/test-t1-9ef.js
// T1.9EE: the map on «Jeg har sett den» and «Meld observasjon» takes taps and drags again: the page
// scroll is locked in state while a finger is on the map, and the map is memoized so the lock does
// not re-draw it. T1.9EF: the model calls get room for tokens spent before the JSON answer, and
// photos held as OTHER on 12–13 December are checked again.
//   node .\scripts\test-t1-9ef.js
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n += 1; };

const sight = read("app/sighting-add.tsx");
ok(/const SightingMap = React\.memo\(/.test(sight) && /scrollEnabled=\{!mapTouching\}/.test(sight) && /onTouch=\{setMapTouching\}/.test(sight), "sighting map memoized, scroll locked while touching");
ok(/draggable onDragEnd=\{\(e\) => onPick\(e\.nativeEvent\.coordinate\)\}/.test(sight) && /onPress=\{\(e\) => onPick\(e\.nativeEvent\.coordinate\)\}/.test(sight), "tap and drag place the pin");
ok(/const initialRegion = useMemo\(/.test(sight), "stable first region");

ok(/max_tokens: 1024,/.test(read("server/lib/imageModeration.js")), "photo check room");
ok(/max_tokens: 1024,/.test(read("server/lib/contentSafety.js")), "text check room");
ok(/max_tokens: 1500,/.test(read("server/lib/imageAnalysis.js")), "photo suggestion room");

const sql = read("supabase/migrations/20261213100000_t1_9ef_recheck_held_photos_again.sql");
ok(/set moderation_status = null/.test(sql) && /moderation_reason = 'OTHER'/.test(sql), "held OTHER photos unchecked again");
ok(/>= timestamptz '2026-12-12 00:00:00\+00'/.test(sql) && /<  timestamptz '2026-12-14 00:00:00\+00'/.test(sql) && /from storage\.objects o/.test(sql), "only the window, only existing files");

// T1.9EG: the weekly lost-report limit comes from LOST_REPORT_WEEKLY_LIMIT (default 2).
const reports = read("server/routes/reports.js");
const fnSrc = reports.match(/function lostReportWeeklyLimit\(env = process\.env\) \{[\s\S]*?\n\}/)[0];
const lostReportWeeklyLimit = new Function(`${fnSrc}; return lostReportWeeklyLimit;`)();
ok(lostReportWeeklyLimit({}) === 2 && lostReportWeeklyLimit({ LOST_REPORT_WEEKLY_LIMIT: "30" }) === 30, "default 2, raised by the variable");
ok(lostReportWeeklyLimit({ LOST_REPORT_WEEKLY_LIMIT: "0" }) === 2 && lostReportWeeklyLimit({ LOST_REPORT_WEEKLY_LIMIT: "abc" }) === 2 && lostReportWeeklyLimit({ LOST_REPORT_WEEKLY_LIMIT: "500" }) === 2, "nonsense falls back to 2");
ok(/recentLostCount >= weeklyLimit/.test(reports) && /limit: weeklyLimit,/.test(reports), "the limit is used and reported");

console.log(`T1_9EF_OK: ${n} checks passed`);
