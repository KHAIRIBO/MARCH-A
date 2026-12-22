# MARCHA Wallet Android — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Android wallet app for MARCHA credit (pay in shop, receive, send to other customers by NFC tap or account number) on the existing Supabase database and Express server, plus the server, database and admin changes it needs.

**Architecture:** Part 1 extends the Express server and Supabase (bearer auth for the app, a `wallet_transfer` SQL function with per-user daily limits and auto account numbers, `/api/transfers`, admin limit field, `/recevoir` web page). Part 2 is a new Expo / React Native app in `mobile/` that talks only to the Express API; NFC uses `react-native-nfc-manager` (read) and `react-native-hce` (emulate an NDEF tag carrying a 2-minute single-use receive link).

**Tech Stack:** Express 5 + zod + Supabase (plpgsql), node:test via tsx; React 18 web (Vite); Expo SDK (current) + expo-router + TypeScript, Jest (jest-expo).

**Spec:** `docs/superpowers/specs/2026-12-22-marcha-wallet-android-design.md`

## Global Constraints

- Credit stays virtual: no real money, no withdrawal, no payment gateway.
- Every money movement happens inside a `SECURITY DEFINER` SQL function granted only to `service_role`; revoke from `PUBLIC`, `anon`, `authenticated`.
- The caller's identity always comes from the verified session (cookie or `Authorization: Bearer`), never from the request body.
- **Migrations are applied by the user, by hand, in the Supabase SQL editor.** Never run a migration or write to the database yourself. Migrations only add things and are safe to replay (`IF NOT EXISTS`, `CREATE OR REPLACE`); each ends with a commented rollback section.
- Default daily send limit: **100 DT** per user (`transferDailyLimitTnd`), admin-editable from **0 to 10 000 DT**, 3 decimals max; **0 = sends blocked**. The limit is a per-day total (Tunis calendar day, `Africa/Tunis`), so one send cannot exceed it either.
- Account number: **10 digits**, displayed `XXXX XXXX XX`, last digit is a Luhn check digit, first digit non-zero, generated automatically, never changes.
- Receive / lookup tokens: valid **2 minutes**, single use, only the SHA-256 hash is stored.
- Transfer note ≤ **80** characters. Amount > 0 with at most 3 decimals.
- Rate limits: lookups **10 per 15 min** per account; sends **10 per minute** per account.
- Shown recipient identity: first name + last-name initial only ("Sami B.").
- All user-facing text in French; amounts shown as `124,500 DT`.
- Transfers are never counted as sales or cash in Finances (`finance_summary` must stay unchanged in totals).
- App: Android only, package id `tn.marcha.wallet`, brand colors from `tailwind.config.js` (`forest #123D2B`, `green #218653`, `soft #68B984`, `lime #B5D96B`, `cream #F7F6EF`, `ink #17231D`, `muted #5B6B62`, `pale #E6EEE7`), light and dark themes.
- The website keeps working exactly as today (cookies unchanged).

## Review Focus

- **Network drops after "Envoyer" is pressed and the user retries** → the same `clientRequestId` is reused and the server returns the first result (`replayed: true`); the user sees one success and one debit. Test: Task 2 (SQL replay), Task 13 (app reuses the id).
- **The receiver's 2-minute token expires while the sender is typing the amount** → a clear French message "La demande a expiré, approchez à nouveau les téléphones" and a way back to the tap step, no debit. Test: Task 2 (`TOKEN_EXPIRED`), Task 8 (error-code mapping).
- **The admin lowers a limit below what the user already sent today** → remaining shows `0,000 DT`, never negative, and sends are refused with `DAILY_LIMIT`. Test: Task 4 (`remainingToday`), Task 2.
- **Amount typed with a comma or too many decimals** ("10,5", "10.5555", "-3", "") → "10,5" means 10.500; the others are refused before any request. Test: Task 1 (`parseAmountTnd`), Task 8 (`parseTndInput`).
- **NFC is missing or turned off** → the Pay / Send / Receive screens say so and offer the QR and account number; nothing crashes. Test: Task 11 (`nfcAvailability` mapping).

---

# Part 1 — Server, database, web

### Task 1: Pure transfer helpers

**Files:**
- Create: `server/src/transfers-core.ts`
- Test: `server/src/transfers-core.test.ts`
- Modify: `package.json` (append the test file to `test:server`)

