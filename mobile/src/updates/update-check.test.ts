import { parseLatest, pickApk, updateStatus, type LatestRelease } from "./update-check";

const sha = "a".repeat(64);
const latest: LatestRelease = {
  versionCode: 3,
  versionName: "1.1.0",
  minVersionCode: 2,
  notes: "Mise à jour depuis l'app.",
  apks: {
    "arm64-v8a": { url: "https://x.supabase.co/storage/v1/object/public/app/releases/a.apk", sha256: sha, sizeBytes: 27_000_000 },
    "armeabi-v7a": { url: "https://x.supabase.co/storage/v1/object/public/app/releases/b.apk", sha256: "b".repeat(64), sizeBytes: 26_000_000 },
  },
};

describe("updateStatus", () => {
  it("offers nothing when the installed version is the newest", () => {
    expect(updateStatus(3, latest)).toBe("none");
    expect(updateStatus(4, latest)).toBe("none");
  });

  it("offers the update, and forces it only below the minimum version", () => {
    expect(updateStatus(2, latest)).toBe("available");
    expect(updateStatus(1, latest)).toBe("required");
    expect(updateStatus(1, { ...latest, minVersionCode: null })).toBe("available");
  });

  it("offers nothing when the installed version or the release is unknown", () => {
    expect(updateStatus(null, latest)).toBe("none");
    expect(updateStatus(2, null)).toBe("none");
  });
});

describe("pickApk", () => {
  it("takes the 64-bit APK when the phone supports it, otherwise the 32-bit one", () => {
    expect(pickApk(latest, ["arm64-v8a", "armeabi-v7a", "armeabi"])?.sha256).toBe(sha);
    expect(pickApk(latest, ["armeabi-v7a", "armeabi"])?.sha256).toBe("b".repeat(64));
  });

  it("gives nothing for a phone that runs neither", () => {
    expect(pickApk(latest, ["x86_64"])).toBeNull();
    expect(pickApk({ ...latest, apks: { "armeabi-v7a": latest.apks["armeabi-v7a"] } }, ["arm64-v8a"])).toBeNull();
  });
});

describe("parseLatest", () => {
  it("keeps a well-formed answer", () => {
    expect(parseLatest(JSON.parse(JSON.stringify(latest)))).toEqual(latest);
  });

  it("rejects answers that are not https, have a bad fingerprint or no version", () => {
    const http = { ...latest, apks: { "arm64-v8a": { ...latest.apks["arm64-v8a"], url: "http://evil.test/a.apk" } } };
    const badSha = { ...latest, apks: { "arm64-v8a": { ...latest.apks["arm64-v8a"], sha256: "nope" } } };
    expect(parseLatest(http)).toBeNull();
    expect(parseLatest(badSha)).toBeNull();
    expect(parseLatest({ ...latest, versionCode: "3" })).toBeNull();
    expect(parseLatest(null)).toBeNull();
  });
});
