# MARCHA Wallet Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the Android app the MARCHA identity (logo, icon, splash, Nunito Sans, orange accent), Reanimated animations and the Khairi character, then ship APK versionCode 2.

**Architecture:** Brand images are generated once from `public/marcha-logo-full.png` and `public/khairi.png` into `mobile/assets/images/` (done before Task 1 with a local sharp + background-removal script outside the repo). A `Text` wrapper applies the embedded Nunito Sans family; small motion primitives (`PressableScale`, `Floating`, `CountUpText`, `Confetti`) and a `Khairi` component are composed into the existing screens without changing any flow.

**Tech Stack:** Expo SDK 58, React Native 0.88, react-native-reanimated 4.7.1 (already installed), react-native-svg (installed), expo-font config plugin, Jest (jest-expo) + @testing-library/react-native.

**Spec:** `docs/superpowers/specs/2026-12-22-marcha-wallet-redesign-design.md`

## Global Constraints

- Never edit `mobile/android/` by hand; icons, splash and fonts go through `app.json`.
- No server, database, route, rule or error-text change.
- Entrance animations under 600 ms; no animation delays or blocks a money button.
- With Android "reduce motion" on, elements appear in place without movement (Reanimated `useReducedMotion()` / `ReduceMotion.System`).
- Logo keeps its cream background `#FEF4DC` and always sits on a cream surface (light and dark mode).
- Khairi is only moved (float, jump, appear), never redrawn.
- Release: same signing key, `versionCode` 2, two per-ABI APKs under 30 MB.

## Review Focus

- Dark mode: logo card, Khairi bubble and orange accents stay readable on `#0C1A13`.
- Reduce motion on: balance shows its final value at once; confetti is not rendered; Khairi does not bob.
- Balance hidden (eye toggle): the count-up must not reveal digits while hidden.
- Small screens (360 dp wide): Khairi and his bubble never cover a field or the main button on login/register.
- Very large balances (e.g. 12 345 678,900 DT) fit the card without clipping during and after the count-up.

---

### Task 1: Brand assets, splash, icons and font in the app config

**Files:**
- Modify: `mobile/app.json`
- Create: `mobile/assets/fonts/NunitoSans-{Regular,SemiBold,Bold,ExtraBold,Black}.ttf`, `mobile/assets/fonts/OFL.txt`
- Already generated: `mobile/assets/images/{icon,android-icon-foreground,android-icon-background,android-icon-monochrome,splash-icon,favicon,marcha-mark,khairi,khairi-bust}.png`, `marcha-logo.jpg`

- [ ] Step 1: Save the full logo as `marcha-logo.jpg` (quality 88) instead of the 746 KB PNG.
- [ ] Step 2: `app.json`: `android.versionCode` 2; `adaptiveIcon.backgroundColor` `#FEF4DC`; splash plugin `backgroundColor` `#FEF4DC`, `imageWidth` 220; add the `expo-font` plugin with `android.fonts: [{ fontFamily: "NunitoSans", fontDefinitions: [400, 600, 700, 800, 900 → the five files] }]`.
- [ ] Step 3: Verify: `npx expo prebuild -p android --no-install` → Expected: exit 0, `android/app/src/main/res/font/` holds the five fonts and an XML family named `nunitosans`, mipmap icons are regenerated.
- [ ] Step 4: Commit.

### Task 2: Theme accents and the brand Text

**Files:**
- Modify: `mobile/src/theme.ts` (add `brand.orange` `#F3741A`, `brand.logoCream` `#FEF4DC`, palette keys `warm` and `logoSurface`)
- Create: `mobile/src/components/text.tsx` — `export function Text(props: TextProps)` and `export const fontFamily = "NunitoSans"`
- Modify: the 16 files importing `Text` from `react-native` → import it from `@/components/text`; `Field` in `ui.tsx` sets `fontFamily` on its `TextInput`
- Test: `mobile/src/components/text.test.tsx`

- [ ] Step 1: Failing test: `Text` renders its children with `fontFamily: "NunitoSans"` in the flattened style, and a caller's `fontWeight: "800"` and colour survive.
- [ ] Step 2: Run `npx jest src/components/text.test.tsx` → Expected: FAIL (module not found).
- [ ] Step 3: Implement `text.tsx`; switch the imports.
- [ ] Step 4: Run `npx jest`, `npx tsc --noEmit`, `npx expo lint` → Expected: all green.
- [ ] Step 5: Commit.

### Task 3: Motion primitives

**Files:**
- Create: `mobile/src/lib/motion.ts` — `easeOutCubic(t: number): number`, `countUpValue(target: number, progress: number): number` (rounded to millimes, never above target), `confettiPieces(count: number, seed: number): { x: number; delay: number; rotate: number; color: "green" | "orange" | "lime" }[]` (deterministic)
- Create: `mobile/src/components/motion.tsx` — `PressableScale`, `Floating`, `CountUpText({ value, format, hidden })`, `Confetti({ count })`
- Create: `mobile/jest.setup.js` (Reanimated mock) and register it in `package.json` `jest.setupFiles`
- Test: `mobile/src/lib/motion.test.ts`, `mobile/src/components/motion.test.tsx`

- [ ] Step 1: Failing tests:
  - `easeOutCubic(0) = 0` and `easeOutCubic(1) = 1`.
  - `countUpValue(12.5, 0) = 0`, `countUpValue(12.5, 1) = 12.5`, `countUpValue(12.5, 0.5)` lies between them and is a whole number of millimes.
  - `confettiPieces(16, 7)` returns the same list twice, with 16 pieces and only the three colours.
  - `CountUpText` with reduce motion shows the final formatted value at once.
  - `CountUpText` with `hidden` shows only the mask (no digits).
  - `Confetti` renders nothing with reduce motion.
