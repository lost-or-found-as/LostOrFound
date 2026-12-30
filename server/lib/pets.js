"use strict";
// T1.9GV: «Mine dyr»: input checks, photo paths and file clean-up for pets registered in advance.
// Only the owner sees a pet. Its photos are not sent to the photo check here; that happens when
// they become part of a case (the app uploads them to the case like any other photo).
const { ANIMAL_KEYS } = require("./reportPet");
const { COLOR_KEYS, LEGACY_COLOR_KEYS } = require("./colorKeys");
const { normalizeIdentifier } = require("./reportIdentifier");

const SPECIES = Object.freeze([...ANIMAL_KEYS].filter((k) => k !== "CUSTOM"));
const TEMPERAMENTS = Object.freeze(["SHY", "CALM"]);
const MAX_PETS = 50; // only stops misuse
const MAX_PHOTOS = 3; // same as a case
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const LIMITS = Object.freeze({ name: 40, breed: 60, description: 500 });
const FILE_RE = /^[0-9a-f-]{36}\.jpg$/;

function codedError(code) {
  return Object.assign(new Error(code), { code });
}

function text(value, max, code, { multiline = false } = {}) {
  const raw = String(value ?? "");
  const t = (multiline ? raw.replace(/\r\n?/g, "\n") : raw.replace(/\s+/g, " ")).trim();
  if (!t) return null;
  // Counted as characters, like char_length in the database.
  if ([...t].length > max) throw codedError(code);
  return t;
}

function color(value) {
  if (value == null || value === "") return null;
  const raw = String(value).trim().toLowerCase();
  const key = LEGACY_COLOR_KEYS[raw] || raw;
  if (!COLOR_KEYS.includes(key)) throw codedError("INVALID_PET_COLOR");
  return key;
}

/**
 * The columns to store. With partial = true only the fields that were sent are returned.
 * Throws a coded error (INVALID_PET_*, INVALID_IDENTIFIER) for bad input.
 */
function normalizePetInput(input, { partial = false } = {}) {
  const body = input && typeof input === "object" ? input : {};
  const has = (k) => !partial || Object.prototype.hasOwnProperty.call(body, k);
  const out = {};
  if (has("name")) {
    out.name = text(body.name, LIMITS.name, "INVALID_PET_NAME");
    if (!out.name) throw codedError("INVALID_PET_NAME");
  }
  if (has("species")) {
    out.species = String(body.species || "").trim().toUpperCase();
    if (!SPECIES.includes(out.species)) throw codedError("INVALID_PET_SPECIES");
  }
  if (has("breed")) out.breed = text(body.breed, LIMITS.breed, "INVALID_PET_BREED");
  if (has("color")) out.color = color(body.color);
  if (has("secondary_color")) out.secondary_color = color(body.secondary_color);
  if (has("temperament")) {
    out.temperament = body.temperament ? String(body.temperament).trim().toUpperCase() : null;
    if (out.temperament && !TEMPERAMENTS.includes(out.temperament)) throw codedError("INVALID_PET_TEMPERAMENT");
  }
  if (has("description")) out.description = text(body.description, LIMITS.description, "INVALID_PET_DESCRIPTION", { multiline: true });
  if (has("chip_number")) {
    // Same rules as the private identifier on a case, so the number can be copied as it is.
    out.chip_number = normalizeIdentifier(body.chip_number ? { kind: "CHIP_NUMBER", value: body.chip_number } : null)?.value ?? null;
  }
  return out;
}

const bucketName = (env = process.env) => env.BUCKET_REPORT_IMAGES || "report-images";

/** "report-images/pets/<petId>/<uuid>.jpg" -> "pets/<petId>/<uuid>.jpg" for this pet, else null. */
function petObjectPath(path, petId, env = process.env) {
  const prefix = `${bucketName(env)}/pets/${petId}/`;
  const value = String(path || "");
  if (!petId || !value.startsWith(prefix) || !FILE_RE.test(value.slice(prefix.length))) return null;
  return value.slice(bucketName(env).length + 1);
}

/** Deletes every stored file of a pet, also uploads that were never saved. Throws on failure. */
async function removePetFiles(supa, petId, env = process.env) {
  const folder = `pets/${petId}`;
  const store = supa.storage.from(bucketName(env));
  for (let round = 0; round < 20; round += 1) {
    const { data, error } = await store.list(folder, { limit: 100 });
    if (error) throw error;
    const names = (data || []).map((f) => f?.name).filter(Boolean);
    if (!names.length) return;
    const { error: removeError } = await store.remove(names.map((n) => `${folder}/${n}`));
    if (removeError) throw removeError;
  }
  throw codedError("PET_FILES_NOT_REMOVED");
}

/** Before an account is deleted: removes the files of all its pets (the rows go with the sign-in). */
async function removeFilesOfUser(supa, userId, env = process.env) {
  const { data, error } = await supa.from("pets").select("id").eq("user_id", userId);
  if (error) throw error;
  for (const pet of data || []) await removePetFiles(supa, pet.id, env);
  return (data || []).length;
}

module.exports = {
  SPECIES, TEMPERAMENTS, MAX_PETS, MAX_PHOTOS, MAX_PHOTO_BYTES, LIMITS,
  normalizePetInput, bucketName, petObjectPath, removePetFiles, removeFilesOfUser,
};
