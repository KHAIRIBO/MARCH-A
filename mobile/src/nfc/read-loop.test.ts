import { encodeNdefUriMessage } from "./ndef";
import { NfcOffError, NfcAbortedError, readLinkWith, type TagDriver } from "./read-loop";

const hosts = ["marcha.tn"];

// A URI record shaped like react-native-nfc-manager's NdefRecord.
function uriTag(url: string) {
  const bytes = encodeNdefUriMessage(url);
  return { ndefMessage: [{ tnf: 0x01 as const, type: [0x55], payload: bytes.slice(4) }] };
}

function fakeDriver(tags: ({ ndefMessage?: unknown[] } | Error | null)[], enabled = true): TagDriver & { cancels: number } {
  const queue = [...tags];
  const driver = {
    cancels: 0,
    async waitForTag() {
      const next = queue.shift();
      if (next === undefined) return new Promise<never>(() => undefined);
      if (next instanceof Error) throw next;
      return next as never;
    },
    async cancel() { driver.cancels += 1; },
    async isEnabled() { return enabled; },
  };
  return driver;
}

test("resolves on the first MARCHA link and ignores other tags", async () => {
  const driver = fakeDriver([null, uriTag("https://example.com/x"), uriTag("https://marcha.tn/payer/e/abcdefghijklmnopqrstuvwx12")]);
  await expect(readLinkWith(driver, hosts, new AbortController().signal)).resolves.toEqual({ kind: "pay", token: "abcdefghijklmnopqrstuvwx12" });
  expect(driver.cancels).toBeGreaterThanOrEqual(3);
});

test("keeps reading after a tag is lost mid-read", async () => {
  const driver = fakeDriver([new Error("Tag was lost"), uriTag("https://marcha.tn/recevoir/tok_receive_token_000000000001")]);
  await expect(readLinkWith(driver, hosts, new AbortController().signal)).resolves.toEqual({ kind: "receive", token: "tok_receive_token_000000000001" });
});

test("stops with NfcOffError when NFC is turned off while reading", async () => {
  const driver = fakeDriver([new Error("NFC disabled")], false);
  await expect(readLinkWith(driver, hosts, new AbortController().signal)).rejects.toBeInstanceOf(NfcOffError);
});

test("stops with NfcAbortedError when the screen aborts", async () => {
  const controller = new AbortController();
  const driver = fakeDriver([]);
  const reading = readLinkWith(driver, hosts, controller.signal);
  controller.abort();
  await expect(reading).rejects.toBeInstanceOf(NfcAbortedError);
  expect(driver.cancels).toBeGreaterThanOrEqual(1);
});
