// scripts/test-t1-9ei.js
// T1.9EI: «Stedsnavn» in the register form suggests places while typing; a found case moves its pin
// to the chosen place. T1.9EJ: colour families in matching: white–beige, blue–navy and similar
// neighbours, and multicolour/patterned/other, no longer count as a colour conflict.
//   node .\scripts\test-t1-9ei.js
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n += 1; };

const reg = read("app/(report)/register.tsx");
ok(/useAddressSuggestions\(\s*draft\.locationLabel \|\| ""/.test(reg) && /!labelTyping,/.test(reg), "place-name field asks for suggestions while typing");
ok(/type === "FOUND" && Number\.isFinite\(Number\(item\.latitude\)\)/.test(reg) && /setLocation\(\{ latitude, longitude, radiusMeters: draft\.location\?\.radiusMeters \?\? 10, confirmed: true \}\)/.test(reg), "found case moves its pin");
ok(/editPointRef\.current = `\$\{latitude\},\$\{longitude\}`/.test(reg), "chosen name is not overwritten by the reverse lookup");
ok(/setField\("locationLabel", String\(item\.main \|\| item\.label \|\| ""\)\)/.test(reg), "name taken from the suggestion");

const sql = read("supabase/migrations/20261213110000_t1_9ej_colour_families.sql");
ok(/create or replace function public\.report_colors_related\(a1 text, a2 text, b1 text, b2 text\)/.test(sql), "helper");
ok(/set search_path to 'public', 'extensions'/.test(sql), "pinned search_path with extensions");
for (const pair of ["('white','beige')", "('blue','navy')", "('red','burgundy')", "('green','olive')", "('yellow','gold')", "('gray','silver')", "('pink','purple')", "('beige','brown')"]) ok(sql.includes(pair), `neighbours ${pair}`);
ok(/a\.c in \('multicolor','patterned','other'\) or b\.c in \('multicolor','patterned','other'\)/.test(sql), "multicolour, patterned and other never conflict");
ok(/not public\.report_colors_related\(r\.color,r\.secondary_color,o\.color,o\.secondary_color\) then 1 else 0 end color_conflict/.test(sql), "conflict uses the families");
ok(/case when public\.report_colors_overlap\(r\.color,r\.secondary_color,o\.color,o\.secondary_color\) then 1 else 0 end color_match/.test(sql), "same colour still +6");
ok(/greatest\(p_max_age_days,180\)/.test(sql) && /animal_match_radius_m/.test(sql), "rest of the function unchanged (DZ, DW)");
ok(/revoke execute on function public\.report_colors_related/.test(sql) && /grant execute on function public\.report_colors_related\(text, text, text, text\) to service_role/.test(sql), "service role only");

console.log(`T1_9EI_OK: ${n} checks passed`);
