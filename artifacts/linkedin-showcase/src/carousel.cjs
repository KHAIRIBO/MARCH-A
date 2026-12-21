// Carousel in French, in two versions, both from carousel.html:
//  - LinkedIn: each slide rendered at 2x (2160 px), the JPEGs put as they are into one PDF of square pages.
//  - Email/WhatsApp: the same slides, with notes saying the video is attached, and the 90 s MP4 stored inside the PDF
//    as an attachment. Adobe Acrobat Reader and Firefox list it and open it; LinkedIn would ignore it, so this copy
//    stays out of LinkedIn_Post/.
// Usage: node carousel.cjs
const { chromium } = require("playwright");
const { PDFDocument, PDFName, AFRelationship } = require("pdf-lib");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { extractFrames } = require("./cover.cjs");

const ROOT = path.join(__dirname, "..");
const SIZE = 1080;
const TITLE = "MARCHA : le projet et la technique";
const VIDEO = path.join(ROOT, "LinkedIn_Post", "MARCHA_LinkedIn_Showcase.mp4");
const VIDEO_NAME = "MARCHA_Demo_90s.mp4";
const VERSIONS = {
  linkedin: { slides: path.join(ROOT, "build", "carousel"), pdf: path.join(ROOT, "LinkedIn_Post", "Carousel", "MARCHA_Carrousel.pdf") },
  email: { slides: path.join(ROOT, "build", "carousel", "email"), pdf: path.join(ROOT, "Email_WhatsApp", "MARCHA_Presentation_avec_video.pdf") },
};
const rel = (file) => path.relative(ROOT, file).replace(/\\/g, "/");

async function renderSlides(browser, version, dir) {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(__dirname, "carousel.html")).href);
  await page.evaluate(async (email) => {
    document.body.classList.toggle("email", email);
    const fonts = ["800 76px Rubik", "700 32px Rubik", "700 34px 'Nunito Sans'", "800 22px 'Nunito Sans'", "700 22px 'Noto Sans Arabic'"];
    await Promise.all(fonts.map((f) => document.fonts.load(f, "Acheter Payer Gérer à é è ç ô ' : العربية")));
    await document.fonts.ready;
    await Promise.all([...document.images].map((img) => img.decode().catch(() => {})));
    fit();
  }, version === "email");
  const missing = await page.evaluate(() => [...document.images].filter((img) => !img.naturalWidth).map((img) => img.getAttribute("src")));
  if (missing.length) throw new Error(`carousel: images not found: ${missing.join(", ")}`);
  const fallback = await page.evaluate(() => ["Rubik", "Nunito Sans", "Noto Sans Arabic"].filter((f) => !document.fonts.check(`700 20px "${f}"`)));
  if (fallback.length) throw new Error(`carousel: fonts not loaded: ${fallback.join(", ")}`);

  fs.mkdirSync(dir, { recursive: true });
  for (const old of fs.readdirSync(dir).filter((f) => /^slide-\d+\.jpg$/.test(f))) fs.unlinkSync(path.join(dir, old));
  const files = [];
  for (const [i, slide] of (await page.$$(".slide")).entries()) {
    const file = path.join(dir, `slide-${String(i + 1).padStart(2, "0")}.jpg`);
    await slide.screenshot({ path: file, type: "jpeg", quality: 90 });
    files.push(file);
  }
  await page.close();
  console.log(`✓ ${rel(dir)}/slide-01..${String(files.length).padStart(2, "0")}.jpg (${version})`);
  return files;
}

async function writePdf(browser, files, pdf) {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${TITLE}</title><style>
    @page { size: ${SIZE}px ${SIZE}px; margin: 0; }
    html, body { margin: 0; padding: 0; }
    img { display: block; width: ${SIZE}px; height: ${SIZE}px; }
    img:not(:last-child) { break-after: page; }
  </style></head><body>${files.map((f) => `<img src="${pathToFileURL(f).href}">`).join("")}</body></html>`;
  const pages = path.join(path.dirname(files[0]), "pages.html");
  fs.writeFileSync(pages, html);
  const page = await browser.newPage();
  await page.goto(pathToFileURL(pages).href);
  await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
  fs.mkdirSync(path.dirname(pdf), { recursive: true });
  await page.pdf({ path: pdf, width: `${SIZE}px`, height: `${SIZE}px`, printBackground: true, preferCSSPageSize: true,
    margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  await page.close();
}

// Stores the MP4 inside the PDF (an embedded file) and makes PDF readers open on the attachments list.
async function attachVideo(pdf) {
  const doc = await PDFDocument.load(fs.readFileSync(pdf));
  const { mtime } = fs.statSync(VIDEO);
  await doc.attach(fs.readFileSync(VIDEO), VIDEO_NAME, {
    mimeType: "video/mp4",
    description: "MARCHA : démo vidéo de 90 secondes",
    creationDate: mtime,
    modificationDate: mtime,
    afRelationship: AFRelationship.Supplement,
  });
  doc.catalog.set(PDFName.of("PageMode"), PDFName.of("UseAttachments"));
  doc.setTitle(`${TITLE} (avec la vidéo)`);
  doc.setLanguage("fr-FR");
  fs.writeFileSync(pdf, await doc.save());
}

(async () => {
  extractFrames();
  if (!fs.existsSync(VIDEO)) throw new Error(`video not found: ${rel(VIDEO)} (run finish.cjs first)`);
  const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
  try {
    for (const [version, { slides, pdf }] of Object.entries(VERSIONS)) {
      const files = await renderSlides(browser, version, slides);
      await writePdf(browser, files, pdf);
      if (version === "email") await attachVideo(pdf);
      console.log(`✓ ${rel(pdf)} (${files.length} pages${version === "email" ? `, with ${VIDEO_NAME} attached` : ""})`);
    }
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exit(1); });
