// Prepares the avatar shown on cover-avatar.html, from public/khairi.png (never modified).
// khairi.png is already a cutout: its transparent pixels still hold the concrete wall it was cut
// from, which is used here as the exact background colour behind the edge pixels.
//   1. retouch: the hoodie print reads "MARCHAO" (a stray O after the leaf A). The O is painted
//      over with the plain fabric 24 px below it, feathered except where it touches the A.
//   2. hd: edge pixels are un-mixed from the wall (no grey fringe on a dark background), then the
//      knees-up crop is scaled with Lanczos to the size the cover shows it at.
// Output in build/cover/: avatar-src.png (retouched, full size), avatar-hd.png (used by the cover).
//
// Uses the app's own sharp (francais/node_modules).
//   node src/avatar.cjs            # skips what exists
//   node src/avatar.cjs --force    # redo both
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "..", "..", "public", "khairi.png");
const DIR = path.join(ROOT, "build", "cover");
const RETOUCHED = path.join(DIR, "avatar-src.png");
const HD = path.join(DIR, "avatar-hd.png");

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

async function load(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, W: info.width, H: info.height };
}
const save = (data, W, H) => sharp(data, { raw: { width: W, height: H, channels: 4 } });

// Stray O: x 721-735, y 246-261 in the 1344x756 source. Left of LEFT(y) belongs to the A.
const DY = 24;
const LEFT = (y) => (y >= 253 && y <= 257 ? 722 : y >= 258 && y <= 261 ? 723 : null);
function mask(x, y) {
  const right = (740 - x) / 3, top = (y - 242) / 3, bottom = (265 - y) / 3;
  const L = LEFT(y);
  const left = L === null ? (x - 718) / 3 : x >= L ? 1 : 0;
  return clamp01(Math.min(left, right, top, bottom));
}

async function retouch() {
  const { data, W, H } = await load(SRC);
  const px = (x, y, c) => data[(y * W + x) * 4 + c];
  // Fabric gets slightly lighter/darker with height: match the clone to the rows it replaces,
  // using the mean difference just above and just below the letter.
  const offset = (rows) => [0, 1, 2].map((c) => {
    let sum = 0, n = 0;
    for (const y of rows) for (let x = 719; x <= 739; x++) { sum += px(x, y, c) - px(x, y + DY, c); n++; }
    return sum / n;
  });
  const top = offset([238, 239, 240, 241]), bottom = offset([264, 265, 266, 267]);
  const out = Buffer.from(data);
  for (let y = 242; y <= 265; y++) {
    const t = clamp01((y - 240) / (266 - 240));
    for (let x = 718; x <= 740; x++) {
      const m = mask(x, y);
      if (m <= 0) continue;
      for (let c = 0; c < 3; c++) {
        const clone = px(x, y + DY, c) + top[c] * (1 - t) + bottom[c] * t;
        out[(y * W + x) * 4 + c] = Math.round(px(x, y, c) * (1 - m) + clone * m);
      }
    }
  }
  await save(out, W, H).png().toFile(RETOUCHED);
}

// Box blur (3 passes, about Gaussian) of a W x H float plane, radius r.
function blur(src, W, H, r) {
  const a = Float32Array.from(src), b = new Float32Array(src.length);
  const pass = (from, to, len, count, step, lineStep) => {
    for (let l = 0; l < count; l++) {
      const o = l * lineStep;
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += from[o + Math.min(len - 1, Math.max(0, k)) * step];
      for (let i = 0; i < len; i++) {
        to[o + i * step] = sum / (2 * r + 1);
        sum += from[o + Math.min(len - 1, i + r + 1) * step] - from[o + Math.max(0, i - r) * step];
      }
    }
  };
  for (let n = 0; n < 3; n++) { pass(a, b, W, H, 1, W); pass(b, a, H, W, W, 1); }
  return a;
}
// Weighted average of each colour channel around every pixel.
function average(data, weights, W, H, r) {
  const den = blur(weights, W, H, r);
  return [0, 1, 2].map((c) => {
    const plane = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) plane[i] = data[i * 4 + c] * weights[i];
    return blur(plane, W, H, r).map((v, i) => v / Math.max(den[i], 1e-6));
  });
}

const CROP = { left: 548, top: 30, width: 244, height: 574 };
const SCALE = 1.8; // 439 x 1033 px on the cover
async function hd() {
  const { data, W, H } = await load(RETOUCHED);
  const N = W * H, A = new Float32Array(N), wBack = new Float32Array(N), wFore = new Float32Array(N);
  for (let i = 0; i < N; i++) { A[i] = data[i * 4 + 3] / 255; wBack[i] = (1 - A[i]) ** 4; wFore[i] = A[i] ** 8; }
  const back = average(data, wBack, W, H, 6), fore = average(data, wFore, W, H, 2);
  const out = Buffer.from(data);
  for (let i = 0; i < N; i++) {
    const a = A[i];
    if (a >= 1) continue;
    // Observed = a * figure + (1 - a) * wall; solve for the figure where a is large enough,
    // and fall back to colours bled from the solid figure where it is not.
    const w = smooth(0.15, 0.4, a);
    for (let c = 0; c < 3; c++) {
      const unmixed = a > 0.05 ? Math.max(0, Math.min(255, (data[i * 4 + c] - (1 - a) * back[c][i]) / a)) : fore[c][i];
      out[i * 4 + c] = Math.round(w * unmixed + (1 - w) * fore[c][i]);
    }
  }
  await save(out, W, H)
    .extract(CROP)
    .resize(Math.round(CROP.width * SCALE), Math.round(CROP.height * SCALE), { kernel: "lanczos3" })
    .sharpen({ sigma: 0.7 })
    .png({ compressionLevel: 9 })
    .toFile(HD);
}

async function prepareAvatar({ force = false } = {}) {
  fs.mkdirSync(DIR, { recursive: true });
  if (force || !fs.existsSync(RETOUCHED)) { await retouch(); console.log("retouched", path.relative(ROOT, RETOUCHED)); }
  if (force || !fs.existsSync(HD)) { await hd(); console.log("scaled", path.relative(ROOT, HD)); }
}

module.exports = { prepareAvatar, RETOUCHED, HD };

if (require.main === module) {
  prepareAvatar({ force: process.argv.includes("--force") }).catch((e) => { console.error(e); process.exit(1); });
}
