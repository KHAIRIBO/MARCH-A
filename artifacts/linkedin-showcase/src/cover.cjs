// Cover images: pulls real app frames from the recorded clips, then renders each cover design with Playwright.
// Usage: node cover.cjs                 render every design into cover-options/
//        node cover.cjs bento light    render only these designs
//        node cover.cjs --main bento   also copy that design to LinkedIn_Post/MARCHA_LinkedIn_Cover.jpg
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const CLIPS = path.join(ROOT, "clips");
const FRAMES_DIR = path.join(ROOT, "build", "cover");
const OPTIONS_DIR = path.join(ROOT, "cover-options");
const POST_DIR = path.join(ROOT, "LinkedIn_Post");

// name -> [clip, second]. Every image on the covers is one of these real recordings.
const FRAMES = {
  store: ["catalog2", 12],      // "Tous les produits" grid
  product: ["product2", 4],     // carrot product page
  arabic: ["arabic", 7.5],      // Arabic storefront, categories
  tillqr: ["pay-till", 7],      // till showing the 12 DT QR code
  tillok: ["pay-till", 19.8],   // till: payment accepted
  phone: ["pay-phone", 18],     // phone: payment succeeded
  finance: ["admin-finance", 4],
  dash: ["admin-dash", 1],
  wallet: ["account", 22],
  label: ["admin-labels", 1.5],
};

const DESIGNS = { bento: "A-bento", light: "B-light", keynote: "C-keynote", avatar: "D-avatar" };
const MAIN = "keynote"; // the design copied to LinkedIn_Post/MARCHA_LinkedIn_Cover.jpg by finish.cjs (the user chose C)

function extractFrames() {
  fs.mkdirSync(FRAMES_DIR, { recursive: true });
  const ffmpeg = process.env.FFMPEG || "ffmpeg";
  for (const [name, [clip, second]] of Object.entries(FRAMES)) {
    const file = path.join(FRAMES_DIR, `${name}.png`);
    if (fs.existsSync(file)) continue;
    execFileSync(ffmpeg, ["-v", "error", "-y", "-ss", String(second), "-i", path.join(CLIPS, `${clip}.mp4`), "-frames:v", "1", file]);
  }
}

async function render(names, main) {
  extractFrames();
  if (names.includes("avatar")) await require("./avatar.cjs").prepareAvatar();
  fs.mkdirSync(OPTIONS_DIR, { recursive: true });
  const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  for (const name of names) {
    await page.goto("file:///" + path.join(__dirname, `cover-${name}.html`).replace(/\\/g, "/"));
    await page.evaluate(async () => {
      const fonts = ["800 150px Rubik", "700 40px Rubik", "800 24px 'Nunito Sans'", "700 40px 'Nunito Sans'", "700 30px 'Noto Sans Arabic'"];
      await Promise.all(fonts.map((f) => document.fonts.load(f, "Shop Pay Manage J'ai codé Démo à العربية")));
      await document.fonts.ready;
      await Promise.all([...document.images].map((img) => img.decode().catch(() => {})));
    });
    const missing = await page.evaluate(() => [...document.images].filter((img) => !img.naturalWidth).map((img) => img.getAttribute("src")));
    if (missing.length) throw new Error(`cover-${name}: images not found: ${missing.join(", ")}`);
    const file = path.join(OPTIONS_DIR, `${DESIGNS[name]}.jpg`);
    await page.screenshot({ path: file, type: "jpeg", quality: 92 });
    console.log(`✓ cover-options/${DESIGNS[name]}.jpg`);
  }
  await browser.close();
  if (main) {
    fs.mkdirSync(POST_DIR, { recursive: true });
    fs.copyFileSync(path.join(OPTIONS_DIR, `${DESIGNS[main]}.jpg`), path.join(POST_DIR, "MARCHA_LinkedIn_Cover.jpg"));
    console.log(`✓ LinkedIn_Post/MARCHA_LinkedIn_Cover.jpg = ${DESIGNS[main]}`);
  }
}

module.exports = { render, extractFrames, DESIGNS, MAIN };

if (require.main === module) {
  const args = process.argv.slice(2);
  const mainAt = args.indexOf("--main");
  const main = mainAt >= 0 ? args[mainAt + 1] : null;
  if (main && !DESIGNS[main]) throw new Error(`Unknown design "${main}". Use one of: ${Object.keys(DESIGNS).join(", ")}`);
  const picked = args.filter((a, i) => DESIGNS[a] && (mainAt < 0 || i !== mainAt + 1));
  const list = picked.length ? picked : Object.keys(DESIGNS);
  if (main && !list.includes(main)) list.push(main);
  render(list, main).catch((error) => { console.error(error); process.exit(1); });
}
