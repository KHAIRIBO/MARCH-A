// Original soundtrack, synthesized from scratch (no samples, no third-party music):
// warm pad + plucked arpeggio + sub bass + soft drums, plus whooshes, UI pops/ticks and a payment chime.
// Writes build/audio/soundtrack.wav (44.1 kHz, 16-bit stereo).
const fs = require("node:fs");
const path = require("node:path");
const { ROOT } = require("./lib.cjs");
const TL = require("./timeline.cjs");

const SR = 44100, LEN = TL.DURATION, N = Math.round(SR * LEN);
const L = new Float32Array(N), R = new Float32Array(N);
const TAU = Math.PI * 2;
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

const S = Object.fromEntries(TL.scenes.map((s) => [s.id, s]));
const MAIN = S.store.start; // the music proper starts with the first website scene
const BPM = 96, BEAT = 60 / BPM, BAR = BEAT * 4, ORIGIN = MAIN - BAR * 2;
// A minor — F — C — G (vi–IV–I–V in C), one chord per bar.
const CHORDS = [
  { root: 110.0, tones: [220.0, 261.63, 329.63] },
  { root: 87.31, tones: [174.61, 220.0, 261.63] },
  { root: 65.41, tones: [261.63, 329.63, 392.0] },
  { root: 98.0, tones: [196.0, 246.94, 293.66] },
];
const chordAt = (t) => CHORDS[((Math.floor((t - ORIGIN) / BAR) % 4) + 4) % 4];
const env = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));

function add(t0, dur, fn, pan = 0, gain = 1) {
  const s0 = Math.max(0, Math.floor(t0 * SR)), s1 = Math.min(N, Math.floor((t0 + dur) * SR));
  const gl = gain * Math.cos((pan + 1) * Math.PI / 4), gr = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = s0; i < s1; i++) { const v = fn((i - t0 * SR) / SR); L[i] += v * gl; R[i] += v * gr; }
}

// Section intensity curve.
function intensity(t) {
  if (t < MAIN) return 0.35 + 0.4 * env(t, 0, MAIN);
  if (t < S.till.start) return 0.8;
  if (t < S.close.start) return 1.0;
  return 0.75 * (1 - env(t, LEN - 5, LEN));
}

// Pad: additive saw-ish voices, two detuned layers, slow swells per bar.
for (let bar = -3; bar * BAR + ORIGIN < LEN; bar++) {
  const t0 = ORIGIN + bar * BAR, chord = CHORDS[((bar % 4) + 4) % 4];
  const start = Math.max(0, t0), dur = BAR + 0.6;
  chord.tones.forEach((f, k) => {
    [-1, 1].forEach((side) => {
      const fd = f * (1 + side * 0.0018);
      add(start, dur, (x) => {
        const tt = start + x;
        const e = Math.min(1, x / 0.5) * Math.min(1, (dur - x) / 0.6);
        let v = 0;
        for (let h = 1; h <= 6; h++) v += Math.sin(TAU * fd * h * tt + k) / (h * h * 0.9);
        return v * e * 0.03 * intensity(tt);
      }, side * 0.45);
    });
  });
}

// Riser into the first scene.
add(MAIN - 2.4, 2.4, (x) => { const k = x / 2.4; return rnd() * 0.05 * k * k * (0.4 + Math.sin(TAU * (200 + 1800 * k) * x) * 0.6); }, 0, 1);

// Sub bass: root on each beat from the first website scene, quieter in the closing.
for (let t = MAIN; t < LEN - 2; t += BEAT) {
  const f = chordAt(t + 0.01).root / 2 * 2; // one octave as written
  add(t, BEAT * 0.95, (x) => Math.sin(TAU * f * x) * Math.exp(-x * 2.2) * Math.min(1, x / 0.01) * 0.16 * intensity(t + x), 0);
}

// Plucked arpeggio in eighth notes (brighter in the payments and operations chapters).
const PATTERN = [0, 1, 2, 3, 2, 1, 2, 3];
for (let t = MAIN, i = 0; t < LEN - 3; t += BEAT / 2, i++) {
  const chord = chordAt(t + 0.01);
  const idx = PATTERN[i % 8];
  const f = idx === 3 ? chord.tones[0] * 2 : chord.tones[idx] * 2;
  const bright = t >= S.till.start && t < S.close.start ? 1 : 0.6;
  add(t, 0.9, (x) => {
    const e = Math.exp(-x * 6) * Math.min(1, x / 0.004);
    return (Math.sin(TAU * f * x) + 0.35 * bright * Math.sin(TAU * f * 2 * x) * Math.exp(-x * 10) + 0.12 * Math.sin(TAU * f * 3 * x) * Math.exp(-x * 14)) * e * 0.055;
  }, (i % 2 ? 0.35 : -0.35));
}

