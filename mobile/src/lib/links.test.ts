import { parseMarchaLink } from "./links";

const token = "abcdefghijklmnopqrstuvwx";
const hosts = ["marcha.tn"];

describe("parseMarchaLink", () => {
  it("reads employee pay links", () => {
    expect(parseMarchaLink(`https://marcha.tn/payer/e/${token}`, hosts)).toEqual({ kind: "pay", token });
  });
  it("reads receive links", () => {
    expect(parseMarchaLink(`https://marcha.tn/recevoir/${token}`, hosts)).toEqual({ kind: "receive", token });
  });
  it("refuses other hosts, paths and short tokens", () => {
    expect(parseMarchaLink(`https://evil.tn/recevoir/${token}`, hosts)).toBeNull();
    expect(parseMarchaLink(`https://marcha.tn.evil.tn/recevoir/${token}`, hosts)).toBeNull();
    expect(parseMarchaLink(`https://marcha.tn/payer/${token}`, hosts)).toBeNull();
    expect(parseMarchaLink("https://marcha.tn/recevoir/short", hosts)).toBeNull();
    expect(parseMarchaLink("not a url", hosts)).toBeNull();
  });
  it("accepts a trailing slash", () => {
    expect(parseMarchaLink(`https://marcha.tn/recevoir/${token}/`, hosts)).toEqual({ kind: "receive", token });
  });
});
