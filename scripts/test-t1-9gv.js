// scripts/test-t1-9gv.js
// T1.9GV: «Mine dyr» on the server: the real /pets routes against an in-memory database and
// storage, account deletion, data export, migration and privacy policy.
//   node .\scripts\test-t1-9gv.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };
const eq = (a, b, msg) => { assert.deepStrictEqual(a, b, msg); n++; };
const code = (fn) => { try { fn(); return null; } catch (e) { return e.code; } };

// In-memory database (pets, pet_photos) and storage.
const db = { pets: [], pet_photos: [] };
const files = new Map();
let failRemove = false;
let seq = 0;
function from(table) {
  const q = { op: "select", filters: [], head: false };
  const run = () => {
    const hit = db[table].filter((r) => q.filters.every(([k, v]) => r[k] === v));
    if (q.op === "insert") {
      seq += 1;
      const row = { id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`, created_at: new Date(1e12 + seq * 1000).toISOString(), ...q.values };
      db[table].push(row);
      return { data: [row], error: null };
    }
    if (q.op === "update") hit.forEach((r) => Object.assign(r, q.values));
    if (q.op === "delete") {
      db[table] = db[table].filter((r) => !hit.includes(r));
      if (table === "pets") db.pet_photos = db.pet_photos.filter((p) => !hit.some((r) => r.id === p.pet_id));
    }
    if (q.head) return { data: null, count: hit.length, error: null };
    return { data: hit, error: null };
  };
  const shape = (rows) => rows.map((r) => {
    if (table !== "pets") return r;
    const { user_id: _u, ...rest } = r;
    return { ...rest, pet_photos: db.pet_photos.filter((p) => p.pet_id === r.id).map((p) => ({ path: p.path, created_at: p.created_at })) };
  });
  const api = {
    select(_c, o) { q.head = !!o?.head; return api; },
    insert(v) { q.op = "insert"; q.values = v; return api; },
    update(v) { q.op = "update"; q.values = v; return api; },
    delete() { q.op = "delete"; return api; },
    eq(k, v) { q.filters.push([k, v]); return api; },
    order() { return api; },
    async maybeSingle() { const r = run(); return { data: shape(r.data)[0] || null, error: null }; },
    async single() { const r = run(); return { data: shape(r.data)[0], error: null }; },
    then(res, rej) { const r = run(); return Promise.resolve({ ...r, data: r.data && shape(r.data) }).then(res, rej); },
  };
  return api;
}
const storage = { from: () => ({
  createSignedUploadUrl: async (p) => ({ data: { signedUrl: `up:${p}` }, error: null }),
  createSignedUrls: async (ps) => ({ data: ps.map((p) => ({ path: p, signedUrl: `get:${p}` })), error: null }),
  download: async (p) => (files.has(p) ? { data: { arrayBuffer: async () => files.get(p) }, error: null } : { data: null, error: { message: "gone" } }),
  upload: async (p, b) => { files.set(p, b); return { error: null }; },
  list: async (dir) => ({ data: [...files.keys()].filter((k) => k.startsWith(`${dir}/`)).map((k) => ({ name: k.slice(dir.length + 1) })), error: null }),
  remove: async (ps) => { if (failRemove) return { error: { message: "storage down" } }; ps.forEach((p) => files.delete(p)); return { error: null }; },
}) };
const supa = { from, storage };
const stub = (file, exports) => { const id = require.resolve(path.join(root, file)); require.cache[id] = { id, filename: id, loaded: true, exports }; };
stub("server/supabaseClient.js", { supaAdmin: supa });
stub("server/mw/auth.js", { requireUser: (req, res, next) => {
  const id = req.header("x-user");
  if (!id) return res.status(401).json({ error: "Missing bearer token" });
  req.user = { id };
  return next();
} });

const lib = require("../server/lib/pets");
// A minimal router in place of express: the check on GitHub has no server packages installed.
const routes = [];
const router = {};
for (const m of ["get", "post", "patch", "delete"]) router[m] = (pattern, ...handlers) => { routes.push({ method: m.toUpperCase(), parts: pattern.split("/").filter(Boolean), handlers }); };
const Module = require("module");
const realLoad = Module._load;
Module._load = function load(request, ...rest) {
  return request === "express" ? { Router: () => router } : realLoad.call(this, request, ...rest);
};
require("../server/routes/pets");
Module._load = realLoad;

/** Runs the matching route with its middleware and returns { status, body }. */
async function dispatch(method, url, headers, body) {
  const parts = url.split("/").filter(Boolean);
  const route = routes.find((r) => r.method === method && r.parts.length === parts.length && r.parts.every((x, i) => x.startsWith(":") || x === parts[i]));
  assert(route, `route ${method} ${url}`);
  const params = {};
  route.parts.forEach((x, i) => { if (x.startsWith(":")) params[x.slice(1)] = parts[i]; });
  const req = { params, body: body || {}, header: (name) => headers[name.toLowerCase()] };
  let out = null;
  let status = 200;
  const res = { status(c) { status = c; return res; }, json(b) { out = { status, body: JSON.parse(JSON.stringify(b)) }; return res; } };
  for (const handler of route.handlers) {
    let next = false;
    await handler(req, res, () => { next = true; });
    if (!next) break;
  }
  assert(out, `answer ${method} ${url}`);
  return out;
}

// A JPEG with an EXIF segment, and one without.
const exif = Buffer.concat([Buffer.from([0xff, 0xe1, 0x00, 0x0a]), Buffer.from("Exif\0\0GP")]);
const body = Buffer.from([0xff, 0xda, 0x00, 0x02, 1, 2, 3, 0xff, 0xd9]);
const jpegWithExif = Buffer.concat([Buffer.from([0xff, 0xd8]), exif, body]);

(async () => {
  // Input rules
  eq(lib.normalizePetInput({ name: "  Bella ", species: "dog", breed: "", color: "black", temperament: "shy", chip_number: "578 0980-1234" }),
    { name: "Bella", species: "DOG", breed: null, color: "black", secondary_color: null, temperament: "SHY", description: null, chip_number: "57809801234" }, "cleaned");
  eq(lib.normalizePetInput({ breed: "Pudel" }, { partial: true }), { breed: "Pudel" }, "edit touches only what was sent");
  eq(code(() => lib.normalizePetInput({ species: "DOG" })), "INVALID_PET_NAME", "name needed");
  eq(code(() => lib.normalizePetInput({ name: "" }, { partial: true })), "INVALID_PET_NAME", "name cannot be cleared");
  eq(code(() => lib.normalizePetInput({ name: "A", species: "COLLAR" })), "INVALID_PET_SPECIES", "animals only");
  eq(code(() => lib.normalizePetInput({ name: "A", species: "CAT", color: "plaid" })), "INVALID_PET_COLOR", "known colours");
  eq(code(() => lib.normalizePetInput({ name: "A", species: "CAT", temperament: "WILD" })), "INVALID_PET_TEMPERAMENT", "temperament");
  eq(code(() => lib.normalizePetInput({ name: "A", species: "CAT", description: "x".repeat(501) })), "INVALID_PET_DESCRIPTION", "too long is refused, not cut");
  eq(code(() => lib.normalizePetInput({ name: "A", species: "CAT", chip_number: "12" })), "INVALID_IDENTIFIER", "chip like on a case");

  const call = (method, url, { user = "u1", json } = {}) => dispatch(method, url, user ? { "x-user": user } : {}, json);
  const quiet = console.error;
  console.error = () => {};
  try {
    eq((await call("GET", "/", { user: null })).status, 401, "sign-in needed");
    const bella = (await call("POST", "/", { json: { name: "Bella", species: "DOG", chip_number: "578098012345678", user_id: "u2" } })).body.pet;
    const pus = (await call("POST", "/", { json: { name: "Pus", species: "CAT" } })).body.pet;
    eq((await call("GET", "/")).body.pets.map((p) => p.name), ["Bella", "Pus"], "several pets, also with a user_id in the body");
    eq((await call("GET", "/", { user: "u2" })).body.pets, [], "nobody else's pets");

    // Another account can do nothing with the pet
    for (const [m, u, json] of [["GET", ""], ["PATCH", "", { name: "X" }], ["DELETE", ""], ["POST", "/photo-upload", {}], ["POST", "/photos", { path: "x" }], ["POST", "/photos/remove", { path: "x" }]]) {
      eq((await call(m, `/${bella.id}${u}`, { user: "u2", json })).status, 404, `other account: ${m} ${u}`);
    }
    eq((await call("GET", "/not-an-id")).status, 404, "bad id");

    eq((await call("PATCH", `/${bella.id}`, { json: { breed: "Border collie" } })).body.pet.chip_number, "578098012345678", "edit keeps the rest");
    eq((await call("PATCH", `/${bella.id}`, { json: { color: "plaid" } })).body.error, "INVALID_PET_COLOR", "bad edit refused");

    // Photos
    const addPhoto = async (pet, data = jpegWithExif) => {
      const up = await call("POST", `/${pet.id}/photo-upload`, { json: {} });
      if (up.status !== 200) return up;
      files.set(up.body.signedUrl.slice(3), data);
      return { ...(await call("POST", `/${pet.id}/photos`, { json: { path: up.body.path } })), path: up.body.path };
    };
    const first = await addPhoto(bella);
    eq(first.status, 200, "photo saved");
    const stored = files.get(first.path.slice("report-images/".length));
    ok(!Buffer.from(stored).includes("Exif"), "hidden data removed");
    ok(first.body.pet.photos[0].url.startsWith("get:pets/"), "link for the owner");
    eq((await call("POST", `/${bella.id}/photos`, { json: { path: first.path } })).body.pet.photos.length, 1, "saving twice adds one");
    eq((await call("POST", `/${pus.id}/photos`, { json: { path: first.path } })).body.error, "IMAGE_PATH_INVALID", "not another pet's photo");
    eq((await call("POST", `/${bella.id}/photos`, { json: { path: `report-images/pets/${bella.id}/../x.jpg` } })).body.error, "IMAGE_PATH_INVALID", "no path tricks");
    const before = files.size;
    eq((await addPhoto(bella, Buffer.from("not a photo"))).body.error, "IMAGE_INVALID", "only JPEG");
    eq(files.size, before, "the bad file is removed");
    await addPhoto(bella);
    await addPhoto(bella);
    eq((await addPhoto(bella)).body.error, "PET_PHOTO_LIMIT", "three photos");
    eq((await call("POST", `/${bella.id}/photos/remove`, { json: { path: first.path } })).body.pet.photos.length, 2, "photo removed");
    ok(!files.has(first.path.slice("report-images/".length)), "file removed too");

    // Deleting a pet
    files.set(`pets/${bella.id}/unsaved.jpg`, jpegWithExif);
    await addPhoto(pus);
    failRemove = true;
    eq((await call("DELETE", `/${bella.id}`)).status, 500, "storage down: not deleted");
    eq(db.pets.length, 2, "can be tried again");
    failRemove = false;
    eq((await call("DELETE", `/${bella.id}`)).status, 200, "deleted");
    ok([...files.keys()].every((k) => k.startsWith(`pets/${pus.id}/`)) && files.size === 1, "all its files gone, the other pet untouched");

    // Limit
    for (let i = db.pets.length; i < lib.MAX_PETS; i += 1) db.pets.push({ id: `x${i}`, user_id: "u1", name: "N", species: "CAT" });
    eq((await call("POST", "/", { json: { name: "Ny", species: "CAT" } })).body.error, "PET_LIMIT", "misuse limit");
    db.pets = db.pets.filter((p) => !p.id.startsWith("x"));

    // Deleting the account removes the files before the sign-in, and stops if that fails.
    const { deleteAccount } = require("../server/lib/accountDeletion");
    const order = [];
    const accountSupa = { storage, auth: { admin: { deleteUser: async () => { order.push(files.size); return { error: null }; } } }, from: (t) => {
      if (t === "pets") return from("pets");
      const api = { select: () => api, delete: () => api, eq: () => api, is: () => api, then: (r, j) => Promise.resolve({ data: null, error: null }).then(r, j) };
      return api;
    } };
    const deps = { supa: accountSupa, deleteOwnedReport: async () => ({ status: 200 }), log: { log() {}, warn() {}, error() {} } };
    failRemove = true;
    await assert.rejects(deleteAccount("u1", deps), /ACCOUNT_DELETE_FAILED/); n++;
    eq(order, [], "sign-in kept, so it can be tried again");
    failRemove = false;
    await deleteAccount("u1", deps);
    eq(order, [0], "no pet files left when the sign-in goes");
  } finally {
    console.error = quiet;
  }

  // Data export
  const exp = read("server/lib/privacyExport.js");
  ok(exp.includes('["pets", "user_id", []],') && exp.includes('readTable(supa, "pet_photos", "pet_id", petIds, [])'), "export has pets and photos");
  ok(read("server/index.js").includes('app.use("/pets",petRoutes);'), "mounted");

  // Migration
  const mig = read("supabase/migrations/20261230160000_t1_9gv_pets.sql");
  for (const t of ["pets", "pet_photos"]) {
    ok(mig.includes(`create table if not exists public.${t} (`), `${t}: repeatable`);
    ok(mig.includes(`alter table public.${t} enable row level security;`) && mig.includes(`revoke all on table public.${t} from anon, authenticated;`), `${t}: server only`);
  }
  ok(lib.SPECIES.every((s) => mig.includes(`'${s}'`)), "species agree with the database");

  // Privacy policy
  const pno = read("server/legal/privacy.no.html");
  const pen = read("server/legal/privacy.en.html");
  ok(pno.includes("Sist oppdatert 30. desember 2026") && pno.includes("<tr><td>Mine dyr:") && pno.includes("<li>Dyr du har lagt inn i Mine dyr"), "no: privacy");
  ok(pen.includes("Last updated 30 December 2026") && pen.includes("<tr><td>My pets:") && pen.includes("<li>Pets you have added to My pets"), "en: privacy");
  ok(read("src/i18n/locales/en.ts").includes(`"matchDetail.compare.photosLow": "Don't look alike"`), "en: photo comparison text");
  console.log(`T1.9GV server OK (${n} checks)`);
})().catch((e) => { console.error(e); process.exit(1); });
