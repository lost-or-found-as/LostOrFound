"use strict";
// Runs every active repository check in one command: `npm run verify`.
// Used locally before commit and by .github/workflows/verify.yml on every push.
//
// Active gates are listed explicitly. Older package checks that assert code
// shapes replaced by later packages are listed under SUPERSEDED and are not run.

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const root = path.resolve(__dirname, "..");

const ACTIVE_CHECKS = [
  "check-i18n-parity.js",
  "check-migrations.js",
  "check-t1-9a.js",
  "check-t1-9b.js",
  "check-t1-9a-app.js",
  "check-t1-9c.js",
  "check-report-map-i18n.js",
  "check-t1-7d.js",
  "check-t1-7f.js",
  "check-t1-7g.js",
  "check-t1-8a.js",
  "check-t1-8b.js",
  "check-t1-8c.js",
  "check-t1-8c1.js",
  "check-t1-8c2.js",
  "check-t1-8d.js",
  "check-t1-8d3.js",
  "check-t1-8d31.js",
  "check-t1-8e1.js",
  "check-t1-8e2.js",
  "check-t1-8e3.js",
  "check-t1-8e32.js",
  "check-t1-8e33.js",
  "check-t1-8e411-styles.js",
  "check-t1-8e413-syntax.js",
  "check-t1-8e413.js",
  "check-t1-8e5f.js",
  "check-t1-8e5g1.js",
  "check-t1-8e5h.js",
  "check-t1-8e5i.js",
  "test-t1-8e5g1-dispatch.js",
  "test-t1-8e5h-activation.js",
  "test-t1-8e5i.js",
  "test-t1-8e5j.js",
  "test-t1-9a-guest.js",
  "test-t1-9a-claim.js",
  "test-t1-9c-case-display.js",
  "test-t1-9d-sentry.js",
  "test-t1-9e-catalog.js",
  "test-t1-9f.js",
  "test-t1-9g.js",
  "test-t1-9h.js",
  "test-t1-9i.js",
  "test-t1-9j-catalog.js",
  "test-t1-9k.js",
  "test-t1-9l.js",
  "test-t1-9m.js",
  "test-t1-9n.js",
  "test-t1-9o.js",
  "test-t1-9p.js",
  "test-t1-9q.js",
  "test-t1-9r.js",
  "test-t1-9s.js",
  "test-t1-9t.js",
  "test-t1-9u.js",
  "test-t1-9v.js",
  "test-t1-9w.js",
  "test-t1-9x.js",
  "test-t1-9y.js",
  "test-t1-9aa.js",
  "test-t1-9ab.js",
  "test-t1-9ac.js",
  "test-t1-9ad.js",
  "test-t1-9ae.js",
  "test-t1-9af.js",
  "test-t1-9ag.js",
  "test-t1-9ah.js",
  "test-t1-9ai.js",
  "test-t1-9aj.js",
  "test-t1-9ak.js",
  "test-t1-9al.js",
  "test-t1-9am.js",
  "test-t1-9an.js",
  "test-t1-9ao.js",
  "test-t1-9ap.js",
  "test-t1-9aq.js",
  "test-t1-9ar.js",
  "test-t1-9as.js",
  "test-t1-9at.js",
  "test-t1-9au.js",
  "test-t1-9av.js",
  "test-t1-9aw.js",
  "test-t1-9ax.js",
  "test-t1-9ay.js",
  "test-t1-9ba.js",
  "test-t1-9bb.js",
  "test-t1-9bc.js",
  "test-t1-9bd.js",
  "test-t1-9be.js",
  "test-t1-9bf.js",
  "test-t1-9bg.js",
  "test-t1-9bh.js",
  "test-t1-9bi.js",
  "test-t1-9bj.js",
  "test-t1-9bk.js",
  "test-t1-9bl.js",
  "test-t1-9bm.js",
  "test-t1-9bn.js",
  "test-t1-9bo.js",
  "test-t1-9bp.js",
  "test-t1-9bq.js",
  "test-t1-9br.js",
  "test-t1-9bs.js",
  "test-t1-9bt.js",
  "test-t1-9bv.js",
  "test-t1-9bw.js",
  "test-t1-9by.js",
  "test-t1-9bz.js",
  "test-t1-9ca.js",
  "test-t1-9cb.js",
  "test-t1-9cb-glasses.js",
  "test-t1-9cb-images.js",
  "test-t1-9cc.js",
  "test-t1-9cc-ui.js",
  "test-t1-9cc-resolve.js",
  "test-t1-9cd.js",
  "test-t1-9ce.js",
  "test-t1-9cf.js",
  "test-t1-9cg.js",
  "test-t1-9ch.js",
  "test-t1-9cj.js",
  "test-t1-9cl.js",
  "test-t1-9cm.js",
  "test-t1-9cn.js",
  "test-t1-9co.js",
  "test-t1-9cp.js",
  "test-t1-9cq.js",
  "test-t1-9cr.js",
  "test-t1-9cs.js",
  "test-t1-9ct.js",
  "test-t1-9cu.js",
  "test-t1-9cv.js",
  "test-t1-9cw.js",
  "test-t1-9cx.js",
  "test-t1-9cy.js",
  "test-t1-9cz.js",
  "test-t1-9da.js",
  "test-t1-9db.js",
  "test-t1-9dd.js",
  "test-t1-9de.js",
  "test-t1-9df.js",
  "test-t1-9dg.js",
  "test-t1-9dh.js",
  "test-t1-9di.js",
  "test-t1-9dj.js",
  "test-t1-9dk.js",
  "test-t1-9dl.js",
  "test-t1-9dm.js",
  "test-t1-9dn.js",
  "test-t1-9do.js",
  "test-t1-9dp.js",
  "test-t1-9dr.js",
  "test-t1-9dt.js",
  "test-t1-9dw.js",
  "test-t1-9dx.js",
  "test-t1-9dz.js",
  "test-t1-9eb.js",
  "test-t1-9ec.js",
  "test-t1-9ef.js",
  "test-t1-9eh.js",
  "test-t1-9ei.js",
  "test-t1-9em.js",
  "test-t1-9en.js",
  "test-t1-9eo.js",
  "test-t1-9ep.js",
  "test-t1-9eq.js",
  "test-t1-9er.js",
  "test-t1-9ex.js",
  "test-t1-9fc.js",
  "test-t1-9fd.js",
  "test-t1-9fe.js",
  "test-t1-9ff.js",
  "test-t1-9fg.js",
  "test-t1-9fh.js",
  "test-t1-9fi.js",
  "test-t1-9fj.js",
  "test-t1-9fl.js",
  "test-t1-9fk.js",
  "test-t1-9fm.js",
  "test-t1-9fn.js",
  "test-t1-9fo.js",
  "test-t1-9fs.js",
  "test-t1-9ft.js",
  "test-t1-9fu.js",
  "test-t1-9fv.js",
  "test-t1-9fw.js",
  "test-t1-9fx.js",
  "test-t1-9fy.js",
  "test-t1-9fz.js",
  "test-t1-9ga.js",
  "test-t1-9gb.js",
  "test-t1-9gc.js",
  "test-t1-9gd.js",
  "test-t1-9ge.js",
  "test-t1-9gh.js",
  "test-t1-9gf.js",
  "test-t1-9gi.js",
  "test-t1-9gj.js",
  "test-t1-9gk.js",
  "test-t1-9gl.js",
  "test-t1-9gm.js",
  "test-t1-9gn.js",
  "test-t1-9gm-app.js",
  "test-t1-9go.js",
  "test-t1-9gp.js",
  "test-t1-9gr.js",
  "test-t1-9gt.js",
  "test-t1-9gz.js",
  "test-t1-9ha.js",
  "test-t1-9gx.js",
  "test-t1-9gu.js",
  "test-t1-9gv.js",
  "test-t1-9gv-app.js",
  "check-t1-9e-hardcoded-text.js",
  "check-t1-8e5j.js",
];

