// 1) Extracts the recorded clips to 30 fps JPEG sequences.  2) Renders every video frame of
// compose.html in headless Chromium (frame-accurate, no realtime capture).
// Usage: node render.cjs [--from N] [--to N] [--workers 3] [--skip-extract]
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const { ROOT, FFMPEG } = require("./lib.cjs");
const TL = require("./timeline.cjs");

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? Number(args[i + 1]) : def; };
const total = Math.round(TL.DURATION * TL.FPS);
const from = opt("--from", 0), to = opt("--to", total), workers = opt("--workers", 3);
const SEQ_DIR = path.join(ROOT, "build", "seq"), OUT = path.join(ROOT, "build", "render");

function extract() {
  const clips = new Map();
  for (const shot of TL.shots) { clips.set(shot.clip, null); if (shot.phone) clips.set(shot.phone, "scale=728:-2"); }
  for (const [clip, scale] of clips) {
    const dir = path.join(SEQ_DIR, clip);
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    execFileSync(FFMPEG, ["-loglevel", "error", "-i", path.join(ROOT, "clips", `${clip}.mp4`), "-vf", scale ? `fps=30,${scale}` : "fps=30", "-q:v", "2", path.join(dir, "f_%05d.jpg")]);
    console.log(`  extracted ${clip}: ${fs.readdirSync(dir).length} frames`);
  }
}

(async () => {
  if (!args.includes("--skip-extract")) extract();
  const SEQ = Object.fromEntries(fs.readdirSync(SEQ_DIR).map((clip) => [clip, fs.readdirSync(path.join(SEQ_DIR, clip)).length]));
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ args: ["--allow-file-access-from-files", "--disable-gpu"] });
  const started = Date.now();
  let done = 0;
  const list = args.includes("--frames") ? args[args.indexOf("--frames") + 1].split(",").map(Number) : null;
  const chunk = Math.ceil((to - from) / workers);
  await Promise.all(Array.from({ length: workers }, async (_, w) => {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.addInitScript(({ TL, SEQ }) => { window.TIMELINE = TL; window.SEQ = SEQ; }, { TL: JSON.parse(JSON.stringify(TL)), SEQ });
    await page.goto("file:///" + path.join(__dirname, "compose.html").replace(/\\/g, "/"));
    await page.evaluate(() => Promise.all([document.fonts.load("700 56px Rubik", "Français · العربية"), document.fonts.load("800 20px Rubik", "العربية")]).then(() => document.fonts.ready));
    const a = from + w * chunk, b = Math.min(to, a + chunk);
    const mine = list ? list.filter((_, i) => i % workers === w) : Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);
    for (const f of mine) {
      await page.evaluate((frame) => window.render(frame), f);
      await page.screenshot({ path: path.join(OUT, `r_${String(f).padStart(5, "0")}.jpg`), type: "jpeg", quality: 94 });
      if (++done % 150 === 0) console.log(`  ${done}/${list ? list.length : to - from} frames  (${((Date.now() - started) / 1000).toFixed(0)} s)`);
    }
  }));
  await browser.close();
  console.log(`✓ rendered ${done} frames in ${((Date.now() - started) / 1000).toFixed(0)} s`);
})().catch((error) => { console.error(error); process.exit(1); });