**Interfaces:**
- Produces:
  - `luhnCheckDigit(payload: string): number`
  - `isValidAccountNumber(value: string): boolean` (accepts spaces, exactly 10 digits, first ≠ 0, Luhn OK)
  - `normalizeAccountNumber(value: string): string` (digits only)
  - `formatAccountNumber(value: string): string` → `"4821 7390 10"`
  - `parseAmountTnd(value: unknown): number | null` (number or string; `,` or `.` decimal; > 0; ≤ 3 decimals; ≤ 10000)
  - `remainingToday(limitTnd: number, sentTodayTnd: number): number` (never < 0, rounded to 3 decimals)
  - `shortName(firstName: string | null, lastName: string | null): string` → `"Sami B."`
  - `transferErrors: KnownError[]` and `matchTransferError(message: string)` — same shape as `paymentErrors` in `server/src/payments-core.ts` (export `KnownError` from there)
  - `generateTransferToken(): string` (32 bytes, base64url, matches `/^[A-Za-z0-9_-]{24,64}$/`) and `hashTransferToken(token: string): string` (hex SHA-256)

- [ ] **Step 1: Write the failing tests**

```ts
test("Luhn account numbers", () => {
  assert.equal(luhnCheckDigit("482173901"), 0);
  assert.equal(isValidAccountNumber("4821 7390 10"), true);
  assert.equal(isValidAccountNumber("4821739015"), false);   // wrong check digit
  assert.equal(isValidAccountNumber("0821739010"), false);   // leading zero
  assert.equal(isValidAccountNumber("482173901"), false);    // 9 digits
  assert.equal(formatAccountNumber("4821739010"), "4821 7390 10");
});
test("amounts", () => {
  assert.equal(parseAmountTnd("10,5"), 10.5);
  assert.equal(parseAmountTnd(12.345), 12.345);
  for (const bad of ["10.5555", "-3", "0", "", "abc", 10001, null]) assert.equal(parseAmountTnd(bad), null);
});
test("remaining never negative", () => {
  assert.equal(remainingToday(100, 40), 60);
  assert.equal(remainingToday(50, 80), 0);
  assert.equal(remainingToday(0, 0), 0);
});
test("short name", () => {
  assert.equal(shortName("Sami", "Ben Ali"), "Sami B.");
  assert.equal(shortName("Sami", null), "Sami");
});
test("transfer errors map to HTTP", () => {
  for (const [code, status] of [["TOKEN_EXPIRED", 409], ["TOKEN_USED", 409], ["TOKEN_INVALID", 404], ["RECIPIENT_NOT_FOUND", 404], ["CANNOT_SEND_SELF", 409], ["AMOUNT_MISMATCH", 409], ["DAILY_LIMIT", 409], ["TRANSFERS_DISABLED", 403], ["RECIPIENT_INACTIVE", 409], ["INSUFFICIENT_BALANCE", 409]] as const)
    assert.deepEqual([matchTransferError(`ERROR: ${code}`)?.code, matchTransferError(`ERROR: ${code}`)?.status], [code, status]);
});
test("tokens", () => {
  const token = generateTransferToken();
  assert.match(token, /^[A-Za-z0-9_-]{24,64}$/);
  assert.equal(hashTransferToken(token), hashTransferToken(token));
  assert.equal(hashTransferToken(token).length, 64);
});
```

- [ ] **Step 2: Run** `npx tsx --test server/src/transfers-core.test.ts` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `server/src/transfers-core.ts`. Messages in English like `paymentErrors`. `DAILY_LIMIT` message: "This send is above your daily limit."
- [ ] **Step 4: Run** `npm run test:server` — Expected: all PASS.
- [ ] **Step 5: Commit** `feat(transfers): pure helpers for account numbers, amounts and errors`

---

### Task 2: Migration `20261222120000_wallet_transfers.sql` + SQL test

**Files:**
- Create: `supabase/migrations/20261222120000_wallet_transfers.sql`
- Create: `supabase/tests/wallet_transfer_test.sql`

