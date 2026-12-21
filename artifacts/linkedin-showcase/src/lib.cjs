// Recording helpers for the MARCHA showcase video.
// Frames come from Chrome's screencast (JPEG q≈92) and are turned into a constant 30 fps clip.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const BASE = "http://localhost:5173";
const FFMPEG = process.env.FFMPEG || require("ffmpeg-static");
const ACCOUNTS = process.env.DEMO_ACCOUNTS;

// Only for the recording: no seasonal snow, no music widget (it shows a commercial song title).
const RECORDING_CSS = `
  .christmas-snow, .store-player { display: none !important; }
  .cd-hero-text > p:not(.cd-since) { visibility: hidden !important; }
  .admin-user-chip { visibility: hidden !important; }
  .admin-delivery-failed { filter: blur(5px) !important; }
  * { caret-color: #087f42; }
  html { scrollbar-width: none; } ::-webkit-scrollbar { display: none; }
`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function accounts() {
  if (!ACCOUNTS) throw new Error("Set DEMO_ACCOUNTS to the demo accounts file.");
  return JSON.parse(fs.readFileSync(ACCOUNTS, "utf8"));
}

async function preparePage(context) {
  await context.addInitScript((css) => {
    const add = () => {
      if (document.getElementById("rec-css")) return;
      const style = document.createElement("style");
      style.id = "rec-css";
      style.textContent = css;
      document.head.appendChild(style);
    };
    if (document.head) add(); else document.addEventListener("DOMContentLoaded", add);
    try { localStorage.setItem("marcha-auto-pay", "on"); } catch {}
  }, RECORDING_CSS);
}

async function login(context, email, password) {
  const response = await context.request.post(`${BASE}/api/auth/login`, { data: { email, password } });
  if (!response.ok()) throw new Error(`Login failed for demo account (${response.status()})`);
}

/** Starts a screencast; returns stop() which writes <name>.mp4 at 30 fps and returns its duration. */
async function startRecording(page, name, { width = 1920, height = 1080 } = {}) {
  const dir = path.join(ROOT, "frames", name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const session = await page.context().newCDPSession(page);
  const frames = [];
  const marks = [];
  session.on("Page.screencastFrame", async ({ data, metadata, sessionId }) => {
    const file = path.join(dir, `${String(frames.length).padStart(6, "0")}.jpg`);
    fs.writeFileSync(file, Buffer.from(data, "base64"));
    frames.push({ file, t: metadata.timestamp });
    await session.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await session.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: width, maxHeight: height, everyNthFrame: 1 });
  const startedAt = Date.now() / 1000;
  return {
    startedAt,
    /** Notes a key moment; saved as source time in clips/<name>.marks.json. */
    mark(label) { marks.push({ label, wall: Date.now() / 1000 }); },
    async stop() {
      const endAt = Date.now() / 1000;
      await session.send("Page.stopScreencast").catch(() => {});
      await sleep(150);
      if (!frames.length) throw new Error(`No frames for ${name}`);
      const lines = ["ffconcat version 1.0"];
      frames.forEach((frame, index) => {
        const next = index + 1 < frames.length ? frames[index + 1].t : endAt;
        const duration = Math.max(0.001, next - frame.t);
        lines.push(`file '${frame.file.replace(/\\/g, "/")}'`, `duration ${duration.toFixed(4)}`);
      });
      lines.push(`file '${frames[frames.length - 1].file.replace(/\\/g, "/")}'`);
      const list = path.join(dir, "list.ffconcat");
      fs.writeFileSync(list, lines.join("\n"));
      const out = path.join(ROOT, "clips", `${name}.mp4`);
      execFileSync(FFMPEG, ["-y", "-loglevel", "error", "-safe", "0", "-f", "concat", "-i", list,
        "-vf", `fps=30,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0xFAF8F0,format=yuv420p`,
        "-c:v", "libx264", "-preset", "slow", "-crf", "14", out]);
      const duration = endAt - frames[0].t;
      fs.writeFileSync(path.join(ROOT, "clips", `${name}.marks.json`), JSON.stringify(marks.map((m) => ({ label: m.label, t: Number((m.wall - frames[0].t).toFixed(3)) })), null, 2));
      console.log(`  ✓ ${name}.mp4  ${duration.toFixed(1)} s, ${frames.length} frames`);
      return { file: out, duration, start: frames[0].t };
    },
  };
}

/** Smooth eased scroll, like a camera move. */
async function smoothScroll(page, to, ms = 1600) {
  await page.evaluate(({ to, ms }) => new Promise((resolve) => {
    const from = window.scrollY;
    const target = typeof to === "number" ? to : Math.max(0, (document.querySelector(to)?.getBoundingClientRect().top ?? 0) + window.scrollY - 120);
    const start = performance.now();
    const ease = (x) => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    const step = (now) => {
      const p = Math.min(1, (now - start) / ms);
      window.scrollTo(0, from + (target - from) * ease(p));
      if (p < 1) requestAnimationFrame(step); else resolve();
    };
    requestAnimationFrame(step);
  }), { to, ms });
}

/** Moves the mouse in a gentle curve to an element, then hovers/clicks it. */
async function glide(page, locator, { click = false, steps = 28 } = {}) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("Element not visible for glide");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps });
  await sleep(180);
  if (click) await locator.click();
}

async function typeSlow(locator, text, delay = 85) {
  await locator.click();
  await locator.pressSequentially(text, { delay });
}

// Waits for the images on or near the screen (lazy images further down never fire), at most `timeout` ms.
async function waitImages(page, timeout = 8000) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate((ms) => Promise.race([
    Promise.all([...document.images]
      .filter((img) => !img.complete && img.getBoundingClientRect().top < window.innerHeight * 1.5)
      .map((img) => new Promise((resolve) => { img.addEventListener("load", resolve, { once: true }); img.addEventListener("error", resolve, { once: true }); }))),
    new Promise((resolve) => setTimeout(resolve, ms)),
  ]), timeout);
}

/** Admin recordings: blur table columns holding personal data, and never open a print dialog. */
async function protectAdmin(context) {
  await context.addInitScript(() => {
    const PII = /^(nom|e-mail|email|téléphone|telephone|personne|détail|detail|utilisé par|employé|client|contact|destinataire|adresse)$/i;
    const apply = () => {
      document.querySelectorAll("table").forEach((table) => {
        [...table.querySelectorAll("thead th")].forEach((th, i) => {
          if (!PII.test(th.textContent.trim())) return;
          table.querySelectorAll(`tbody tr > td:nth-child(${i + 1})`).forEach((td) => { td.style.filter = "blur(6px)"; });
        });
      });
    };
    new MutationObserver(apply).observe(document, { childList: true, subtree: true });
    document.addEventListener("DOMContentLoaded", apply);
    const open = window.open;
    window.open = function (...args) { const w = open.apply(this, args); try { if (w) w.print = () => {}; } catch {} return w; };
  });
}

module.exports = { ROOT, BASE, FFMPEG, sleep, accounts, preparePage, login, startRecording, smoothScroll, glide, typeSlow, waitImages, protectAdmin };
