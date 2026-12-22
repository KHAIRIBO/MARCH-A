const { addReleaseSigning } = require("./release-signing");

// Shape of android/app/build.gradle as `expo prebuild` writes it (SDK 58).
const template = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug
            minifyEnabled enableMinifyInReleaseBuilds
        }
    }
}
`;

function releaseBlock(gradle) {
  return gradle.slice(gradle.indexOf("buildTypes"));
}

test("adds a release signing config read from the MARCHA_* Gradle properties", () => {
  const out = addReleaseSigning(template);
  expect(out).toMatch(/release \{\s+if \(project\.hasProperty\('MARCHA_STORE_FILE'\)\) \{/);
  expect(out).toContain("storeFile file(MARCHA_STORE_FILE)");
  expect(out).toContain("storePassword MARCHA_STORE_PASSWORD");
  expect(out).toContain("keyAlias MARCHA_KEY_ALIAS");
  expect(out).toContain("keyPassword MARCHA_KEY_PASSWORD");
});

test("signs release builds with that key only when MARCHA_STORE_FILE is set", () => {
  const out = releaseBlock(addReleaseSigning(template));
  expect(out).toContain(
    "signingConfig project.hasProperty('MARCHA_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
  );
});

test("keeps debug builds on the debug key", () => {
  const out = releaseBlock(addReleaseSigning(template));
  expect(out).toMatch(/debug \{\s+signingConfig signingConfigs\.debug\s+\}/);
});

test("running it twice gives the same file", () => {
  const once = addReleaseSigning(template);
  expect(addReleaseSigning(once)).toBe(once);
});

test("fails loudly when the generated file no longer has the expected shape", () => {
  expect(() => addReleaseSigning("android {}\n")).toThrow(/release signing/);
});
