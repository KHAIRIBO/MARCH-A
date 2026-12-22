import { confettiPieces, countUpValue, easeOutCubic } from "./motion";

test("easing starts at 0, ends at 1 and starts fast", () => {
  expect(easeOutCubic(0)).toBe(0);
  expect(easeOutCubic(1)).toBe(1);
  expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
});

test("the balance counts up from zero to its exact value, in whole millimes", () => {
  expect(countUpValue(12.5, 0)).toBe(0);
  expect(countUpValue(12.5, 1)).toBe(12.5);
  const middle = countUpValue(12.5, 0.5);
  expect(middle).toBeGreaterThan(0);
  expect(middle).toBeLessThan(12.5);
  expect(middle).toBe(Math.round(middle * 1000) / 1000);
});

test("the count never goes past its target, even late or early", () => {
  expect(countUpValue(12.5, 1.4)).toBe(12.5);
  expect(countUpValue(12.5, -0.2)).toBe(0);
  expect(countUpValue(12345678.9, 0.999)).toBeLessThanOrEqual(12345678.9);
});

test("a new balance counts from the previous one, up or down", () => {
  expect(countUpValue(20, 0, 12.5)).toBe(12.5);
  expect(countUpValue(20, 1, 12.5)).toBe(20);
  const down = countUpValue(5, 0.5, 12.5);
  expect(down).toBeGreaterThanOrEqual(5);
  expect(down).toBeLessThanOrEqual(12.5);
});

test("confetti is the same for the same seed, in the three MARCHA colours", () => {
  const pieces = confettiPieces(16, 7);
  expect(confettiPieces(16, 7)).toEqual(pieces);
  expect(pieces).toHaveLength(16);
  expect(new Set(pieces.map((piece) => piece.color))).toEqual(new Set(["green", "orange", "lime"]));
  for (const piece of pieces) {
    expect(piece.x).toBeGreaterThanOrEqual(0);
    expect(piece.x).toBeLessThanOrEqual(1);
    expect(piece.delay).toBeGreaterThanOrEqual(0);
    expect(piece.delay).toBeLessThan(400);
  }
});
