# MARCHA Wallet: "pro et simple" (bank-style) redesign

## Why
The user dislikes the whole v2 look (cream background, orange swoosh, confetti, big Khairi) and chose
« Pro et simple (banque) » from four directions, then approved the mockup of five screens (login, home, pay, payment
success, home in dark mode).

## Approved design
- White background (dark: near black #0B110E); cards are white with a thin border; MARCHA green #1E7A4C only for
  the main action, positive amounts and the active tab. No orange, no confetti, no swoosh.
- Bottom tab bar: Accueil, Historique, Profil. Other screens (Payer, Envoyer, Recevoir, Recharger, Caisse, reçu…)
  open above the tabs with a back button and a centred title.
- Home: avatar initial + « Bonjour » + first name, small MARCHA mark; « Solde disponible » with the eye toggle; the
  balance large (38, extra-bold, tabular); « Compte MARCHA •• 1234 » when the account number is known; four actions
  in rounded squares (Payer filled green, Envoyer, Recevoir, Recharger pale green); Mode caisse card for employees;
  update banner; « Activité récente » with « Tout voir ».
- Login/register: small mark top-left, title, one line of help, small Khairi bust (static) on the right, outlined
  fields (52 high, radius 12), full-width green button, « Créer un compte » link.
- Pay / send / receive / caisse: pale green rings with a green phone tile, a bold instruction and a muted line;
  QR as a white outlined button.
- Payment success: pale green circle with a green check, title, big amount, detail, then a small static Khairi with
  « Merci ! ». No confetti, no jump.
- Khairi only on login, register and payment success. Empty history: a plain icon and text.
- Motion stays subtle: press feedback, short fades, balance count-up; reduce-motion respected.

## Approaches considered
Same four directions as offered: « Comme le site », « Pro et simple (banque) » (chosen), « Sombre premium »,
« Fun et coloré ».

## Version
versionCode 4 (already set in app.json by the user's editor), version 1.2.0, published through the in-app update.
