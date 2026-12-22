// Reads NFC tags until one carries a MARCHA link. The native calls sit behind TagDriver so the loop is tested in Jest.
import { parseMarchaLink, type MarchaLink } from "@/lib/links";
import { firstUri, type RecordLike } from "./ndef";

export type TagDriver = {
  /** Waits for the next tag (Android reader mode) and returns it; rejects when the tag is lost or the wait is cancelled. */
  waitForTag(): Promise<{ ndefMessage?: RecordLike[] } | null>;
  /** Ends the current wait. Safe to call when nothing is waiting. */
  cancel(): Promise<void>;
  isEnabled(): Promise<boolean>;
};

export class NfcOffError extends Error {
  constructor() { super("NFC is turned off"); this.name = "NfcOffError"; }
}

export class NfcAbortedError extends Error {
  constructor() { super("NFC reading stopped"); this.name = "NfcAbortedError"; }
}

export class NfcNotMarchaError extends Error {
  constructor() { super("Not a MARCHA tag"); this.name = "NfcNotMarchaError"; }
}

/** iPhone: one reading sheet per tap on the button. */
export type OnceDriver = {
  /** Opens the system sheet and waits for a tag; rejects when the user closes the sheet or it times out. */
  waitForTag(): Promise<{ ndefMessage?: RecordLike[] } | null>;
  /** Shows a success line in the sheet and closes it. */
  done(message: string): Promise<void>;
  /** Shows an error line in the sheet and closes it. */
  fail(message: string): Promise<void>;
  /** Closes the sheet. Safe to call when nothing is open. */
  cancel(): Promise<void>;
};

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function readLinkWith(driver: TagDriver, allowedHosts: string[], signal: AbortSignal, retryMs = 400): Promise<MarchaLink> {
  const aborted = new Promise<never>((_, reject) => {
    const onAbort = () => {
      void driver.cancel().catch(() => undefined);
      reject(new NfcAbortedError());
    };
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });
  aborted.catch(() => undefined);

  for (;;) {
    if (signal.aborted) throw new NfcAbortedError();
    let tag: Awaited<ReturnType<TagDriver["waitForTag"]>>;
    try {
      tag = await Promise.race([driver.waitForTag(), aborted]);
    } catch {
      if (signal.aborted) throw new NfcAbortedError();
      if (!(await driver.isEnabled().catch(() => true))) throw new NfcOffError();
      // Tag moved away mid-read: wait a moment, then listen again.
      await Promise.race([pause(retryMs), aborted]);
      continue;
    } finally {
      await driver.cancel().catch(() => undefined);
    }
    const url = firstUri(tag?.ndefMessage);
    const link = url ? parseMarchaLink(url, allowedHosts) : null;
    if (link) return link;
  }
}

/** Reads one tag (iPhone). Rejects with NfcAbortedError when the sheet is closed, NfcNotMarchaError for another tag. */
export async function readLinkOnce(driver: OnceDriver, allowedHosts: string[], signal: AbortSignal): Promise<MarchaLink> {
  if (signal.aborted) throw new NfcAbortedError();
  const aborted = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(new NfcAbortedError()), { once: true });
  });
  aborted.catch(() => undefined);
  try {
    let tag: Awaited<ReturnType<OnceDriver["waitForTag"]>>;
    try {
      tag = await Promise.race([driver.waitForTag(), aborted]);
    } catch {
      throw new NfcAbortedError();
    }
    const url = firstUri(tag?.ndefMessage);
    const link = url ? parseMarchaLink(url, allowedHosts) : null;
    if (!link) {
      await driver.fail("Ce n'est pas un badge MARCHA.").catch(() => undefined);
      throw new NfcNotMarchaError();
    }
    await driver.done("Badge MARCHA lu").catch(() => undefined);
    return link;
  } finally {
    await driver.cancel().catch(() => undefined);
  }
}
