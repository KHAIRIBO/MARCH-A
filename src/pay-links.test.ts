import assert from "node:assert/strict";
import test from "node:test";
import { payPathFromCode, payPathFromNdefRecords } from "./pay-links.ts";

const origin = "https://marchea-black.vercel.app";
const token = "payPointToken_abcdefghijklmnop";
const urlRecord = (url: string) => ({ recordType: "url", data: new DataView(new TextEncoder().encode(url).buffer) });

test("a till QR code on this site opens its payment page", () => {
  assert.equal(payPathFromCode(`${origin}/payer/e/${token}`, origin), `/payer/e/${token}`);
});

test("a code for another website never opens", () => {
  assert.equal(payPathFromCode(`https://evil.example/payer/e/${token}`, origin), null);
  assert.equal(payPathFromCode(`${origin}/compte`, origin), null);
});

test("the till's NFC link (phone or sticker) opens its payment page", () => {
  assert.equal(payPathFromNdefRecords([{ recordType: "text", data: new DataView(new ArrayBuffer(0)) }, urlRecord(`${origin}/payer/e/${token}`)], origin), `/payer/e/${token}`);
});

test("an NFC tag of another website is ignored", () => {
  assert.equal(payPathFromNdefRecords([urlRecord(`https://evil.example/payer/e/${token}`)], origin), null);
  assert.equal(payPathFromNdefRecords([], origin), null);
});
