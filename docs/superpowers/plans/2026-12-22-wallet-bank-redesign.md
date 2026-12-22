# Wallet bank-style redesign: plan

Spec: docs/superpowers/specs/2026-12-22-wallet-bank-redesign-design.md. Inline execution, mobile/ only.
Checks for every task: `npx jest`, `npx tsc --noEmit`, `npx expo lint`.

1. Palette and shared parts: new light/dark palettes in src/theme.ts (keep the Palette keys; hero/warm/accent mapped
   to the new neutral/green values), Button (radius 12; secondary = surface + border), Field (radius 12, height 52,
   label in text colour), Card (radius 16), Header (bordered round back button, centred title, optional no-back).
2. Tabs: src/app/(app)/(tabs)/_layout.tsx with expo-router Tabs (Accueil / Historique / Profil, lucide icons);
   move index, history, profile into (tabs); history and profile use the header without a back button.
3. Home per spec; `maskedAccountNumber(n)` in src/lib/account-number.ts ("•• " + last 4), tested.
4. Login and register per spec.
5. TapPulse (rings), SuccessAnimation (no confetti; test: no confetti piece, Khairi still shown), ActivityList empty
   state without Khairi (test), credit icon colours.
6. The rest: lock screen on the background colour with the mark, Khairi removed from caisse and update screen,
   QR viewfinder white, remove Confetti/LogoCard and their tests; version 1.2.0.
7. Build v4 (sync src + modules + app.json, prebuild without --clean for the version, Gradle --no-daemon), split,
   sign, verify, send.
