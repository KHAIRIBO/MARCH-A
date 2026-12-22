# MARCHA Wallet on iPhone (iOS 16.4+) — design

**Date:** 2026-12-22 · **Status:** approved by the user ("oui")

## Intent
The user wants NFC payments on an iPhone 8 (iOS 16). Safari can never do NFC, so the only way is a native
iPhone build of the existing Expo app. An iPhone can **read** NFC inside an app (iPhone 7 and later) but can
never **emit** it, so the iPhone is a customer phone: it reads the shop's NFC sticker or the Android employee
phone (badge / Mode caisse).

## What the user gets on iPhone
- Everything the Android app has: login, balance, history, profile, send, receive, recharge, QR payment.
- **Pay with NFC**: a "Scanner le NFC" button opens Apple's "Ready to Scan" sheet; touching the sticker or the
  Android employee phone opens the payment, exactly like on Android. Apple requires the button press.
- Same for **Envoyer → Toucher** (reading the receiver's Android phone).
- **Receive by NFC, Mode caisse NFC, phone pay badge**: impossible on iPhone; those screens show the QR code
  with "Un iPhone ne peut pas servir de badge NFC".
- **In-app APK update**: Android only; iPhone updates come from TestFlight / the App Store.

## Constraints
- Expo SDK 58 requires iOS 16.4 at least: the iPhone 8 must be updated to iOS 16.4–16.7.
- No Mac: EAS Build compiles in the cloud. The user owns the Apple Developer account (99 $/year) and the
  Expo account, and runs the commands that ask for the Apple password and 2FA code.
- Android behaviour must not change.
- NFC on iOS: NFCTagReaderSession (react-native-nfc-manager `requestTechnology(Ndef)`), entitlement `TAG` only
  (the `NDEF` value is refused by recent Xcode), ISO 7816 select identifier `D2760000850101` so the iPhone
  can read the Android phone's emulated NDEF tag.
- The API URL comes from `eas.json` (`EXPO_PUBLIC_API_URL`), since `.env` is not uploaded to EAS.

## Approaches
1. **Same Expo app, built for iOS with EAS (chosen).** One codebase; a few platform branches.
2. A separate native Swift app: duplicate everything, needs a Mac. Rejected.
3. A web App Clip / PWA: cannot read NFC on iPhone 8. Rejected.

## Decisions left to the builder
Exact wording of the iPhone hints, the font family name on iOS ("Nunito Sans", read from the font files).
