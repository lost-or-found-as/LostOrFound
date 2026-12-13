// scripts/test-t1-9em.js
// T1.9EM (Android tester 13.12): Android 15 draws apps edge to edge. The keyboard no longer shrinks
// the window, so chat composers are lifted with padding on both platforms, and the tab bar grows by
// the bottom inset so Samsung's system buttons do not cover the tabs.
//   node .\scripts\test-t1-9em.js
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n += 1; };

for (const f of ["app/chat/[matchId].tsx", "app/observation-chat/[id].tsx", "app/tag-thread.tsx", "src/ui/kit/BottomSheet.tsx"]) {
  const s = read(f);
  ok(/<KeyboardAvoidingView[^>]*behavior="padding"/.test(s) && !/android: undefined|"padding" : undefined/.test(s), `${f}: keyboard lifts the composer on Android too`);
}
const tabs = read("app/(tabs)/_layout.tsx");
ok(/const insets = useSafeAreaInsets\(\);/.test(tabs), "tab layout reads the safe area");
ok(/Platform\.OS === "android" \? \[styles\.bar, \{ height: 70 \+ insets\.bottom, paddingBottom: 10 \+ insets\.bottom \}\] : styles\.bar/.test(tabs), "Android tab bar grows by the bottom inset; iPhone unchanged");

console.log(`T1_9EM_OK: ${n} checks passed`);