**Interfaces:**
- Produces (database):
  - `User.accountNumber text UNIQUE` (filled for all rows, then `SET NOT NULL`), `User.transferDailyLimitTnd numeric(12,3) NOT NULL DEFAULT 100 CHECK (>= 0)`
  - `public.account_number_luhn(p_payload text) RETURNS int`, `public.generate_account_number() RETURNS text` (9 random digits, first 1–9, + Luhn; loop until unused), trigger `User_account_number_default` `BEFORE INSERT` filling `accountNumber` when null
  - Table `WalletTransfer` (`id text PK default gen_random_uuid()::text`, `senderUserId`, `recipientUserId` → `User(id)`, `amountTnd numeric(12,3) CHECK (> 0)`, `note text CHECK (char_length <= 80)`, `method text CHECK IN ('nfc','qr','account')`, `clientRequestId text NOT NULL`, `createdAt timestamptz default now()`), unique `(senderUserId, clientRequestId)`, index `(senderUserId, createdAt DESC)`
  - Table `ReceiveToken` (`id`, `tokenHash text UNIQUE`, `userId` (recipient), `kind text CHECK IN ('receive','lookup')`, `issuedToUserId text NULL` (sender, for `lookup`), `amountTnd numeric(12,3) NULL`, `expiresAt`, `usedAt`, `createdAt`)
  - `WalletTransaction.transferId text`, type check extended with `'transfer_out','transfer_in'`, unique partial indexes on `transferId` per type
  - RLS enabled on both new tables, no policies (server only)
  - `public.wallet_transfer(p_sender_id text, p_token_hash text, p_amount numeric, p_method text, p_client_request_id text, p_note text) RETURNS jsonb` → `{ transferId, amountTnd, senderBalanceTnd, recipientUserId, recipientFirstName, recipientLastName, replayed }`
  - `public.transfer_sent_today(p_user_id text) RETURNS numeric` (sum of `WalletTransfer.amountTnd` since start of today, Tunis)