- [ ] Step 2: Run `npx jest src/lib/motion.test.ts src/components/motion.test.tsx` → Expected: FAIL.
- [ ] Step 3: Implement with Reanimated (`withSpring` press scale 0.96, `withRepeat` ±6 dp float, `requestAnimationFrame` count-up over 700 ms).
- [ ] Step 4: Run the full suite, tsc and lint → Expected: green.
- [ ] Step 5: Commit.

### Task 4: Khairi and his speech bubble

**Files:**
- Create: `mobile/src/components/khairi.tsx` — `Khairi({ pose: "full" | "bust", height, motion: "float" | "jump" | "none", message?: string })`
- Test: `mobile/src/components/khairi.test.tsx`

- [ ] Step 1: Failing tests:
  - The image has the accessibility label « Khairi, la mascotte MARCHA ».
  - A `message` renders in the bubble; without a message there is no bubble.
- [ ] Step 2: Run the test → Expected: FAIL.
- [ ] Step 3: Implement (image from `assets/images/khairi(-bust).png`, `Floating` for float, a spring hop for jump).
- [ ] Step 4: Full suite, tsc, lint → Expected: green.
- [ ] Step 5: Commit.

### Task 5: Screens

**Files:**
- Modify: `mobile/src/app/login.tsx`, `mobile/src/app/register.tsx` — logo card (`marcha-logo.jpg` on `logoSurface`), staggered `FadeInDown` entrance, Khairi (full, float) with « Salut ! Connecte-toi avec ton compte MARCHA » (register: « Bienvenue chez MARCHA ! »)
- Modify: `mobile/src/app/(app)/index.tsx` — header with `marcha-mark.png`, balance via `CountUpText` (respects hidden), orange swoosh (react-native-svg) on the card, staggered actions in `PressableScale`
- Modify: `mobile/src/components/success-animation.tsx` — Khairi bust with jump next to the check, `Confetti`
- Modify: `mobile/src/components/activity-list.tsx` — empty state: Khairi bust + « Ton premier achat apparaîtra ici »
- Modify: `mobile/src/components/ui.tsx` — `Button` wrapped in `PressableScale`
- Test: `mobile/src/components/activity-list.test.tsx`, `mobile/src/components/success-animation.test.tsx`

- [ ] Step 1: Failing tests:
  - Empty `ActivityList` shows Khairi and « Ton premier achat apparaîtra ici ».
  - `SuccessAnimation` shows its title, its amount and Khairi.
- [ ] Step 2: Run them → Expected: FAIL.
- [ ] Step 3: Implement the screens.
- [ ] Step 4: Full suite, tsc, lint, expo-doctor → Expected: green.
- [ ] Step 5: Commit.

### Task 7: Mode Caisse (NFC till on the employee's phone)

Order: Tasks 7 and 8 run before Task 6 (the APK is built last).

**Files:**
- Create: `mobile/src/caisse/keypad.ts` — `pressKey(current: string, key: string): string`, `keypadAmount(text: string): number | null` (0.001–5000), `isCashier(roles: string[]): boolean`
- Create: `mobile/src/app/(app)/caisse.tsx` — keypad → waiting (HCE + QR + Annuler) → paid (SuccessAnimation) → keypad
- Modify: `mobile/src/app/(app)/index.tsx` — « Mode caisse » entry for cashiers
- Test: `mobile/src/caisse/keypad.test.ts`, `mobile/src/app/(app)/caisse.test.tsx`

- [ ] Step 1: Failing tests: keypad rules (one comma, 3 decimals, back, no leading zeros, 5000 max); isCashier (employee, admin yes; customer no); the screen posts the amount, emits `<apiUrl>/payer/e/<token>`, shows « Paiement accepté » when the poll returns paid, and Annuler posts cancel and stops emitting.
- [ ] Step 2: Run → Expected: FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Full suite, tsc, lint → green. Commit.

### Task 8: Website camera decoder fallback

**Files:**
- Create: `src/barcode.ts` — `createBarcodeDetector(formats: string[]): Promise<Detector | null>` (native when present, else the `barcode-detector` ponyfill with its wasm served from the site)
- Modify: `src/ShopTerminal.tsx`, `src/PaymentShared.tsx` — use it
- Test: `src/barcode.test.ts` (node:test, like the other web tests)

- [ ] Step 1: Failing test: native detector used when `BarcodeDetector` exists; ponyfill used otherwise.
- [ ] Step 2: Run → FAIL. Step 3: Implement. Step 4: web tests, `tsc -b`, `vite build` → green. Commit (no push: the owner pushes).

### Task 6: Visual check and APK

- [ ] Step 1: Temporary preview route (not committed). Render on Expo web (`npx expo start --web`): login, home with sample data, a success screen, empty history. Screenshot each at 390×844 with headless Edge, light and dark, and send them to the owner.
- [ ] Step 2: Fresh `C:\mw` copy, `npm ci`, prebuild, release build with the MARCHA_* properties, `-Pexpo.android.cmakeObjectPathMax=240` and `-Pexpo.useLegacyPackaging=true`. Split per ABI, zipalign, apksigner, verify (same SHA-256 `10:A2:31:…:72:4E`, versionCode 2).
- [ ] Step 3: Send both APKs.
