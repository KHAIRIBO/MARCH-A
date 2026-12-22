// Pure helpers for the app's animations: easing, the balance count-up and the confetti layout.

/** Fast start, soft landing. Clamped to 0..1. */
export function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - (1 - clamped) ** 3;
}

/**
 * The amount shown at `progress` (0..1) of a count from `from` to `target`, in whole millimes.
 * Never leaves the range between the two, so a balance is never shown higher than it is.
 */
export function countUpValue(target: number, progress: number, from = 0): number {
  if (progress >= 1) return target;
  if (progress <= 0) return from;
  const raw = from + (target - from) * easeOutCubic(progress);
  const rounded = Math.round(raw * 1000) / 1000;
  return Math.min(Math.max(from, target), Math.max(Math.min(from, target), rounded));
}

export type ConfettiColor = "green" | "orange" | "lime";
export type ConfettiPiece = {
  /** Horizontal start, 0 (left) to 1 (right). */
  x: number;
  /** Milliseconds before this piece falls. */
  delay: number;
  /** Sideways drift while falling, -1..1 of the piece's lane. */
  drift: number;
  /** Turns while falling. */
  spin: number;
  size: number;
  color: ConfettiColor;
};

const colors: ConfettiColor[] = ["green", "orange", "lime"];

/** The same seed always gives the same confetti (stable renders and tests). */
export function confettiPieces(count: number, seed: number): ConfettiPiece[] {
  let state = seed >>> 0 || 1;
  // mulberry32: small, fast, good enough for decoration.
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: count }, (_, index) => ({
    x: next(),
    delay: Math.floor(next() * 400),
    drift: next() * 2 - 1,
    spin: 1 + Math.floor(next() * 3),
    size: 6 + Math.round(next() * 6),
    color: colors[index % colors.length],
  }));
}
