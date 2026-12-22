import { encodeNdefUriMessage } from "./ndef";
import { NfcAbortedError, NfcNotMarchaError, readLinkOnce, type OnceDriver } from "./read-loop";

const hosts = ["marcha.tn"];

function uriTag(url: string) {
  const bytes = encodeNdefUriMessage(url);
  return { ndefMessage: [{ tnf: 0x01 as const, type: [0x55], payload: bytes.slice(4) }] };
}

function fakeDriver(next: { ndefMessage?: unknown[] } | Error | "never"): OnceDriver & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async waitForTag() {
      calls.push("wait");
      if (next === "never") return new Promise<never>(() => undefined);
      if (next instanceof Error) throw next;
      return next as never;
    },
    async done(message) { calls.push(`done:${message}`); },
    async fail(message) { calls.push(`fail:${message}`); },
    async cancel() { calls.push("cancel"); },
  };
}

test("one read: a MARCHA badge gives its link and the sheet says it was read", async () => {
  const driver = fakeDriver(uriTag("https://marcha.tn/payer/e/abcdefghijklmnopqrstuvwx12"));
  await expect(readLinkOnce(driver, hosts, new AbortController().signal)).resolves.toEqual({ kind: "pay", token: "abcdefghijklmnopqrstuvwx12" });
  expect(driver.calls).toContain("done:Badge MARCHA lu");
  expect(driver.calls.at(-1)).toBe("cancel");
});

test("one read: another tag is refused with a message in the sheet", async () => {
  const driver = fakeDriver(uriTag("https://example.com/x"));
  await expect(readLinkOnce(driver, hosts, new AbortController().signal)).rejects.toBeInstanceOf(NfcNotMarchaError);
  expect(driver.calls).toContain("fail:Ce n'est pas un badge MARCHA.");
});

test("one read: closing the sheet or its timeout simply stops", async () => {
  const driver = fakeDriver(new Error("UserCancel"));
  await expect(readLinkOnce(driver, hosts, new AbortController().signal)).rejects.toBeInstanceOf(NfcAbortedError);
  expect(driver.calls.filter((call) => call === "wait")).toHaveLength(1);
});

test("one read: leaving the screen closes the sheet", async () => {
  const controller = new AbortController();
  const driver = fakeDriver("never");
  const reading = readLinkOnce(driver, hosts, controller.signal);
  controller.abort();
  await expect(reading).rejects.toBeInstanceOf(NfcAbortedError);
  expect(driver.calls).toContain("cancel");
});
