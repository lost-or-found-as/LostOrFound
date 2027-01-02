// scripts/test-t1-9ha.js
// T1.9HA: the one-time removal of test cases before launch. Checks that every table is placed,
// that the order respects the foreign keys, and that the run stops when it must.
//   node .\scripts\test-t1-9ha.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const lc = require(path.join(root, "server", "lib", "launchCleanup.js"));
let n = 0;
const ok = (value, text) => { assert.ok(value, text); n++; };
const eq = (a, b, text) => { assert.deepStrictEqual(a, b, text); n++; };

// 1. Every table of the migrations is in exactly one list.
const dir = path.join(root, "supabase", "migrations");
const sql = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()
  .map((f) => fs.readFileSync(path.join(dir, f), "utf8").replace(/\r\n/g, "\n")).join("\n");
const NAME = '"?(?:public"?\\.)?"?(\\w+)"?';
const bodies = new Map();
for (const m of sql.matchAll(new RegExp(`create table (?:if not exists )?${NAME}\\s*\\(([\\s\\S]*?)\\n\\);`, "gi")))
  if (!bodies.has(m[1])) bodies.set(m[1], m[2]);
for (const m of sql.matchAll(new RegExp(`drop table (?:if exists )?${NAME}`, "gi"))) bodies.delete(m[1]);
const remove = lc.DELETE_TABLES.map(([t]) => t);
const all = [...remove, ...lc.KEEP_TABLES];
eq(new Set(all).size, all.length, "no table twice");
eq([...bodies.keys()].filter((t) => !all.includes(t)), [], "every table is placed");
eq(all.filter((t) => !bodies.has(t)), [], "no unknown table");
for (const [t, c] of lc.DELETE_TABLES) ok(new RegExp(`(^|\\n)\\s*"?${c}"?\\s`).test(bodies.get(t)), `${t}.${c} exists`);

// 2. Foreign keys: [child, parent, rule].
const keys = [];
for (const m of sql.matchAll(new RegExp(`alter table (?:only )?${NAME}\\s+add constraint "?\\w+"? foreign key \\([^)]*\\) references "?(\\w+)"?\\."?(\\w+)"?\\s*\\([^)]*\\)([^;]*);`, "gi")))
  if (m[2] === "public") keys.push([m[1], m[3], m[4]]);
for (const [t, body] of bodies)
  for (const line of body.split("\n")) {
    const r = /references\s+public\.(\w+)\s*(?:\(\w+\))?(.*)/i.exec(line);
    if (r) keys.push([t, r[1], r[2]]);
  }
ok(keys.length >= 40, "foreign keys were read");
for (const [child, parent, rule] of keys) {
  const p = remove.indexOf(parent);
  if (p < 0) continue;
  if (lc.KEEP_TABLES.includes(child)) ok(/set null/i.test(rule), `${child} keeps its rows when ${parent} is emptied`);
  else if (child !== parent) ok(remove.indexOf(child) < p, `${child} goes before ${parent}`);
}

// 3. Which orders are real.
const order = (x) => ({ amount_ore: 4900, provider: "REVENUECAT", provider_transaction_id: "2000001", paid_at: "2027-02-01T10:00:00Z", price_snapshot: {}, ...x });
ok(lc.isRealPurchase(order({})), "a store purchase is real");
ok(lc.isRealPurchase(order({ refunded_at: "2027-02-02T10:00:00Z" })), "a refunded purchase is bookkeeping too");
ok(!lc.isRealPurchase(order({ price_snapshot: { sandbox: true } })), "sandbox is not");
ok(!lc.isRealPurchase(order({ amount_ore: 0 })), "a free pilot order is not");
ok(!lc.isRealPurchase(order({ provider: "TEST" })), "a test order is not");
ok(!lc.isRealPurchase(order({ provider_transaction_id: "test_abc" })), "a test activation is not");
ok(!lc.isRealPurchase(order({ paid_at: null, provider_transaction_id: null })), "an unpaid order is not");

// 4. Options.
const NOW = Date.parse("2027-02-01T23:30:00Z"); // 2 February in Norway
const url = "https://lxctyscebfwgzdbpeury.supabase.co";
const good = { url, ref: "lxctyscebfwgzdbpeury", before: "2027-02-01T12:00:00Z", backup: "2027-02-02", confirm: true };
eq(lc.checkOptions(good, NOW).ref, "lxctyscebfwgzdbpeury", "good options");
const refuses = (change, code) => { assert.throws(() => lc.checkOptions({ ...good, ...change }, NOW), (e) => e.code === code); n++; };
refuses({ ref: "kidcobjojqcwbtntkxbp" }, "PROJECT_MISMATCH");
refuses({ ref: undefined }, "PROJECT_MISMATCH");
refuses({ url: "https://example.com" }, "SUPABASE_URL_INVALID");
refuses({ before: undefined }, "BEFORE_REQUIRED");
refuses({ before: "2027-03-01T12:00:00Z" }, "BEFORE_IN_FUTURE");
refuses({ backup: "2027-02-01" }, "BACKUP_REQUIRED");
refuses({ backup: undefined }, "BACKUP_REQUIRED");
ok(lc.checkOptions({ ...good, backup: undefined, confirm: false }, NOW), "a dry run needs no backup");

