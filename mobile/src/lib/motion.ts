// Pure helpers for the app's animations: easing and the balance count-up.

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
