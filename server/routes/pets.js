"use strict";
// T1.9GV: «Mine dyr» (signed-in accounts, not guests). Everything is for the owner only.
//   GET    /pets                    all my pets with photo links
//   POST   /pets                    { name, species, breed?, color?, secondary_color?, temperament?, description?, chip_number? }
//   GET    /pets/:id                one pet
//   PATCH  /pets/:id                the fields to change
//   DELETE /pets/:id                the pet and its photos (cases made from it are kept)
//   POST   /pets/:id/photo-upload   a signed link to upload one JPEG
//   POST   /pets/:id/photos         { path } saves an uploaded photo
//   POST   /pets/:id/photos/remove  { path }
const express = require("express");
const { randomUUID } = require("crypto");
const { supaAdmin } = require("../supabaseClient");
const { requireUser } = require("../mw/auth");
const { stripJpegMetadata } = require("../lib/jpegMetadata");
const pets = require("../lib/pets");

const router = express.Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLUMNS = "id,name,species,breed,color,secondary_color,temperament,description,chip_number,created_at,updated_at,pet_photos(path,created_at)";
const URL_TTL_SECONDS = 60 * 60;

const fail = (res, status, code) => res.status(status).json({ error: code });

function failure(res, e, code) {
  if (/^INVALID_/.test(String(e?.code || ""))) return fail(res, 400, e.code);
  // Never the request body: it can hold the chip number.
  console.error(`[pets] ${code}`, e?.message ?? e);
  return fail(res, 500, code);
}

const store = () => supaAdmin.storage.from(pets.bucketName());

async function ownPet(req) {
  const id = String(req.params.id || "").toLowerCase();
  if (!UUID_RE.test(id)) return null;
  const { data, error } = await supaAdmin.from("pets").select(COLUMNS).eq("id", id).eq("user_id", req.user.id).maybeSingle();
  if (error) throw error;
  return data || null;
}

/** The pets as the app gets them: photos oldest first, each with a link that lasts an hour. */
async function present(rows) {
  const objectPaths = new Map();
  for (const row of rows) {
    for (const p of row.pet_photos || []) {
      const objectPath = pets.petObjectPath(p.path, row.id);
      if (objectPath) objectPaths.set(p.path, objectPath);
    }
  }
  const urls = new Map();
  if (objectPaths.size) {
    const { data, error } = await store().createSignedUrls([...objectPaths.values()], URL_TTL_SECONDS);
    // Without links the pets are still shown, only without photos.
    if (error) console.warn("[pets] photo links failed", error.message);
    for (const s of data || []) if (s?.signedUrl && !s.error) urls.set(s.path, s.signedUrl);
  }
  return rows.map(({ pet_photos: photos, ...pet }) => ({
    ...pet,
    photos: (photos || [])
      .slice()
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .map((p) => ({ path: p.path, url: urls.get(objectPaths.get(p.path)) || null })),
  }));
}

router.get("/", requireUser, async (req, res) => {
  try {
    const { data, error } = await supaAdmin.from("pets").select(COLUMNS).eq("user_id", req.user.id).order("created_at", { ascending: true });
    if (error) throw error;
    return res.json({ pets: await present(data || []) });
  } catch (e) { return failure(res, e, "PETS_LOAD_FAILED"); }
});

router.post("/", requireUser, async (req, res) => {
  try {
    const values = pets.normalizePetInput(req.body);
    const { count, error: countError } = await supaAdmin.from("pets").select("id", { count: "exact", head: true }).eq("user_id", req.user.id);
    if (countError) throw countError;
    if (Number(count || 0) >= pets.MAX_PETS) return fail(res, 409, "PET_LIMIT");
    const { data, error } = await supaAdmin.from("pets").insert({ ...values, user_id: req.user.id }).select(COLUMNS).single();
    if (error) throw error;
    return res.status(201).json({ pet: (await present([data]))[0] });
  } catch (e) { return failure(res, e, "PET_SAVE_FAILED"); }
});

router.get("/:id", requireUser, async (req, res) => {
  try {
    const pet = await ownPet(req);
    if (!pet) return fail(res, 404, "PET_NOT_FOUND");
    return res.json({ pet: (await present([pet]))[0] });
  } catch (e) { return failure(res, e, "PETS_LOAD_FAILED"); }
});

