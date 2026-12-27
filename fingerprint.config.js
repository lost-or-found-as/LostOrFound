// fingerprint.config.js
// T1.9DO fix: on EAS the Android google-services.json comes from the file variable
// GOOGLE_SERVICES_JSON, stored outside the project (../eas-environment-secrets/…). The build
// counts that file in the runtime fingerprint, the computer that starts the build does not, so
// the two fingerprints differ and the build stops. The file is left out of the fingerprint;
// if Firebase settings ever change, make a new native build.
// T1.9GC: the app version counts in the fingerprint. The default ("balanced") skips it, so a new
// version with only JS changes would share the runtime of the previous store build, and an OTA
// made for 1.0.1 would also reach the 1.0.0 build under review. With the version counted, every
// version has its own runtime and its OTAs reach only builds of that version.
const { DEFAULT_SOURCE_SKIPS, SourceSkips } = require("expo/fingerprint");

/** @type {import('expo/fingerprint').Config} */
const config = {
  ignorePaths: ["../eas-environment-secrets/**"],
  sourceSkips: DEFAULT_SOURCE_SKIPS & ~SourceSkips.ExpoConfigVersions,
};
module.exports = config;