// Drums: soft kick on beats 1 and 3 until the closing, closed hats on off-beats from the catalogue on.
for (let t = MAIN; t < S.close.start; t += BEAT) {
  const beat = Math.round((t - MAIN) / BEAT);
  if (beat % 2 === 0) add(t, 0.4, (x) => Math.sin(TAU * (48 + 90 * Math.exp(-x * 30)) * x) * Math.exp(-x * 9) * 0.32, 0);
  if (t >= S.catalogue.start) add(t + BEAT / 2, 0.06, (x) => rnd() * Math.exp(-x * 70) * 0.05, 0.2);
}

// Whoosh on every scene cut.
for (const b of TL.cuts) {
  let lp = 0;
  add(b - 0.42, 0.84, (x) => {
    const k = x / 0.84, a = 0.02 + 0.5 * Math.sin(Math.PI * k);
    lp += (rnd() - lp) * (0.04 + 0.3 * Math.sin(Math.PI * k));
    return lp * a * 0.5;
  }, 0, 1);
}

// A lighter swish where a scene continues the chapter (cross-dissolve, no wipe).
for (const b of TL.softCuts) {
  let lp = 0;
  add(b - 0.3, 0.6, (x) => {
    const k = x / 0.6, a = 0.01 + 0.22 * Math.sin(Math.PI * k);
    lp += (rnd() - lp) * (0.03 + 0.18 * Math.sin(Math.PI * k));
    return lp * a * 0.5;
  }, 0.2, 1);
}

// Impacts: brand reveal and closing.
for (const t of [0.95, S.close.start + 0.5]) add(t, 2.2, (x) => (Math.sin(TAU * 55 * x) * 0.5 + Math.sin(TAU * 110 * x) * 0.2) * Math.exp(-x * 2.4) * 0.35, 0);

// Payment success chime (bell partials), scan beeps, add-to-cart pops and UI ticks.
const bell = (t, f, g) => add(t, 2.5, (x) => [1, 2.76, 5.4].reduce((v, r, j) => v + Math.sin(TAU * f * r * x) * Math.exp(-x * (2 + j * 2.5)) / (j + 1), 0) * g * Math.min(1, x / 0.003), 0);
const beep = (t, f, g, d = 0.09) => add(t, d + 0.05, (x) => Math.sin(TAU * f * x) * Math.exp(-x * 28) * Math.min(1, x / 0.002) * g, 0.15);
const pop = (t, g) => add(t, 0.2, (x) => Math.sin(TAU * (500 * x + 3200 * x * x)) * Math.exp(-x * 24) * Math.min(1, x / 0.002) * g, -0.15);
const tick = (t, g) => add(t, 0.05, (x) => (rnd() * 0.45 + Math.sin(TAU * 2600 * x)) * Math.exp(-x * 120) * g, 0.1);
for (const fx of TL.sfx) {
  if (fx.type === "scan") { beep(fx.t, 1760, 0.12); beep(fx.t + 0.07, 2349.3, 0.09); }
  if (fx.type === "coin") { bell(fx.t, 1318.5, 0.08); bell(fx.t + 0.09, 1760, 0.07); }
  if (fx.type === "chime") { bell(fx.t, 1046.5, 0.16); bell(fx.t + 0.12, 1318.5, 0.13); bell(fx.t + 0.24, 1568.0, 0.12); }
  if (fx.type === "chime2") { bell(fx.t, 784.0, 0.09); bell(fx.t + 0.1, 1174.7, 0.08); }
  if (fx.type === "pop") { pop(fx.t, 0.16); beep(fx.t + 0.06, 1318.5, 0.05, 0.05); }
  if (fx.type === "tick") tick(fx.t, 0.08);
}

// Master: gentle saturation, fades, peak-normalize to -1 dBFS.
let peak = 0;
for (let i = 0; i < N; i++) {
  const t = i / SR, fade = Math.min(1, t / 0.4) * Math.min(1, (LEN - t) / 2.5);
  L[i] = Math.tanh(L[i] * 1.2) * fade; R[i] = Math.tanh(R[i] * 1.2) * fade;
  peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
}
const norm = 0.89 / peak;
const out = Buffer.alloc(44 + N * 4);
out.write("RIFF", 0); out.writeUInt32LE(36 + N * 4, 4); out.write("WAVEfmt ", 8);
out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22); out.writeUInt32LE(SR, 24);
out.writeUInt32LE(SR * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34); out.write("data", 36); out.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * norm)) * 32767), 44 + i * 4);
  out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * norm)) * 32767), 46 + i * 4);
}
fs.mkdirSync(path.join(ROOT, "build", "audio"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "build", "audio", "soundtrack.wav"), out);
console.log(`✓ soundtrack.wav  ${LEN} s, peak normalised (x${norm.toFixed(2)})`);