**`wallet_transfer` order of operations** (the part the signature does not decide):
1. Existing `(sender, clientRequestId)` → return it with `replayed: true` (balance read from `User`).
2. `SELECT … FROM ReceiveToken WHERE tokenHash = p_token_hash FOR UPDATE`. Missing → `TOKEN_INVALID`; `usedAt` set → `TOKEN_USED`; `expiresAt < now()` → `TOKEN_EXPIRED`; `kind = 'lookup' AND issuedToUserId <> p_sender_id` → `TOKEN_INVALID`; `amountTnd` set and ≠ `p_amount` → `AMOUNT_MISMATCH`.
3. Recipient = token `userId`; equal to sender → `CANNOT_SEND_SELF`. Amount ≤ 0 or scale > 3 → `INVALID_AMOUNT`.
4. Lock both `User` rows `ORDER BY id FOR UPDATE`. Recipient inactive → `RECIPIENT_INACTIVE`. Sender `transferDailyLimitTnd = 0` → `TRANSFERS_DISABLED`; `transfer_sent_today(sender) + p_amount > limit` → `DAILY_LIMIT`.
5. Mark the token used, insert `WalletTransfer`, `wallet_apply_ref(sender, -amount, 'transfer_out', reference, NULL, NULL, sender, NULL)` then the `transfer_in` one, then set `transferId` on both new `WalletTransaction` rows (or extend the insert — implementer's choice; `wallet_apply_ref` signature must not change for existing callers).
6. Grant `EXECUTE` on `wallet_transfer`, `transfer_sent_today`, `generate_account_number` to `service_role` only.

- [ ] **Step 1: Write** `supabase/tests/wallet_transfer_test.sql` in the style of `supabase/tests/pos_payments_test.sql` (`BEGIN … ROLLBACK`, creates its own users, `RAISE NOTICE 'PASS …'`). Cases, each a `PASS` line: normal transfer moves 30 DT both ways; replay same `clientRequestId` → one debit, `replayed = true`; insufficient balance; send to self; expired token; used token; lookup token used by another sender → `TOKEN_INVALID`; fixed-amount mismatch; daily limit (limit 100, send 60 then 50 → second `DAILY_LIMIT`); limit lowered to 20 after sending 60 → `DAILY_LIMIT`; limit 0 → `TRANSFERS_DISABLED`; new user gets a valid 10-digit account number; `finance_summary` totals unchanged by a transfer; `anon` cannot execute `wallet_transfer`.
- [ ] **Step 2: Write the migration** as specified above, with the rollback section commented at the end.
- [ ] **Step 3: Static check** — `npx tsx server/src/security-audit.ts` still runs (no regression), and grep the migration: every `CREATE FUNCTION` has `SECURITY DEFINER`, `SET search_path = public, pg_temp`, and a matching `REVOKE … FROM PUBLIC, anon, authenticated`.
- [ ] **Step 4: Stop and ask the user** to apply the migration and run the test file in the Supabase SQL editor. Expected: 14 `PASS` lines. Do not continue to Task 4 until they confirm.
- [ ] **Step 5: Commit** `feat(db): wallet transfers, account numbers and per-user daily limits`

---

### Task 3: Bearer auth and mobile auth routes

**Files:**
- Modify: `server/src/middleware/auth.ts`, `server/src/routes/auth.ts`, `server/src/app.ts` (CORS `allowedHeaders` add `Authorization`)
- Create: `server/src/bearer.ts`, Test: `server/src/bearer.test.ts`

**Interfaces:**
- Produces:
  - `readBearerToken(header: string | undefined): string | null` (case-insensitive `Bearer `, token `/^[A-Za-z0-9._-]{20,4096}$/`)
  - `requireUser`: when a bearer token is present it is used **instead of** cookies; no refresh, no cookie writes; invalid → 401 `INVALID_SESSION`
  - `POST /api/auth/mobile/login` `{ email, password }` → `{ user: { id, email, firstName, lastName, roles }, accessToken, refreshToken, expiresAt }` (same limiter, legacy migration and `logLogin` as `/login`; extract the shared part into one function, do not copy it)
  - `POST /api/auth/mobile/refresh` `{ refreshToken }` → `{ accessToken, refreshToken, expiresAt }`; 401 `INVALID_SESSION` on failure
  - `POST /api/auth/mobile/logout` (bearer) → `{ ok: true }`, revokes with Supabase `admin.signOut`

- [ ] **Step 1: Failing tests** — `readBearerToken("Bearer abc.def-ghi_jkl012345678")` returns the token; `"bearer x"` (too short), `"Basic …"`, `undefined`, `"Bearer "` → `null`.
- [ ] **Step 2: Run** `npx tsx --test server/src/bearer.test.ts` — FAIL.
- [ ] **Step 3: Implement** helper, middleware branch, routes; add test to `test:server`.
- [ ] **Step 4: Verify** `npm run test:server && npm run typecheck:server` PASS; then with `npm run dev:api`: `curl -s -XPOST localhost:<port>/api/auth/mobile/login -H 'content-type: application/json' -d '{"email":"…","password":"…"}'` returns tokens, and `curl -H "Authorization: Bearer <accessToken>" …/api/customer/wallet` returns the balance. Web login still sets cookies.
- [ ] **Step 5: Commit** `feat(auth): bearer tokens for the mobile app`

---

### Task 4: `/api/transfers` routes

**Files:**
- Create: `server/src/routes/transfers.ts`; Modify: `server/src/app.ts` (mount `app.use("/api/transfers", transfersRouter)` before `/api`), `server/src/activity.ts` (`logFailure` kind adds `"transfer"` → action `transfer_failed`, counted with the others), `server/src/payments-core.ts` (`suspiciousFailureCodes` adds `TOKEN_INVALID`, `TOKEN_USED`, `RECIPIENT_NOT_FOUND`, `CANNOT_SEND_SELF`)
- Test: extend `server/src/transfers-core.test.ts` with `publicReceiveUrl`

**Interfaces:**
- Consumes: Task 1 helpers, Task 2 SQL, Task 3 `requireUser`.
- Produces (all `requireUser`, all `Cache-Control: no-store`):
  - `publicReceiveUrl(origin: string, token: string): string` → `${origin}/recevoir/${token}`; origin = `config.CLIENT_ORIGIN`, or `https://${VERCEL_PROJECT_PRODUCTION_URL}` when set in production
  - `GET /me` → `{ accountNumber, dailyLimitTnd, sentTodayTnd, remainingTodayTnd }`
  - `POST /receive-token` `{ amountTnd?: number }` → `{ token, url, expiresAt }`; deletes the caller's unused `kind='receive'` tokens first
  - `GET /receive-token/:token` → `{ recipientName, amountTnd: number | null, expiresAt }` (404 `TOKEN_INVALID` / 409 `TOKEN_EXPIRED|TOKEN_USED`)
  - `POST /lookup-account` `{ accountNumber }` → `{ recipientRef, recipientName }`; invalid Luhn → 400 `ACCOUNT_NUMBER_INVALID` without a DB call; not found / inactive / self → 404 `RECIPIENT_NOT_FOUND` / 409 `CANNOT_SEND_SELF`; creates a `kind='lookup'` token with `issuedToUserId = caller`; limiter 10 / 15 min keyed by user
  - `POST /` `{ token: string, amountTnd, note?, method: 'nfc'|'qr'|'account', clientRequestId: uuid }` → `{ transferId, amountTnd, balanceTnd, recipientName, reference, replayed }`; limiter 10 / min keyed by user. Not replayed: `notify` sender ("Crédit envoyé", "X TND envoyés à Sami B. · MAR-…", link `/compte`) and recipient ("Crédit reçu", "X TND reçus de Karim T."), `logActivity` action `wallet_transfer`. On known error: `logFailure(request, "transfer", code)`. `PGRST202` → 503 `TRANSFER_MIGRATION_REQUIRED`.

- [ ] **Step 1: Failing test** — `publicReceiveUrl("https://marcha.tn", "abc")` → `"https://marcha.tn/recevoir/abc"`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** helper and router.
- [ ] **Step 4: Verify** `npm run test:server && npm run typecheck:server`; then manually with two test accounts and bearer tokens: create receive token (A), send 5 DT (B) → balances move, both notified; repeat the same body → `replayed: true`, no second debit; `GET /me` on B shows `remainingTodayTnd` 95.
- [ ] **Step 5: Commit** `feat(transfers): API for receive tokens, account lookup and sending`

---

### Task 5: History, receipts and web labels for transfers

**Files:**
- Modify: `server/src/routes/customer.ts` (`GET /wallet`), `server/src/receipts.ts`, `src/CustomerDashboard.tsx`

**Interfaces:**
- Produces: wallet rows gain `counterpartName: string | null` (for `transfer_in` / `transfer_out`, via `WalletTransfer` by `transferId`, one batched query); `GET /api/customer/wallet` also returns `accountNumber`. `walletTitles` adds `transfer_in: "Crédit reçu"`, `transfer_out: "Crédit envoyé"`; a transfer receipt's `description` is `"de Sami B."` / `"à Sami B."` plus the note. Web `walletTypes` adds `transfer_in` (deposit, `ArrowDownLeft`) and `transfer_out` (payment, `ArrowUpRight`); Mon compte shows "N° de compte 4821 7390 10".

- [ ] **Step 1: Implement** the three changes.
- [ ] **Step 2: Verify** `npm run typecheck:server && npx tsc -b`; with the Task 4 transfer, the web Mon compte history shows "Crédit envoyé · à Sami B." and the receipt opens.
- [ ] **Step 3: Commit** `feat(wallet): show transfers in history and receipts`

---

### Task 6: Admin per-user limit

**Files:**
- Modify: `server/src/routes/admin.ts` (`GET`/`PATCH /customers`), `src/AdminDashboard.tsx` (customers section)

**Interfaces:**
- Produces: `GET /api/admin/customers` selects `accountNumber`, `transferDailyLimitTnd` (as number); search also matches the account number with spaces removed. `PATCH /api/admin/customers/:id` body becomes `{ isActive?: boolean, transferDailyLimitTnd?: number }` (at least one; limit `0..10000`, ≤ 3 decimals via `parseAmountTnd` or explicit 0); a limit change logs `logActivity` action `transfer_limit_changed` with `{ fromTnd, toTnd }`. UI: column "N° de compte" (formatted) and, in the row/fiche, an input "Plafond d'envoi / jour (DT)" with Save, hint "0 = envois bloqués".

- [ ] **Step 1: Implement.** Keep the existing `isActive` behaviour unchanged.
- [ ] **Step 2: Verify** `npm run typecheck:server && npx tsc -b`; in the admin, set a test customer to 20 DT → Journal shows "transfer_limit_changed 100 → 20"; that customer's `GET /api/transfers/me` shows 20.
- [ ] **Step 3: Commit** `feat(admin): per-customer daily transfer limit`

---

### Task 7: `/recevoir/<token>` web page and security audit

**Files:**
- Modify: `src/App.tsx` (`readLocation`: `/^\/recevoir\/([A-Za-z0-9_-]+)$/` → view `receive`), Create: `src/ReceiveLanding.tsx`
- Modify: `server/src/security-audit.ts`

**Interfaces:**
- Produces: a page with the MARCHA logo, "Pour envoyer du crédit, ouvrez ce lien avec l'application MARCHA Wallet sur Android." and a button "Télécharger l'application" → `/app/marcha-wallet.apk`. No API call, nothing personal shown. The audit checks, with the public key, that `WalletTransfer` and `ReceiveToken` return no rows and that `wallet_transfer`, `transfer_sent_today`, `generate_account_number` cannot be called.

- [ ] **Step 1: Implement** both.
- [ ] **Step 2: Verify** `npx tsc -b`; open `http://localhost:5173/recevoir/abcdefghijklmnopqrstuvwx` → the page shows. `npm run audit:security` → all checks pass (after the migration is applied).
- [ ] **Step 3: Commit** `feat(web): receive landing page; audit covers transfers`

---

# Part 2 — Android app (`mobile/`)

### Task 8: Scaffold, theme and pure libraries

**Files:**
- Create: `mobile/` via `npx create-expo-app@latest mobile --template default` (TypeScript, expo-router), then trim the example screens
- Create: `mobile/src/theme.ts`, `mobile/src/lib/money.ts`, `mobile/src/lib/account-number.ts`, `mobile/src/lib/links.ts`, `mobile/src/lib/errors.ts`, tests beside each as `*.test.ts`
- Modify: root `.gitignore` (add `mobile/node_modules`, `mobile/android`, `mobile/.expo`), root `tsconfig.json` / Vite must not pick up `mobile/` (exclude it)

**Interfaces:**
- Produces:
  - `formatTnd(amount: number): string` → `"124,500 DT"` (3 decimals, comma, thin no-break space thousands: `"1 250,000 DT"`)
  - `parseTndInput(text: string): number | null` — same rules as server `parseAmountTnd`
  - `isValidAccountNumber`, `formatAccountNumber`, `normalizeAccountNumber` — same behaviour and the same test vectors as Task 1 (small copy on purpose: the app and server build separately)
  - `type MarchaLink = { kind: "pay"; token: string } | { kind: "receive"; token: string }` and `parseMarchaLink(url: string, allowedHosts: string[]): MarchaLink | null` — `/payer/e/<token>` → pay, `/recevoir/<token>` → receive; host must be allowed; token `/^[A-Za-z0-9_-]{24,64}$/`
  - `errorMessage(code: string | undefined): string` — French text per server code; at least `TOKEN_EXPIRED` → "La demande a expiré, approchez à nouveau les téléphones.", `DAILY_LIMIT` → "Cet envoi dépasse votre plafond du jour.", `TRANSFERS_DISABLED` → "Les envois sont bloqués sur votre compte. Contactez MARCHA.", `INSUFFICIENT_BALANCE` → "Crédit insuffisant.", `RECIPIENT_NOT_FOUND` → "Aucun compte avec ce numéro.", `CANNOT_SEND_SELF` → "Vous ne pouvez pas vous envoyer du crédit.", `ACCOUNT_NUMBER_INVALID` → "Numéro de compte incorrect, vérifiez les chiffres.", unknown → "Une erreur est survenue. Réessayez."
  - `theme.ts`: `colors.light` / `colors.dark` from the brand palette, spacing and radius scale

- [ ] **Step 1: Scaffold** and add deps: `npx expo install expo-router expo-secure-store expo-local-authentication expo-camera expo-haptics expo-crypto react-native-svg react-native-qrcode-svg` and `npm i react-native-nfc-manager react-native-hce`; dev: `jest-expo jest @types/jest`. `app.json`: name "MARCHA Wallet", `android.package` `tn.marcha.wallet`, `scheme` `marcha`, permissions `NFC`, plugins for nfc-manager and hce, `extra.apiUrl` from `EXPO_PUBLIC_API_URL`.
- [ ] **Step 2: Failing tests**

```ts
expect(formatTnd(124.5)).toBe("124,500 DT");
expect(parseTndInput("10,5")).toBe(10.5);
expect(parseTndInput("10.5555")).toBeNull();
expect(isValidAccountNumber("4821 7390 10")).toBe(true);
expect(parseMarchaLink("https://marcha.tn/payer/e/abcdefghijklmnopqrstuvwx", ["marcha.tn"])).toEqual({ kind: "pay", token: "abcdefghijklmnopqrstuvwx" });
expect(parseMarchaLink("https://evil.tn/recevoir/abcdefghijklmnopqrstuvwx", ["marcha.tn"])).toBeNull();
expect(errorMessage("TOKEN_EXPIRED")).toMatch(/expiré/);
expect(errorMessage("NOPE")).toBe("Une erreur est survenue. Réessayez.");
```

- [ ] **Step 3: Run** `cd mobile && npx jest` — FAIL. **Step 4: Implement.** **Step 5: Run** — PASS; `npx tsc --noEmit` clean.
- [ ] **Step 6: Commit** `feat(mobile): scaffold Expo app with theme and pure helpers`

---

### Task 9: API client, login / register, app lock

**Files:**
- Create: `mobile/src/api/client.ts` (+ `client.test.ts`), `mobile/src/auth/session.tsx`, `mobile/app/(auth)/login.tsx`, `mobile/app/(auth)/register.tsx`, `mobile/src/auth/lock.tsx`

**Interfaces:**
- Consumes: Task 3 routes, Task 8 `errorMessage`.
- Produces:
  - `class ApiError extends Error { code?: string; status: number }`
  - `createApi(deps: { baseUrl: string; getAccess(): string | null; refresh(): Promise<boolean>; onLoggedOut(): void; fetch?: typeof fetch })` → `{ get<T>(path), post<T>(path, body?) }`; on 401 calls `refresh()` once and replays; second 401 → `onLoggedOut()` and throws
  - `useSession()` → `{ user, status: "loading"|"signedOut"|"signedIn", login(email, password), register(input), logout(), api }`; refresh token in SecureStore key `marcha.refresh`, access token in memory only
  - `AppLock`: asks device auth (`expo-local-authentication`, PIN/pattern fallback allowed) on cold start and after 5 minutes in background; `confirmWithDevice(reason: string): Promise<boolean>` used before every payment and send

- [ ] **Step 1: Failing tests** (mock fetch): 401 then refresh OK → request replayed once and resolves; 401 then refresh fails → `onLoggedOut` called once, throws `ApiError` 401; error body `{ error: { code: "DAILY_LIMIT" } }` (check the real shape in `server/src/http.ts` `errorHandler`) → `ApiError.code === "DAILY_LIMIT"`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** client, session provider, screens (email, password; register adds first/last name, then logs in). **Step 4: Run** tests — PASS.
- [ ] **Step 5: Verify** on device / emulator: login with a real account against the dev server, kill and reopen the app → asks for fingerprint, stays signed in.
- [ ] **Step 6: Commit** `feat(mobile): session, API client and app lock`

---

### Task 10: Home, history, receipt, recharge

**Files:**
- Create: `mobile/app/(app)/index.tsx`, `mobile/app/(app)/history.tsx`, `mobile/app/(app)/receipt/[id].tsx`, `mobile/app/(app)/recharge.tsx`, `mobile/app/(app)/profile.tsx`, `mobile/src/components/*`

**Interfaces:**
- Consumes: `GET /api/customer/wallet` (with `counterpartName`, `accountNumber`), `GET /api/customer/wallet/transactions/:id/receipt`, `POST /api/customer/wallet/redeem`, `GET /api/transfers/me`.
- Produces: Home per spec §5.6 (greeting, balance hideable with a tap, Payer / Recevoir / Envoyer / Recharger, recent activity, pull to refresh, refresh every 20 s while focused); history with "Charger plus" (`before` cursor); receipt screen; recharge code input; profile with account number (copy / share), today's limit and remaining, logout.

- [ ] **Step 1: Implement** screens.
- [ ] **Step 2: Verify** on device: balance and history match the website for the same account; a recharge code works; a transfer row reads "Crédit reçu · de Sami B.".
- [ ] **Step 3: Commit** `feat(mobile): home, history, receipts, recharge and profile`

---

### Task 11: NFC service and Pay flow

**Files:**
- Create: `mobile/src/nfc/nfc.ts` (+ `nfc.test.ts`), `mobile/src/components/QrScanner.tsx`, `mobile/app/(app)/pay/index.tsx`, `mobile/app/(app)/pay/[token].tsx`, `mobile/src/components/SuccessAnimation.tsx`

**Interfaces:**
- Consumes: `parseMarchaLink`, `confirmWithDevice`, existing `GET /api/pay/employee/:token` and `POST /api/pay/employee/:token/requests/:id/wallet`.
- Produces:
  - `nfcAvailability(supported: boolean, enabled: boolean): "ready" | "off" | "unsupported"`
  - `readMarchaTag(allowedHosts: string[], signal: AbortSignal): Promise<MarchaLink>` — Android reader mode (NDEF URI record), resolves on the first MARCHA link, ignores other tags
  - `startEmulation(url: string): Promise<void>` / `stopEmulation(): Promise<void>` (react-native-hce, NDEF URI record)
  - Pay screen: "Approchez votre téléphone du badge" + "Scanner un QR"; when NFC is `off`, show "Le NFC est désactivé" with a button to Android NFC settings; `unsupported` hides the tap animation. `pay/[token]` shows amount, items, employee first name (from the existing GET), "Payer" → `confirmWithDevice` → POST → success animation + haptic + link to receipt. A `receive` link read here redirects to Send.

- [ ] **Step 1: Failing test** — `nfcAvailability(true,true)` → `"ready"`, `(true,false)` → `"off"`, `(false,false)` → `"unsupported"`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS.
- [ ] **Step 5: Verify** with a development build (`npx expo run:android`) on an NFC phone: the employee enters an amount on `/employe`, the customer taps the badge → confirm screen opens (browser does not open), pays, both sides show success. Same via QR. Turn NFC off → message shown.
- [ ] **Step 6: Commit** `feat(mobile): NFC reader and pay flow`

---

### Task 12: Receive screen

**Files:**
- Create: `mobile/app/(app)/receive.tsx`

**Interfaces:**
- Consumes: `POST /api/transfers/receive-token`, `GET /api/customer/wallet`, `startEmulation` / `stopEmulation`, `formatAccountNumber`.
- Produces: screen with "Approchez les téléphones" animation, account number (copy / share), QR of `url` as fallback, optional "Montant demandé" (creates a new token with `amountTnd`). Token renewed 15 s before `expiresAt` and after each received transfer. Emulation runs only while the screen is focused and the app is active (stop on blur / background). Polls the wallet every 2.5 s while open; a new `transfer_in` shows "+10,000 DT de Sami B." with haptic.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Verify** on two phones: phone A on Receive, phone B with any NFC reader app reads `https://…/recevoir/<token>`; after 2 minutes on screen the token in the QR has changed; leaving the screen stops emulation (reader sees nothing).
- [ ] **Step 3: Commit** `feat(mobile): receive by NFC, QR and account number`

---

### Task 13: Send flow

**Files:**
- Create: `mobile/app/(app)/send/index.tsx`, `mobile/app/(app)/send/confirm.tsx`, `mobile/src/send/send-state.ts` (+ `send-state.test.ts`)

**Interfaces:**
- Consumes: `readMarchaTag`, `QrScanner`, `GET /api/transfers/receive-token/:token`, `POST /api/transfers/lookup-account`, `POST /api/transfers`, `GET /api/transfers/me`, `confirmWithDevice`, `errorMessage`.
- Produces:
  - `send-state.ts`: `type SendDraft = { token: string; method: "nfc"|"qr"|"account"; recipientName: string; fixedAmountTnd: number | null; clientRequestId: string }` and `newDraft(input): SendDraft` (generates `clientRequestId` with `expo-crypto` `randomUUID()` once); `canSubmit(draft, amountText, remainingTnd): { ok: true; amount: number } | { ok: false; reason: "amount" | "limit" }`
  - Send screen: two big choices "Toucher" (NFC) and "N° de compte" (formatted input, Luhn check before calling lookup), small "Scanner un QR". Confirm screen: "Envoyer à Sami B.", amount (locked if fixed), note (≤ 80), "Il vous reste 60,000 DT aujourd'hui", "Envoyer" → `confirmWithDevice` → POST with the **same** `draft.clientRequestId` on every retry → success. On `TOKEN_EXPIRED` / `TOKEN_USED`: message + "Recommencer" back to the choice step (new draft).

- [ ] **Step 1: Failing tests** — `newDraft` keeps one `clientRequestId` across calls to `canSubmit`; `canSubmit(draft,"60",50)` → `{ ok:false, reason:"limit" }`; `canSubmit(draft,"10,5",50)` → `{ ok:true, amount:10.5 }`; with `fixedAmountTnd: 20` and text `"25"` → uses 20.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS.
- [ ] **Step 5: Verify** on two phones: B taps A's Receive screen → "Envoyer à <A>" → 5 DT → both see it. By account number too. Turn on airplane mode right after pressing Envoyer, turn it off and press again → one debit only. Wait > 2 min on the confirm screen → expired message.
- [ ] **Step 6: Commit** `feat(mobile): send by NFC tap, account number or QR`

---

### Task 14: Build, App Links, docs

**Files:**
- Create: `public/.well-known/assetlinks.json`, `mobile/README.md`
- Modify: `mobile/app.json` (intent filters `autoVerify` for `https://<domain>/payer/e/*` and `/recevoir/*`), `PAYMENTS.md` (new section "Transferts entre clients et app Android"), `DOCUMENTATION.md` (pointer)

**Interfaces:**
- Produces: a release APK; `assetlinks.json` with package `tn.marcha.wallet` and the release key SHA-256 fingerprint; APK copied to `public/app/marcha-wallet.apk` (if the APK is over ~50 MB or the user prefers, host it elsewhere and update the `/recevoir` link instead).

- [ ] **Step 1: Build** with EAS (`eas build -p android --profile preview`) or locally (`npx expo prebuild -p android && cd android && ./gradlew assembleRelease`), whichever the machine supports; ask the user before creating an Expo account or signing key.
- [ ] **Step 2: Write** `assetlinks.json` from the signing key fingerprint and the intent filters.
- [ ] **Step 3: Write** `mobile/README.md`: setup, `EXPO_PUBLIC_API_URL`, dev build, release build, and the manual two-phone checklist (all Verify steps of Tasks 10–13 plus the Review Focus list). Update `PAYMENTS.md`: transfers, limits, account numbers, the migration to apply, the SQL test (14 PASS), and known limits (Android only, no push, BCT check before public launch).
- [ ] **Step 4: Verify** after deploy: tapping an employee badge with the app installed but closed opens the app directly; on a phone without the app it opens the website.
- [ ] **Step 5: Commit** `feat(mobile): release build, App Links and docs`
