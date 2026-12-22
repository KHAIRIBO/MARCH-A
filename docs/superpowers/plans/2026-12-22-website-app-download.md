# Website app download Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Offer the newest MARCHA Wallet APK on the profile page, on a public /application page and in the footer.

**Architecture:** A pure helper turns the `/api/app/latest` answer into what to show; one React component
fetches it and renders the card in two sizes; App.tsx adds the route and the footer link.

**Tech Stack:** React 19 + Vite, node:test via tsx, plain CSS.

**Spec:** docs/superpowers/specs/2026-12-22-website-app-download-design.md

## Global Constraints
- French copy, every new string translated in `src/i18n.ts` (Tunisian Arabic).
- Only https APK links; main = arm64-v8a, else armeabi-v7a; legacy link only when both exist.
- No server or publish-script change.

## Review Focus
- Server answers 404 NO_RELEASE → "Bientôt disponible", no button, no error text.
- Server or network error → same calm "Bientôt disponible" state, never a crash.
- A manifest with a non-https URL or an unknown ABI only → no button.
- iPhone → no download button, Android-only line.
- Arabic (RTL) layout of the card.

### Task 1: `src/app-download.ts` helper
**Files:** Create `src/app-download.ts`, `src/app-download.test.ts`; Modify `src/nfc-badge.ts` (reuse the iOS check).
**Produces:** `appDownloads(release: unknown): AppDownloads | null`, `megabytes(bytes: number): string`,
`isAppleMobile(userAgent: string, maxTouchPoints: number): boolean`.
- [ ] Tests: arm64+armv7 → main arm64, legacy armv7; armv7 only → main armv7, legacy null; http URL or no known ABI → null;
      `megabytes(27880172)` → "28 Mo"; iPhone and iPad-desktop UA → true, Android/Windows → false.
- [ ] Run `npx tsx --test src/app-download.test.ts` → fails (module missing); implement; passes; nfc-badge tests still pass.

### Task 2: `src/AppDownload.tsx` + CSS + wiring
**Files:** Create `src/AppDownload.tsx`; Modify `src/CustomerDashboard.tsx`, `src/App.tsx`, `src/i18n.ts`, `src/styles.css`.
- [ ] `AppDownloadCard({ t, size }: { t: (s: string) => string; size: "card" | "page" })`: GET `/api/app/latest`,
      states loading / ready / none; iPhone line; `<details>` with the 3 steps.
- [ ] Profile overview: card under the stats. App.tsx: view `"app"` at `/application` (readLocation + View type +
      render), footer link. Arabic strings.
- [ ] Verify: `npx tsc -b`, `npx tsx --test src/*.test.ts`, `npx vite build`; look at the page in a browser.
- [ ] Commit spec, plan and code; push branch + main.
