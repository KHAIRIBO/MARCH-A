import { formatAccountNumber, maskedAccountNumber, formatAccountNumberInput, isValidAccountNumber, normalizeAccountNumber } from "./account-number";

// Same vectors as server/src/transfers-core.test.ts.
describe("account numbers", () => {
  it("checks the Luhn digit", () => {
    expect(isValidAccountNumber("4821 7390 10")).toBe(true);
    expect(isValidAccountNumber("4821739015")).toBe(false);
    expect(isValidAccountNumber("0821739010")).toBe(false);
    expect(isValidAccountNumber("482173901")).toBe(false);
  });
  it("formats and normalizes", () => {
    expect(formatAccountNumber("4821739010")).toBe("4821 7390 10");
    expect(normalizeAccountNumber(" 4821 7390 10 ")).toBe("4821739010");
  });
  it("formats while typing, digits only, 10 at most", () => {
    expect(formatAccountNumberInput("48217")).toBe("4821 7");
    expect(formatAccountNumberInput("4821a7390-10999")).toBe("4821 7390 10");
  });
});

describe("maskedAccountNumber", () => {
  it("shows only the last four digits", () => {
    expect(maskedAccountNumber("4532 0151 12")).toBe("•• 5112");
    expect(maskedAccountNumber("4532015112")).toBe("•• 5112");
  });
});
