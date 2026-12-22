# MARCHA Wallet iPhone build Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Make the Expo wallet app build and work on iPhone (iOS 16.4+), with NFC reading by button.
**Architecture:** Keep the Android NFC loop; add a one-shot iOS read behind the same TagDriver idea, a hook that
picks auto (Android) or button (iOS), iOS wording, and the iOS/EAS configuration.
**Tech Stack:** Expo SDK 58, react-native-nfc-manager 4.3, Jest (jest-expo runs as iOS by default), EAS Build.
**Spec:** docs/superpowers/specs/2026-12-22-wallet-iphone-design.md

## Global Constraints
- Android behaviour unchanged (reader-mode loop, HCE, APK updater).
- iOS: NFC read only after a button press; never registerTagEvent (it would open a second sheet).
- Copy in French.

## Review Focus
- User cancels the iOS sheet or it times out → back to the button, no error, no new sheet popping up.
- A non-MARCHA tag on iOS → the sheet says so, no navigation.
- Leaving the screen while the sheet is open → session cancelled.
- Screens after a read (pay/[token], send/confirm) must not open an NFC sheet on iOS (holdReaderMode no-op).
- Font family on iOS must match the TTF family ("Nunito Sans"), or text falls back to the system font.

### Task 1: one-shot read (`src/nfc/read-loop.ts`, `src/nfc/nfc.ts`)
- [ ] Tests for `readLinkOnce(driver: OnceDriver, hosts, signal): Promise<MarchaLink>`: MARCHA link → resolves and
      `driver.done(...)`; other tag → `driver.fail("Ce n'est pas un badge MARCHA.")` + `NfcNotMarchaError`;
      wait rejected (cancel/timeout) → `NfcAbortedError`; abort → `driver.cancel()` + `NfcAbortedError`.
- [ ] Implement; in nfc.ts add `nfcNeedsButton` (iOS), `readMarchaTagOnce`, and make `holdReaderMode` a no-op on iOS.

### Task 2: `useTagReader` hook + pay/send screens
- [ ] Tests (manual=false: reads on focus and opens the link; manual=true: nothing until `start()`, then opens;
      cancelled read → `reading` back to false).
- [ ] Use it in `pay/index.tsx` and `send/index.tsx`; iOS shows a "Scanner le NFC" button under the pulse.

### Task 3: iPhone wording + font
- [ ] `fontFamilyFor(os)` → "Nunito Sans" on iOS, "NunitoSans" elsewhere (test both); NfcOffNotice says
      "Un iPhone ne peut pas servir de badge NFC" for unsupported emulation on iOS; home caisse subtitle by `isHceSupported()`.

### Task 4: iOS configuration + docs
- [ ] app.json `ios` (bundleIdentifier tn.marcha.wallet, supportsTablet false, ITSAppUsesNonExemptEncryption false),
      NFC plugin `selectIdentifiers: ["D2760000850101"]`, `includeNdefEntitlement: false`, Face ID text, iOS fonts.
- [ ] eas.json (production profile, remote build numbers, EXPO_PUBLIC_API_URL). README "Version iPhone".
- [ ] Verify `npx expo config --type introspect -p ios` shows NFCReaderUsageDescription, select identifiers,
      entitlement TAG, fonts; `npx jest`, `npx tsc --noEmit`, `npx expo lint`; commit + push.
