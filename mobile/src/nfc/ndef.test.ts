import { decodeNdefUri, encodeNdefUriMessage, firstUri, nfcAvailability } from "./ndef";

const bytes = (text: string) => Array.from(text, (char) => char.charCodeAt(0));

describe("nfcAvailability", () => {
  it("maps support and switch state", () => {
    expect(nfcAvailability(true, true)).toBe("ready");
    expect(nfcAvailability(true, false)).toBe("off");
    expect(nfcAvailability(false, false)).toBe("unsupported");
    expect(nfcAvailability(false, true)).toBe("unsupported");
  });
});

describe("NDEF URI records", () => {
  it("expands the URI prefix code", () => {
    expect(decodeNdefUri([0x04, ...bytes("marcha.tn/recevoir/abc")])).toBe("https://marcha.tn/recevoir/abc");
    expect(decodeNdefUri([0x03, ...bytes("10.0.2.2:4000/payer/e/x")])).toBe("http://10.0.2.2:4000/payer/e/x");
    expect(decodeNdefUri([0x00, ...bytes("https://a.b/c")])).toBe("https://a.b/c");
  });

  it("finds the first URI record, whatever the type encoding", () => {
    const records = [
      { tnf: 0x01 as const, type: bytes("T"), payload: [0x02, ...bytes("enhi")] },
      { tnf: 0x01 as const, type: "U", payload: [0x04, ...bytes("marcha.tn/x")] },
    ];
    expect(firstUri(records)).toBe("https://marcha.tn/x");
    expect(firstUri([{ tnf: 0x01 as const, type: bytes("U"), payload: [0x04, ...bytes("m.tn/y")] }])).toBe("https://m.tn/y");
    expect(firstUri([])).toBeNull();
    expect(firstUri(undefined)).toBeNull();
  });

  it("encodes a short URI record that decodes back (same bytes as the Kotlin service)", () => {
    const message = encodeNdefUriMessage("https://marcha.tn/recevoir/abc");
    expect(message.slice(0, 4)).toEqual([0xd1, 0x01, 1 + "marcha.tn/recevoir/abc".length, 0x55]);
    expect(decodeNdefUri(message.slice(4))).toBe("https://marcha.tn/recevoir/abc");
  });
});
