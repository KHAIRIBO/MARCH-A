// Final export: showcase MP4 (H.264 30 fps + AAC), 15 s preview, SRT subtitles, cover images (cover.cjs).
// What gets posted on LinkedIn (video, SRT, cover) goes to LinkedIn_Post/; the 15 s preview stays at the top.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");
const { ROOT, FFMPEG } = require("./lib.cjs");
const TL = require("./timeline.cjs");

const POST_DIR = path.join(ROOT, "LinkedIn_Post");
const out = (name) => path.join(ROOT, name);
const post = (name) => path.join(POST_DIR, name);
const ff = (args) => execFileSync(FFMPEG, ["-y", "-hide_banner", "-loglevel", "error", ...args], { stdio: "inherit" });

function srt() {
  const stamp = (s) => { const ms = Math.round(s * 1000); const p = (n, w = 2) => String(n).padStart(w, "0"); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
  const text = TL.subtitles.map(([a, b, line], i) => `${i + 1}\n${stamp(a)} --> ${stamp(b)}\n${line}\n`).join("\n");
  fs.writeFileSync(post("MARCHA_LinkedIn_Showcase.srt"), text);
  console.log("✓ LinkedIn_Post/MARCHA_LinkedIn_Showcase.srt");
}

// Measured gain to -15 LUFS integrated, then a limiter at -1.5 dBFS (no level-dependent compression).
function audioFilter() {
  const probe = spawnSync(FFMPEG, ["-hide_banner", "-i", path.join(ROOT, "build", "audio", "soundtrack.wav"), "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8" });
  const match = [...probe.stderr.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop();
  if (!match) throw new Error("Could not measure the soundtrack loudness");
  const gain = (-15 - Number(match[1])).toFixed(2);
  console.log(`  soundtrack ${match[1]} LUFS -> gain ${gain} dB`);
  return `volume=${gain}dB,alimiter=limit=0.84:attack=5:release=60:level=0`;
}

// Video and sound only, like a standard export. LinkedIn ignores subtitle tracks inside an MP4 and takes captions
// only as the separate SRT, so the export leaves the track out.
function showcase() {
  ff(["-framerate", String(TL.FPS), "-i", path.join(ROOT, "build", "render", "r_%05d.jpg"),
    "-i", path.join(ROOT, "build", "audio", "soundtrack.wav"),
    "-map", "0:v", "-map", "1:a",
    "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-profile:v", "high", "-level", "4.1", "-pix_fmt", "yuv420p", "-r", String(TL.FPS), "-g", "60",
    "-af", audioFilter(), "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
    "-t", String(TL.DURATION), "-movflags", "+faststart", post("MARCHA_LinkedIn_Showcase.mp4")]);
  console.log("✓ LinkedIn_Post/MARCHA_LinkedIn_Showcase.mp4");
}

function preview() {
  // 15 s: brand reveal, French → Arabic switch, QR payment with both screens confirming, admin finances, closing.
  const parts = [[1.0, 3.3], [16.7, 18.9], [62.6, 68.6], [76.9, 78.6], [82.7, 85.5]];
  const total = parts.reduce((sum, [a, b]) => sum + b - a, 0);
  if (Math.abs(total - 15) > 1e-6) throw new Error(`preview parts add up to ${total} s, not 15 s`);
  const filters = [], labels = [];
  parts.forEach(([a, b], i) => {
    const d = b - a;
    filters.push(`[0:v]trim=${a}:${b},setpts=PTS-STARTPTS,fade=t=in:st=0:d=0.2,fade=t=out:st=${(d - 0.2).toFixed(2)}:d=0.2[v${i}]`);
    filters.push(`[0:a]atrim=${a}:${b},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.08,afade=t=out:st=${(d - 0.12).toFixed(2)}:d=0.12[a${i}]`);
    labels.push(`[v${i}][a${i}]`);
  });
  filters.push(`${labels.join("")}concat=n=${parts.length}:v=1:a=1[v][a]`);
  ff(["-i", post("MARCHA_LinkedIn_Showcase.mp4"), "-filter_complex", filters.join(";"), "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out("MARCHA_LinkedIn_Preview.mp4")]);
  console.log("✓ MARCHA_LinkedIn_Preview.mp4");
}

async function cover() {
  const { render, DESIGNS, MAIN } = require("./cover.cjs");
  await render(Object.keys(DESIGNS), MAIN);
}

(async () => {
  const only = process.argv.slice(2);
  const run = (n) => !only.length || only.includes(n);
  fs.mkdirSync(POST_DIR, { recursive: true });
  if (run("srt")) srt();
  if (run("showcase")) showcase();
  if (run("preview")) preview();
  if (run("cover")) await cover();
})().catch((error) => { console.error(error); process.exit(1); });
