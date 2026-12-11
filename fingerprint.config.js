// fingerprint.config.js
// T1.9DO fix: on EAS the Android google-services.json comes from the file variable
// GOOGLE_SERVICES_JSON, stored outside the project (../eas-environment-secrets/…). The build
// counts that file in the runtime fingerprint, the computer that starts the build does not, so
// the two fingerprints differ and the build stops. The file is left out of the fingerprint;
// if Firebase settings ever change, make a new native build.
/** @type {import('expo/fingerprint').Config} */
const config = {
  ignorePaths: ["../eas-environment-secrets/**"],
};
module.exports = config;