// 5. A run against a small imitation of the database.
function fakeDb({ orders = [], created = "2027-01-15T12:00:00Z", failOn = null, status = 403, files = {} } = {}) {
  const rows = {};
  for (const t of all) rows[t] = [{ id: `${t}-1` }, { id: `${t}-2` }];
  rows.reports = rows.reports.map((r) => ({ ...r, created_at: created }));
  rows.report_orders = orders;
  const store = new Set(["reports/a/1.jpg", "reports/a/2.jpg", "reports/b/3.jpg", "pets/p/4.jpg"]);
  const calls = { deletes: [], removed: [] };
  const from = (t) => {
    const q = { mode: "select", gte: null, range: null };
    const api = {
      select(_c, o = {}) { assert.ok(!o.head, "no HEAD requests"); q.counted = o.count === "exact"; return api; },
      delete() { q.mode = "delete"; return api; },
      not() { q.filtered = true; return api; },
      order() { return api; },
      limit(k) { q.range = [0, k - 1]; return api; },
      gte(_c, v) { q.gte = v; return api; },
      range(a, b) { q.range = [a, b]; return api; },
      then(done) {
        if (t === failOn) return done({ count: null, data: null, error: { message: "boom" }, status });
        if (q.mode === "delete") {
          assert.ok(q.filtered, "a delete has a filter");
          const count = rows[t].length;
          rows[t] = [];
          calls.deletes.push(t);
          return done({ count, error: null });
        }
        let list = rows[t];
        if (q.gte) list = list.filter((r) => r.created_at >= q.gte);
        return done({ count: q.counted ? list.length : null, data: list.slice(q.range[0], q.range[1] + 1), error: null, status: 200 });
      },
    };
    return api;
  };
  const storage = {
    from: () => ({
      async list(folder) {
        const names = new Map();
        for (const f of store) if (f.startsWith(`${folder}/`)) {
          const rest = f.slice(folder.length + 1).split("/");
          names.set(rest[0], rest.length === 1);
        }
        return { data: [...names].map(([name, file]) => ({ name, id: file ? name : null })), error: null };
      },
      async remove(list) {
        if (files.fail) return { error: { message: "no" } };
        for (const f of list) { store.delete(f); calls.removed.push(f); }
        return { error: null };
      },
    }),
  };
  return { supa: { from, storage }, rows, store, calls };
}
const run = { bucket: "report-images", before: "2027-02-01T12:00:00Z", log: { log() {} } };

(async () => {
  const dry = fakeDb();
  const found = await lc.inspect(dry.supa, run);
  eq([found.files.length, found.newerReports, dry.calls.deletes.length, dry.calls.removed.length], [3, 0, 0, 0], "looking changes nothing");

  const db = fakeDb({ orders: [{ id: "o1", ...order({ price_snapshot: { sandbox: true } }) }] });
  const result = await lc.execute(db.supa, run);
  eq(db.calls.deletes, remove, "every table of the list, in order");
  eq([...db.store], ["pets/p/4.jpg"], "photos of pets stay");
  eq([result.files, result.left, result.lost], [3, [], []], "nothing left, nothing lost");
  ok(lc.KEEP_TABLES.every((t) => db.rows[t].length === 2), "the other tables are untouched");

  const stops = async (options, text) => {
    const d = fakeDb(options);
    await assert.rejects(() => lc.execute(d.supa, run), text);
    eq([d.calls.deletes.length, d.calls.removed.length], [0, 0], `${text}: nothing deleted`);
  };
  await stops({ orders: [{ id: "o1", ...order({}) }] }, /REAL_PURCHASES/);
  await stops({ created: "2027-02-01T12:00:01Z" }, /CASES_AFTER_LIMIT/);
  await stops({ failOn: "profiles" }, /COUNT_FAILED: profiles: 403 \| boom/);
  await stops({ failOn: "notifications", status: 401 }, /KEY_REJECTED/);

  // Files that could not be removed are found again by the next run.
  const half = fakeDb({ files: { fail: true } });
  await assert.rejects(() => lc.execute(half.supa, run), /FILES_FAILED/);
  eq((await lc.inspect(half.supa, run)).files.length, 3, "the files are still found");

  // 6. The script asks before it deletes, and is a dry run without --confirm.
  const script = fs.readFileSync(path.join(root, "server", "scripts", "launch-cleanup.js"), "utf8");
  ok(script.indexOf("if (!confirm)") < script.indexOf("rl.question") && script.indexOf("rl.question") < script.indexOf("await execute("), "asks first");

  console.log(`OK: T1.9HA, ${n} checks`);
})().catch((e) => { console.error(e); process.exit(1); });
