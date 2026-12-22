// Signs release builds with the owner's key, read from Gradle properties so the
// key and its passwords never enter the repo:
//   MARCHA_STORE_FILE, MARCHA_STORE_PASSWORD, MARCHA_KEY_ALIAS, MARCHA_KEY_PASSWORD
// (pass them as ORG_GRADLE_PROJECT_* environment variables; see README.md).
// Without MARCHA_STORE_FILE, release builds keep Expo's debug key.

const MARKER = "MARCHA_STORE_FILE";

const RELEASE_CONFIG = `
        release {
            if (project.hasProperty('MARCHA_STORE_FILE')) {
                storeFile file(MARCHA_STORE_FILE)
                storePassword MARCHA_STORE_PASSWORD
                keyAlias MARCHA_KEY_ALIAS
                keyPassword MARCHA_KEY_PASSWORD
                storeType 'pkcs12'
            }
        }`;

const DEBUG_CONFIG = /(signingConfigs \{\s+debug \{[^}]*\})/;
const RELEASE_TYPE = /(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/;

function addReleaseSigning(gradle) {
  if (gradle.includes(MARKER)) return gradle;
  if (!DEBUG_CONFIG.test(gradle) || !RELEASE_TYPE.test(gradle)) {
    throw new Error(
      "release signing: android/app/build.gradle no longer has the shape this plugin expects; update plugins/release-signing.js",
    );
  }
  return gradle
    .replace(DEBUG_CONFIG, `$1${RELEASE_CONFIG}`)
    .replace(
      RELEASE_TYPE,
      "$1signingConfig project.hasProperty('MARCHA_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
    );
}

function withReleaseSigning(config) {
  const { withAppBuildGradle } = require("expo/config-plugins");
  return withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = addReleaseSigning(mod.modResults.contents);
    return mod;
  });
}

module.exports = withReleaseSigning;
module.exports.addReleaseSigning = addReleaseSigning;
