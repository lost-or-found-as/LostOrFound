// src/lib/pets.ts
// T1.9GV: «Mine dyr»: the owner's pets on the server, and their photos.
import { File, Paths } from "expo-file-system";
import { API_BASE_URL } from "./config";
import { putImage } from "./images";
import type { Pet, PetForm } from "./petForm";
import { petBody } from "./petForm";
import { supabase } from "./supabase";
import { codedError } from "./userError";

async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  if (!token) throw codedError("AUTH_REQUIRED");
  const r = await fetch(`${API_BASE_URL}/pets${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(codedError(String(j?.error || `HTTP_${r.status}`)), { status: r.status });
  return j as T;
}

const at = (id: string) => `/${encodeURIComponent(id)}`;

export async function fetchPets(): Promise<Pet[]> {
  return (await request<{ pets: Pet[] }>("")).pets;
}

export async function fetchPet(id: string): Promise<Pet> {
  return (await request<{ pet: Pet }>(at(id))).pet;
}

export async function createPet(form: PetForm): Promise<Pet> {
  return (await request<{ pet: Pet }>("", "POST", petBody(form))).pet;
}

export async function updatePet(id: string, form: PetForm): Promise<Pet> {
  return (await request<{ pet: Pet }>(at(id), "PATCH", petBody(form))).pet;
}

export async function deletePet(id: string): Promise<void> {
  await request(at(id), "DELETE");
}

/** Uploads one photo (already a JPEG from the camera or the album) and saves it on the pet. */
export async function addPetPhoto(id: string, localUri: string): Promise<Pet> {
  const upload = await request<{ path: string; signedUrl: string }>(`${at(id)}/photo-upload`, "POST", {});
  await putImage(upload.signedUrl, localUri);
  return (await request<{ pet: Pet }>(`${at(id)}/photos`, "POST", { path: upload.path })).pet;
}

export async function removePetPhoto(id: string, path: string): Promise<Pet> {
  return (await request<{ pet: Pet }>(`${at(id)}/photos/remove`, "POST", { path })).pet;
}

/**
 * Copies the pet's photos to the phone, so they go into the case like photos just taken: the owner
 * can remove them, and the case does not depend on the pet afterwards. A photo that cannot be
 * fetched is left out; the caller compares the count.
 */
export async function copyPetPhotos(pet: Pet): Promise<string[]> {
  const stamp = Date.now();
  const copies = await Promise.all(
    pet.photos.map(async (photo, i) => {
      if (!photo.url) return null;
      try {
        const file = await File.downloadFileAsync(photo.url, new File(Paths.cache, `lof-pet-${stamp}-${i}.jpg`));
        return file.uri;
      } catch {
        return null;
      }
    }),
  );
  return copies.filter((uri): uri is string => !!uri);
}
