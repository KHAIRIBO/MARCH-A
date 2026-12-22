import { isCashier, keypadAmount, pressKey } from "./keypad";

const type = (keys: string[]) => keys.reduce(pressKey, "");

test("digits build the amount, without leading zeros", () => {
  expect(type(["1", "2"])).toBe("12");
  expect(type(["0", "0", "7"])).toBe("7");
});

test("one comma, at most three decimals", () => {
  expect(type([",", "5"])).toBe("0,5");
  expect(type(["2", ",", ",", "5"])).toBe("2,5");
  expect(type(["1", ",", "2", "3", "4", "5"])).toBe("1,234");
});

test("the amount never goes past 5000 DT", () => {
  expect(type(["5", "0", "0", "0", "1"])).toBe("5000");
  expect(type(["6", "0", "0", "0"])).toBe("600");
});

test("back removes the last key and clear empties", () => {
  expect(pressKey("12,5", "back")).toBe("12,");
  expect(pressKey("", "back")).toBe("");
  expect(pressKey("12,5", "clear")).toBe("");
});

test("only 0,001 to 5000 DT can be charged", () => {
  expect(keypadAmount("12,5")).toBe(12.5);
  expect(keypadAmount("0,001")).toBe(0.001);
  expect(keypadAmount("5000")).toBe(5000);
  expect(keypadAmount("")).toBeNull();
  expect(keypadAmount("0")).toBeNull();
  expect(keypadAmount("0,")).toBeNull();
});

test("employees and admins can open the till, customers cannot", () => {
  expect(isCashier(["customer", "employee"])).toBe(true);
  expect(isCashier(["admin"])).toBe(true);
  expect(isCashier(["customer"])).toBe(false);
  expect(isCashier([])).toBe(false);
});
