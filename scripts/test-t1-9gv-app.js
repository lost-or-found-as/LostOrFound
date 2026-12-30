// scripts/test-t1-9gv-app.js
// T1.9GV: «Mine dyr» in the app: form rules, filling in a lost case, and the wiring of the screens.
//   node .\scripts\test-t1-9gv-app.js
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };
const eq = (a, b, msg) => { assert.deepStrictEqual(a, b, msg); n++; };

const mod = { exports: {} };
new Function("module", "exports", "require", ts.transpileModule(read("src/lib/petForm.ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 } }).outputText)(mod, mod.exports, require);
const f = mod.exports;

const form = { ...f.EMPTY_PET_FORM, name: " Bella ", species: "DOG", chip: "578 098 012 345 678" };
eq(f.petFormError(f.EMPTY_PET_FORM), "pets.err.species", "species first");
eq(f.petFormError({ ...form, name: "  " }), "pets.err.name", "name needed");
eq(f.petFormError({ ...form, chip: "1 2-3" }), "pets.err.chip", "short chip");
eq(f.petFormError({ ...form, species: "BIRD", chip: "1" }), null, "a hidden chip field never blocks");
eq(f.petFormError(form), null, "can be saved");
eq(f.petBody(form).name, "Bella", "trimmed");
eq(f.petBody({ ...form, species: "BIRD" }).chip_number, null, "no chip where the field is hidden");

// The body the app sends is accepted by the server's own rules.
const { normalizePetInput, SPECIES, MAX_PHOTOS } = require("../server/lib/pets");
eq(normalizePetInput(f.petBody(form)).chip_number, "578098012345678", "server takes the form");
eq([...f.PET_SPECIES].sort(), [...SPECIES].sort(), "same species as the server");
eq(f.MAX_PET_PHOTOS, MAX_PHOTOS, "same photo limit as the server");
const kinds = read("src/lib/registerForm.ts");
for (const s of f.PET_SPECIES) eq(f.canHaveChip(s), new RegExp(`\\b${s}: PET_KINDS`).test(kinds), `${s}: chip as in the case form`);

const pet = { id: "p", name: "Bella", species: "DOG", breed: "Border collie", color: "black", secondary_color: "white", temperament: "SHY", description: "Hvit tupp", chip_number: "578098012345678", photos: [] };
eq(f.petBody(f.formFromPet(pet)), { name: "Bella", species: "DOG", breed: "Border collie", color: "black", secondary_color: "white", temperament: "SHY", description: "Hvit tupp", chip_number: "578098012345678" }, "open and save changes nothing");
const draft = f.draftFromPet(pet, ["a", "b", "c", "d"]);
eq(draft, { type: "LOST", category: "PETS", subcategoryKey: "DOG", petName: "Bella", petBreed: "Border collie", petTemperament: "SHY", color: "black", colorSecondary: "white", description: "Hvit tupp", identifierKind: "CHIP_NUMBER", identifierValue: "578098012345678", images: ["a", "b", "c"] }, "case filled in; time and place left open");
eq(f.draftFromPet({ ...pet, chip_number: null }, []).identifierValue, "", "no chip, nothing filled in");
ok(!f.draftHasContent({ type: "LOST", category: "PERSONAL", subcategoryKey: "", images: [], description: "" }), "an untouched draft is replaced without asking");
ok(f.draftHasContent({ subcategoryKey: "KEYS" }) && f.draftHasContent({ images: ["x"] }), "a started case asks first");

const list = read("app/pets.tsx");
const edit = read("app/pet-edit.tsx");
for (const [name, src] of [["pets", list], ["pet-edit", edit]]) ok(src.includes("export default requireAccount(Screen);"), `${name}: needs an account`);
ok(list.includes("draftHasContent(draft) ? setReplaceFor(item) : void startCase(item)"), "asks before replacing a started case");
ok(list.indexOf("const fresh = await fetchPet(pet.id);") < list.indexOf("await reset();") && list.indexOf("await copyPetPhotos(fresh)") < list.indexOf("await reset();"), "the old draft is kept until the pet has been fetched");
ok(edit.includes("else idRef.current = (await createPet(form)).id;"), "a second try does not make the pet twice");
ok(read("app/(tabs)/profile.tsx").includes('router.push("/pets")'), "row in the profile");
ok(read("app/(report)/register.tsx").includes("!isEdit && !!params.fromPet && ("), "notice in the case form");

const locales = ["no", "en", "sv"].map((l) => new Map([...read(`src/i18n/locales/${l}.ts`).matchAll(/^ {2}"(pets\.[^"]+)": "(.*)",$/gm)].map((m) => [m[1], m[2]])));
eq([...locales[1].keys()].sort(), [...locales[0].keys()].sort(), "en has the same texts as no");
eq([...locales[2].keys()].sort(), [...locales[0].keys()].sort(), "sv has the same texts as no");
for (const k of ["pets.missing", "pets.filled.title", "pets.deleteSheet.title"]) for (const l of locales) ok(l.get(k).includes("{{name}}"), `${k}: name`);
const used = new Set([list, edit, read("app/(report)/register.tsx"), read("app/(tabs)/profile.tsx"), read("src/lib/petForm.ts"), read("src/lib/userError.ts")].flatMap((s) => [...s.matchAll(/"(pets\.[A-Za-z.]+)"/g)].map((m) => m[1])));
for (const k of locales[0].keys()) ok(used.has(k), `${k} is used`);
console.log(`T1.9GV app OK (${n} checks)`);
