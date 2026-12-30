// src/lib/petForm.ts
// T1.9GV: rules for «Mine dyr»: what a pet form holds, when it can be saved, and how a pet fills in
// a lost case. Pure (types only), so it is tested without the app.
import type { ReportDraft } from "../contexts/ReportDraftContext";
import type { TranslationKey } from "../i18n/locales/en";

export const PET_SPECIES = ["DOG", "CAT", "BIRD", "RABBIT", "SMALL_PET", "REPTILE", "HORSE", "OTHER_PET"] as const;
export type PetSpecies = (typeof PET_SPECIES)[number];
export const MAX_PET_PHOTOS = 3; // same as a case
export const PET_LIMITS = { name: 40, breed: 60, description: 500, chip: 40 } as const;

export type PetPhoto = { path: string; url: string | null };
export type Pet = {
  id: string;
  name: string;
  species: PetSpecies;
  breed: string | null;
  color: string | null;
  secondary_color: string | null;
  temperament: "SHY" | "CALM" | null;
  description: string | null;
  chip_number: string | null;
  photos: PetPhoto[];
};

export type PetForm = {
  name: string;
  species: PetSpecies | "";
  breed: string;
  color: string;
  secondaryColor: string;
  temperament: "SHY" | "CALM" | "";
  description: string;
  chip: string;
};

export const EMPTY_PET_FORM: PetForm = { name: "", species: "", breed: "", color: "", secondaryColor: "", temperament: "", description: "", chip: "" };

/** The animals whose cases offer a chip number (the same list as in registerForm.ts). */
const CHIPPED: readonly string[] = ["DOG", "CAT", "RABBIT", "HORSE", "OTHER_PET"];
export const canHaveChip = (species: string): boolean => CHIPPED.includes(species);

export function formFromPet(pet: Pet): PetForm {
  return {
    name: pet.name,
    species: pet.species,
    breed: pet.breed || "",
    color: pet.color || "",
    secondaryColor: pet.secondary_color || "",
    temperament: pet.temperament || "",
    description: pet.description || "",
    chip: pet.chip_number || "",
  };
}

/** The first thing to fix before the pet can be saved, or null. */
export function petFormError(form: PetForm): TranslationKey | null {
  if (!form.species) return "pets.err.species";
  if (!form.name.trim()) return "pets.err.name";
  if (canHaveChip(form.species) && form.chip.trim() && form.chip.replace(/[^0-9A-Za-zÆØÅÄÖÜæøåäöü]/g, "").length < 4) return "pets.err.chip";
  return null;
}

/** The body sent to the server. */
export function petBody(form: PetForm) {
  return {
    name: form.name.trim(),
    species: form.species,
    breed: form.breed.trim() || null,
    color: form.color || null,
    secondary_color: form.secondaryColor || null,
    temperament: form.temperament || null,
    description: form.description.trim() || null,
    chip_number: (canHaveChip(form.species) && form.chip.trim()) || null,
  };
}

/** True when a case is already started in the form, so it is not replaced without asking. */
export function draftHasContent(draft: ReportDraft): boolean {
  return !!draft.subcategoryKey || (draft.images ?? []).length > 0 || !!String(draft.description || "").trim();
}

/** The fields of a lost case, filled in from the pet. Time and place are left for the owner. */
export function draftFromPet(pet: Pet, images: string[]): Partial<ReportDraft> {
  const chip = canHaveChip(pet.species) ? pet.chip_number : null;
  return {
    type: "LOST",
    category: "PETS",
    subcategoryKey: pet.species,
    petName: pet.name,
    petBreed: pet.breed || "",
    petTemperament: pet.temperament || "",
    color: pet.color || "",
    colorSecondary: pet.secondary_color || "",
    description: pet.description || "",
    ...(chip ? { identifierKind: "CHIP_NUMBER" as const, identifierValue: chip } : { identifierKind: undefined, identifierValue: "" }),
    images: images.slice(0, MAX_PET_PHOTOS),
  };
}
