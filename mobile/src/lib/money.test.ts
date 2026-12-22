import { formatTnd, parseTndInput } from "./money";

describe("formatTnd", () => {
  it("shows 3 decimals with a comma and DT", () => {
    expect(formatTnd(124.5)).toBe("124,500 DT");
    expect(formatTnd(0)).toBe("0,000 DT");
  });
  it("groups thousands with a narrow no-break space", () => {
    expect(formatTnd(1250)).toBe("1\u202f250,000 DT");
  });
  it("keeps the sign for debits", () => {
    expect(formatTnd(-8.2)).toBe("-8,200 DT");
  });
});

describe("parseTndInput", () => {
  it("accepts a comma or a dot", () => {
    expect(parseTndInput("10,5")).toBe(10.5);
    expect(parseTndInput(" 7.25 ")).toBe(7.25);
    expect(parseTndInput("10000")).toBe(10000);
  });
  it.each(["10.5555", "-3", "0", "", "abc", "1e3", "10001", "0,0001"])("refuses %p", (text) => {
    expect(parseTndInput(text)).toBeNull();
  });
});
