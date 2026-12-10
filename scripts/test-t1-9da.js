// scripts/test-t1-9da.js
// T1.9DA: the owner can remove a stored photo while editing a case. The removal happens on
// «Lagre endringer»; the server checks the owner and the path, deletes the row and the file.
//   node .\scripts\test-t1-9da.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const route = read("server/routes/reportImages.js");
ok(/router\.post\("\/:id\/images\/remove"/.test(route), "remove route");
ok(/router\.post\("\/:id\/images\/remove", requireUser,/.test(route) && /\.eq\("user_id", req\.user\.id\)/.test(route), "signed-in owner only");
ok(/!path\.startsWith\(prefix\) \|\| path\.includes\("\.\."\)/.test(route), "path must belong to the case");
ok(/from\("report_images"\)\.delete\(\)\.eq\("report_id", reportId\)\.eq\("path", path\)/.test(route), "row deleted for this case only");
ok(/storage\.from\(bucket\)\.remove\(/.test(route), "file removed");
ok(/IMAGE_REMOVE_FAILED/.test(route) && !/error: e\?\.message/.test(route.slice(route.indexOf("/:id/images/remove"))), "clean error code");

const screen = read("app/(report)/register.tsx");
ok(/keptImages\.map\(\(img\)/.test(screen) && /setRemovedPaths\(\(list\) => \[\.\.\.list, img\.path\]\)/.test(screen), "stored photos have a remove button");
ok(/for \(const path of removedPaths\)/.test(screen) && /images\/remove`/.test(screen), "removed on save");
ok(screen.indexOf("for (const path of removedPaths)") < screen.indexOf("await uploadImages(editId, images)"), "removed before new photos are added");
ok(/MAX_IMAGES - keptImages\.length/.test(screen), "room for new photos counts kept ones");
console.log(`T1.9DA OK (${n} checks)`);
