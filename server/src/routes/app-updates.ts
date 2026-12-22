import { Router } from "express";
import { APP_BUCKET, MANIFEST_PATH, cachedLatest, latestRelease, parseManifest, type LatestRelease } from "../app-updates.js";
import { supabase } from "../database.js";
import { HttpError } from "../http.js";

// Public: tells the Android wallet app which version is the newest and where its APKs are.
const router = Router();
const storage = supabase.storage.from(APP_BUCKET);

const loadLatest = cachedLatest<LatestRelease | null>(async () => {
  const { data, error } = await storage.download(MANIFEST_PATH);
  // No bucket or no latest.json yet: nothing has been published.
  if (error || !data) return null;
  const manifest = parseManifest(JSON.parse(await data.text()));
  return latestRelease(manifest, (path) => storage.getPublicUrl(path).data.publicUrl);
}, 60_000);

router.get("/latest", async (_request, response) => {
  const release = await loadLatest();
  if (!release) throw new HttpError(404, "NO_RELEASE", "Aucune version de l’application n’est publiée.");
  response.set("Cache-Control", "public, max-age=60");
  response.json(release);
});

export default router;