// Not run: these assert code that later packages intentionally replaced.
const SUPERSEDED = [
  // Expo template files removed in T1.9E (legacy cleanup).
  "check-t1-7i.js",
  "check-t1-7e.js",
  "check-t1-7h.js",
  "check-t1-8d1.js",
  "check-t1-8d2.js",
  "check-t1-8d4.js",
  "check-t1-8d41.js",
  "check-t1-8d42.js",
  "check-t1-8d43.js",
  "check-t1-8d44.js",
  "check-t1-8e31.js",
  "check-t1-8e4.js",
  "check-t1-8e41.js",
  "check-t1-8e411.js",
  "check-t1-8e412.js",
  "check-t1-8e5a.js",
  "check-t1-8e5b.js",
  "check-t1-8e5e.js",
];

function serverFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...serverFiles(full));
    else if (entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

const failures = [];

// 1. Every committed check script must be either active or explicitly superseded.
//    Only files tracked by git count, so local untracked files do not fail the run.
const scriptDir = path.join(root, "scripts");
const known = new Set([...ACTIVE_CHECKS, ...SUPERSEDED]);
let scriptNames;
const tracked = spawnSync("git", ["ls-files", "--", "scripts"], { cwd: root, encoding: "utf8" });
if (tracked.status === 0) {
  scriptNames = tracked.stdout.split(/\r?\n/).filter((p) => /^scripts\/[^/]+$/.test(p)).map((p) => p.slice(8));
} else {
  scriptNames = fs.readdirSync(scriptDir);
}
for (const name of scriptNames) {
  if (/^(check|test)-.*\.js$/.test(name) && !known.has(name)) {
    failures.push(`UNLISTED_CHECK: scripts/${name} is not in scripts/verify.js`);
  }
}

// 2. Syntax check of all backend files.
for (const file of serverFiles(path.join(root, "server"))) {
  const r = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (r.status !== 0) failures.push(`SYNTAX_ERROR: ${path.relative(root, file)}\n${r.stderr}`);
}

// 3. Active checks.
for (const name of ACTIVE_CHECKS) {
  const r = spawnSync(process.execPath, [path.join(scriptDir, name)], { cwd: root, encoding: "utf8" });
  if (r.status === 0) {
    console.log(`PASS ${name}`);
  } else {
    console.log(`FAIL ${name}`);
    failures.push(`CHECK_FAILED: ${name}\n${(r.stdout || "") + (r.stderr || "")}`.trim());
  }
}

if (failures.length) {
  console.error(`\nVERIFY_FAILED: ${failures.length} problem(s)\n`);
  for (const f of failures) console.error(`${f}\n`);
  process.exit(1);
}
console.log(`\nVERIFY_OK: ${ACTIVE_CHECKS.length} checks passed; backend syntax OK.`);