router.patch("/:id", requireUser, async (req, res) => {
  try {
    const pet = await ownPet(req);
    if (!pet) return fail(res, 404, "PET_NOT_FOUND");
    const values = pets.normalizePetInput(req.body, { partial: true });
    const { data, error } = await supaAdmin.from("pets")
      .update({ ...values, updated_at: new Date().toISOString() })
      .eq("id", pet.id).eq("user_id", req.user.id).select(COLUMNS).single();
    if (error) throw error;
    return res.json({ pet: (await present([data]))[0] });
  } catch (e) { return failure(res, e, "PET_SAVE_FAILED"); }
});

router.delete("/:id", requireUser, async (req, res) => {
  try {
    const pet = await ownPet(req);
    if (!pet) return fail(res, 404, "PET_NOT_FOUND");
    // Files first: if that fails the pet is still there and can be deleted again.
    await pets.removePetFiles(supaAdmin, pet.id);
    const { error } = await supaAdmin.from("pets").delete().eq("id", pet.id).eq("user_id", req.user.id);
    if (error) throw error;
    return res.json({ ok: true });
  } catch (e) { return failure(res, e, "PET_DELETE_FAILED"); }
});

router.post("/:id/photo-upload", requireUser, async (req, res) => {
  try {
    const pet = await ownPet(req);
    if (!pet) return fail(res, 404, "PET_NOT_FOUND");
    if ((pet.pet_photos || []).length >= pets.MAX_PHOTOS) return fail(res, 409, "PET_PHOTO_LIMIT");
    const objectPath = `pets/${pet.id}/${randomUUID()}.jpg`;
    const { data, error } = await store().createSignedUploadUrl(objectPath);
    if (error) throw error;
    return res.json({ path: `${pets.bucketName()}/${objectPath}`, signedUrl: data.signedUrl });
  } catch (e) { return failure(res, e, "PET_PHOTO_FAILED"); }
});

router.post("/:id/photos", requireUser, async (req, res) => {
  try {
    const pet = await ownPet(req);
    if (!pet) return fail(res, 404, "PET_NOT_FOUND");
    const path = String(req.body?.path || "");
    const objectPath = pets.petObjectPath(path, pet.id);
    if (!objectPath) return fail(res, 400, "IMAGE_PATH_INVALID");
    const saved = (pet.pet_photos || []).some((p) => p.path === path);
    if (!saved) {
      if ((pet.pet_photos || []).length >= pets.MAX_PHOTOS) return fail(res, 409, "PET_PHOTO_LIMIT");
      const { data: blob, error: downloadError } = await store().download(objectPath);
      if (downloadError || !blob) return fail(res, 404, "IMAGE_NOT_FOUND");
      const original = Buffer.from(await blob.arrayBuffer());
      const { buffer, removed, isJpeg } = stripJpegMetadata(original);
      if (!isJpeg || original.length > pets.MAX_PHOTO_BYTES) {
        await store().remove([objectPath]);
        return fail(res, 400, "IMAGE_INVALID");
      }
      // Position and other hidden data are removed before the photo is saved on the pet.
      if (removed > 0) {
        const { error: uploadError } = await store().upload(objectPath, buffer, { contentType: "image/jpeg", upsert: true });
        if (uploadError) throw uploadError;
      }
      const { error } = await supaAdmin.from("pet_photos").insert({ pet_id: pet.id, path });
      if (error && error.code !== "23505") throw error;
    }
    return res.json({ pet: (await present([await ownPet(req)]))[0] });
  } catch (e) { return failure(res, e, "PET_PHOTO_FAILED"); }
});

router.post("/:id/photos/remove", requireUser, async (req, res) => {
  try {
    const pet = await ownPet(req);
    if (!pet) return fail(res, 404, "PET_NOT_FOUND");
    const path = String(req.body?.path || "");
    const objectPath = pets.petObjectPath(path, pet.id);
    if (!objectPath) return fail(res, 400, "IMAGE_PATH_INVALID");
    const { error: fileError } = await store().remove([objectPath]);
    if (fileError) throw fileError;
    const { error } = await supaAdmin.from("pet_photos").delete().eq("pet_id", pet.id).eq("path", path);
    if (error) throw error;
    return res.json({ pet: (await present([await ownPet(req)]))[0] });
  } catch (e) { return failure(res, e, "PET_PHOTO_FAILED"); }
});

module.exports = router;
