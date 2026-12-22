# Employee phone as a permanent NFC pay badge

## Why
A customer paying with the MARCHA Wallet app taps the employee's phone, but the employee enters the amount on
the website. A web page cannot emulate an NFC tag, and the app emitted its till link only while its own Mode
caisse screen was open, so the customer's phone read nothing ("rien du tout").

## Decision (chosen by the user: « Badge dans le téléphone »)
When an employee (or admin) is signed in to the app, the phone answers NFC readers with that employee's pay link
(`<api>/payer/e/<token>`, the same link as the printed QR code and the programmed sticker), also while the app is in
the background and the employee uses the website. The customer's app reads it and pays the amount waiting on that
pay point, exactly as with the sticker.

Approaches considered: this one (no hardware, the employee keeps the website); an NFC sticker on the back of the
phone (works today, no code, needs a sticker); entering the amount in the app's Mode caisse (works today, but the
employee leaves the website).

## Rules
- The link is kept by the native module (SharedPreferences), so the HCE service answers even after Android has
  stopped the app's process. Screen on and phone unlocked (`requireDeviceUnlock` stays true).
- A screen that emits its own link (Receive, Mode caisse) takes over while it is open; afterwards the badge link
  comes back.
- Set on sign-in and refreshed on each return to the app (an admin may replace the pay point). Cleared on sign-out,
  for an account that is not employee/admin, and when the server answers 401/403 for the pay point. A network error
  keeps the last link.
- The link is public by design (it is printed as a QR code); paying still needs the customer's confirmation.

## Left to the builder
Copy on the home Mode caisse card telling the employee the phone is a badge.
