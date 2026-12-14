// scripts/test-t1-9eo.js
// T1.9EO (tester 14.12, iPhone): on «Jeg har sett den» and «Meld observasjon» the pin could not be
// tapped or dragged inside the scrolling page. The page shows a preview; the place is chosen on a
// full-screen map (MapPickerModal) with tap, drag, address search and «Min posisjon».
//   node .\scripts\test-t1-9eo.js
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n += 1; };

const modal = read("src/ui/MapPickerModal.tsx");
ok(/<Modal visible=\{visible\} animationType="slide" presentationStyle="fullScreen"/.test(modal), "full-screen modal");
ok(/onPress=\{\(e\) => setPoint\(e\.nativeEvent\.coordinate\)\}/.test(modal) && /draggable onDragEnd=\{\(e\) => setPoint\(e\.nativeEvent\.coordinate\)\}/.test(modal), "tap and drag move the pin");
ok(/<AddressSearch near=\{point\}/.test(modal) && /requestForegroundPermissionsAsync/.test(modal), "address search and my location");
ok(/onPress=\{\(\) => onPick\(point\)\}/.test(modal) && /onPress=\{onClose\}/.test(modal), "use this place, or close without change");
ok(/reverseGeocodeToLabel\(point\.latitude, point\.longitude/.test(modal), "address under the pin");
ok(/provider=\{Platform\.OS === "android" \? PROVIDER_GOOGLE : undefined\}/.test(modal) && /mapType=\{APP_MAP_TYPE\}/.test(modal), "same map as elsewhere");
for (const f of ["app/observation-create.tsx", "app/sighting-add.tsx"]) {
  const s = read(f);
  ok(/pointerEvents="none"/.test(s) && /scrollEnabled=\{false\}/.test(s) && /zoomEnabled=\{false\}/.test(s), `${f}: preview takes no touch`);
  ok(/label=\{t\("mapPicker\.open"\)\}/.test(s) && /<MapPickerModal/.test(s) && /setPickerOpen\(false\);/.test(s), `${f}: opens and closes the picker`);
}
const no = read("src/i18n/locales/no.ts"), en = read("src/i18n/locales/en.ts");
for (const k of ["mapPicker.open", "mapPicker.hint", "mapPicker.use", "mapPicker.myLocation", "mapPicker.close"]) ok(no.includes(`"${k}":`) && en.includes(`"${k}":`), `${k} in both languages`);

console.log(`T1_9EO_OK: ${n} checks passed`);
