# MARCHA Wallet — application Android (conception)

Date : 2026-12-22 · Statut : en attente de validation

## 1. Intention

Une application Android moderne qui sert de portefeuille au **crédit MARCHA**. Avec elle, le client peut :

- **payer** dans la boutique (badge NFC de l'employé ou QR) ;
- **recevoir** du crédit d'un autre client (NFC téléphone contre téléphone ou QR) ;
- **envoyer** du crédit à un autre client : en touchant les deux téléphones (NFC) ou avec son **numéro de compte MARCHA**, créé automatiquement (le QR reste en secours) ;
- **recharger** avec un code et consulter son historique et ses reçus.

Elle utilise la même base Supabase et le même serveur Express que le site. Un client voit le même solde et le même historique sur le site et dans l'app.

Pourquoi : payer et transférer doit se faire en un geste depuis le téléphone, sans passer par le navigateur. C'est aussi plus rapide en caisse.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs**
- Une APK Android installable, en français, au design moderne et aux couleurs de MARCHA.
- Payer à la boutique par NFC (lecture du badge employé existant) et par QR.
- Transfert entre clients par NFC (émulation de carte, HCE) ou numéro de compte MARCHA, avec le QR en secours.
- Un plafond d'envoi par jour **choisi par l'admin pour chaque client**, à 100 DT par défaut.
- Les mêmes garanties d'argent qu'aujourd'hui : verrou de ligne, solde jamais négatif, pas de double débit, journal et alertes.

**Non-objectifs (v1)**
- Argent réel, carte bancaire, D17, Flouci, retrait en espèces : le crédit reste **virtuel**.
- iPhone.
- Notifications push quand l'app est fermée (l'app rafraîchit à l'ouverture et toutes les 20 s quand elle est au premier plan).
- Publication sur le Play Store (la v1 est une APK de test ; le Play Store viendra ensuite).
- Commander des produits depuis l'app (le catalogue reste sur le site).
- Écran admin dédié aux transferts (ils apparaissent dans le Journal et l'historique).

**Anti-objectifs (échec même si « ça marche »)**
- Un transfert qui peut débiter deux fois, ou créditer sans débiter.
- Le NFC ou le QR qui transmet un identifiant permanent réutilisable pour voler ou usurper.
- L'app qui parle directement aux tables Supabase avec une clé : tout passe par le serveur.
- Les transferts comptés comme des ventes ou de l'argent encaissé dans Finances.

## 3. Ce qui existe (point de départ)

- Solde : `User.walletBalanceTnd`. Mouvements : `WalletTransaction`. Toute écriture passe par `wallet_apply_ref` (verrou `FOR UPDATE`, `INSUFFICIENT_BALANCE`). Fonctions accordées seulement à `service_role`.
- Paiement boutique : badge NFC et QR employé → `/payer/e/<jeton>`. API : `GET /api/pay/employee/:token`, `POST /api/pay/employee/:token/requests/:id/wallet` (rejoue sans redébiter).
- Crédit : `GET /api/customer/wallet`, `GET /api/customer/wallet/transactions/:id/receipt`, `POST /api/customer/wallet/redeem`.
- Auth : cookies `marcheo_access` / `marcheo_refresh` posés par `POST /api/auth/login`, vérifiés par `requireUser` (`server/src/middleware/auth.ts`).
- CORS / origine : les requêtes sans en-tête `Origin` passent (cas de l'app native).
- `User.phone` existe, facultatif, non vérifié, pas unique : il **n'est pas utilisé** pour les transferts.
- Admin → Clients : `GET /api/admin/customers`, `PATCH /api/admin/customers/:id` (`server/src/routes/admin.ts`), écran dans `src/AdminStaffPanels.tsx`.
- Notifications : table `Notification` + `notify()`. Journal : `logActivity` / `logFailure`.

## 4. Approches considérées

**Technique de l'app**
- **Expo / React Native en TypeScript** : même langage et même culture React que le site, un seul dépôt. NFC disponible via modules natifs (development build). → **retenu** (mon choix, accepté avec le design).
- Kotlin + Jetpack Compose : le meilleur accès natif au NFC, mais une nouvelle stack à maintenir seul.
- PWA / TWA : pas de HCE ni de lecture NFC fiable en arrière-plan → ne répond pas à la demande.

**NFC**
- **A. NFC complet** : lecture du badge employé pour payer, et HCE (le téléphone qui reçoit émet un jeton temporaire) pour les transferts. → **choisi par toi**.
- B. Lecture seule, avec un autocollant NFC par client pour recevoir : plus simple, mais pas de geste téléphone contre téléphone, et un autocollant volé reste valable.
- C. NFC seulement pour la boutique : ne répond pas à la demande.

## 5. Conception

### 5.1 Emplacement et outils
- Nouveau dossier `mobile/` dans ce dépôt, avec son propre `package.json` (Expo SDK actuel, TypeScript, expo-router).
- Modules : `react-native-nfc-manager` (lecture NDEF, reader mode), `react-native-hce` (émulation d'un tag NDEF Type 4), `expo-camera` (scan QR), `react-native-qrcode-svg`, `expo-secure-store` (jetons), `expo-local-authentication` (empreinte / PIN de l'appareil), `expo-haptics`.
- Build : development build Expo (`npx expo run:android` ou EAS Build). Expo Go ne suffit pas à cause des modules NFC.
- L'URL du serveur est une variable de configuration Expo (`EXPO_PUBLIC_API_URL`), avec la production par défaut.

### 5.2 Connexion depuis l'app (serveur)
- `requireUser` accepte aussi `Authorization: Bearer <access_token>`. Le même contrôle Supabase s'applique, sans cookie.
- Nouvelle route `POST /api/auth/mobile/login` : même logique que `/login` (limites et journal compris), mais elle renvoie `{ user, accessToken, refreshToken, expiresAt }` dans le corps, sans cookie.
- Nouvelle route `POST /api/auth/mobile/refresh` : `{ refreshToken }` → nouveaux jetons. `POST /api/auth/mobile/logout` révoque la session.
- L'inscription réutilise `/api/auth/register`, puis la connexion mobile.
- L'app garde le jeton de rafraîchissement dans SecureStore et le jeton d'accès en mémoire. Sur une réponse 401, elle rafraîchit une seule fois puis rejoue la requête.
- Le site n'est pas modifié : les cookies continuent de fonctionner comme aujourd'hui.

### 5.3 Transfert entre clients (base de données — migration `20261222120000_wallet_transfers.sql`, appliquée par toi)
- **Numéro de compte** : nouvelle colonne `User.accountNumber` (unique, non nul après remplissage). Il a 10 chiffres et s'affiche `4821 7390 15`. Le dernier chiffre est une clé de contrôle (Luhn) : une faute de frappe est détectée avant même d'interroger le serveur. Il est généré par une fonction SQL (tirage aléatoire, nouvel essai en cas de doublon). La migration le remplit pour tous les comptes existants, et un trigger `BEFORE INSERT` le crée pour chaque nouveau compte. Il ne change jamais.
- **Plafond** : nouvelle colonne `User.transferDailyLimitTnd numeric(12,3) NOT NULL DEFAULT 100`, avec `CHECK (>= 0)`. 0 veut dire « envois bloqués ». C'est le total envoyé par jour (heure de Tunis) ; un seul envoi ne peut pas non plus le dépasser.
- Table `WalletTransfer` : `id`, `senderUserId`, `recipientUserId`, `amountTnd numeric(12,3) > 0`, `note` (≤ 80 caractères, facultative), `method` (`nfc` | `qr` | `account`), `clientRequestId`, `createdAt`. Index unique `(senderUserId, clientRequestId)` : un même envoi rejoué ne débite qu'une fois.
- Table `ReceiveToken` : `id`, `tokenHash` (SHA-256, unique), `userId`, `amountTnd` (facultatif : montant fixé par celui qui reçoit), `expiresAt` (création + 2 min), `usedAt`, `createdAt`. Seule l'empreinte du jeton est stockée.
- `WalletTransaction` : nouvelle colonne `transferId`, nouveaux types `transfer_out` et `transfer_in`, index uniques partiels (`transferId`) par type.
- Fonction `wallet_transfer(p_sender_id, p_recipient_id, p_receive_token_hash, p_amount, p_method, p_client_request_id, p_note)`, `SECURITY DEFINER`, accordée seulement à `service_role` :
  1. Si `(sender, clientRequestId)` existe déjà, renvoyer ce résultat avec `replayed = true`.
  2. Résoudre le destinataire : par jeton (non utilisé, non expiré, verrouillé `FOR UPDATE`, puis marqué utilisé ; si le jeton porte un montant, le montant envoyé doit être égal), ou par identifiant (cas du numéro de compte, résolu par le serveur).
  3. Refuser : envoi à soi-même, compte inactif, montant ≤ 0 ou à plus de 3 décimales, envois bloqués (`TRANSFERS_DISABLED`), total du jour + montant > `transferDailyLimitTnd` de l'expéditeur (`DAILY_LIMIT`, avec le reste disponible dans le message).
  4. Verrouiller les deux `User` **dans l'ordre des identifiants** (pas d'interblocage), insérer `WalletTransfer`, puis `wallet_apply_ref(sender, -montant, 'transfer_out', …)` et `wallet_apply_ref(recipient, +montant, 'transfer_in', …)`, le tout dans la même transaction.
  5. Renvoyer `{ transferId, amountTnd, senderBalanceTnd, recipientFirstName, replayed }`.
- Le plafond est lu dans la ligne `User` de l'expéditeur, déjà verrouillée : deux envois simultanés ne peuvent pas dépasser le plafond ensemble.
- `finance_summary` ne compte pas `transfer_in` / `transfer_out` (ils s'annulent). À vérifier dans la migration.
- La fin du fichier explique comment revenir en arrière. Un test `supabase/tests/wallet_transfer_test.sql` (avec `ROLLBACK`) couvre : transfert normal, rejeu, solde insuffisant, envoi à soi-même, jeton expiré, jeton déjà utilisé, montant imposé différent, plafond du jour atteint, plafond à 0, numéro de compte créé à l'inscription, deux transferts croisés simultanés.

### 5.4 API de transfert (serveur, `server/src/routes/transfers.ts`, monté sur `/api/transfers`, `requireUser`)
- `POST /receive-token` `{ amountTnd? }` → `{ token, url, expiresAt }`. `url` = `https://<domaine>/recevoir/<token>`. Les anciens jetons non utilisés du même utilisateur sont invalidés.
- `GET /receive-token/:token` → `{ recipientFirstName, recipientInitial, amountTnd?, expiresAt }`. Prénom et initiale du nom seulement.
- `POST /lookup-account` `{ accountNumber }` → `{ recipientRef, firstName, initial }` si un compte actif a ce numéro (sinon `RECIPIENT_NOT_FOUND`). La clé de contrôle est vérifiée avant toute requête. `recipientRef` est un jeton de destinataire valable 2 minutes, jamais l'identifiant brut. Limite : 10 recherches par 15 minutes et par compte, et les échecs passent par `logFailure`.
- `GET /me` → `{ accountNumber, dailyLimitTnd, sentTodayTnd, remainingTodayTnd }` pour l'écran Envoyer.
- `POST /` `{ token | recipientRef, amountTnd, note?, clientRequestId }` → résultat de `wallet_transfer`. Limite : 10 envois par minute et par compte.
- Après succès (et non rejoué) : `notify` aux deux personnes (« Crédit reçu » / « Crédit envoyé ») et `logActivity` (`wallet_transfer`). Un refus déclenche `logFailure`, ce qui alimente l'alerte « Activité suspecte » existante (5 refus en 15 min).
- `GET /api/customer/wallet` ajoute, pour les lignes de transfert, le prénom et l'initiale de l'autre personne, et les reçus couvrent aussi les transferts.

### 5.4 bis Plafond choisi par l'admin
- `PATCH /api/admin/customers/:id` accepte `transferDailyLimitTnd` (0 à 10 000 DT, 3 décimales max). Chaque changement passe par `logActivity` (`transfer_limit_changed`, ancien et nouveau montant).
- `GET /api/admin/customers` renvoie `accountNumber` et `transferDailyLimitTnd`.
- Admin → Clients : colonne « N° de compte » et champ « Plafond d'envoi / jour » (100 DT par défaut, 0 = bloqué) dans la fiche du client.
- La recherche de clients accepte aussi le numéro de compte.

### 5.5 NFC
- **Payer à la boutique** : sur l'écran Payer, l'app active le reader mode Android (le navigateur ne s'ouvre pas). Un tag dont l'URL correspond à `/payer/e/<jeton>` ouvre « Confirmer le paiement » (API existante). Le QR fait la même chose via la caméra.
- **Ouverture directe** : des Android App Links (`public/.well-known/assetlinks.json`) font qu'un badge ou un lien `/payer/e/*` ou `/recevoir/*` ouvre l'app si elle est installée, et le site sinon.
- **Recevoir (HCE)** : l'écran Recevoir obtient un jeton (§5.4), émule un tag NDEF contenant `url` et affiche le même lien en QR. Le jeton est renouvelé automatiquement avant expiration et après chaque transfert reçu. L'émulation s'arrête dès qu'on quitte l'écran ou que l'écran s'éteint.
- **Envoyer** : sur l'écran Envoyer, reader mode actif. On approche le téléphone de celui qui reçoit, l'app lit l'URL `/recevoir/<token>`, affiche « Envoyer à Sami B. », puis le montant (prérempli s'il est imposé) et la confirmation.
- **Site** : nouvelle page légère `/recevoir/<token>` pour un téléphone sans l'app : « Ouvre ce lien avec l'app MARCHA pour envoyer du crédit », avec un lien de téléchargement de l'APK.
- Si le NFC est absent ou désactivé, l'app le dit et propose le QR. Rien n'est bloqué.

### 5.6 Écrans
```
┌─────────────────────┐   Accueil
│ Salut Khairi 👋     │   - solde (masquable d'un appui)
│  Solde              │   - 4 actions
│  124,500 DT         │   - activité récente (paiements,
│ [Payer][Recevoir]   │     transferts, recharges)
│ [Envoyer][Recharger]│
│ ── Activité ──      │
│ ↓ Sami B.  +10,000  │
│ ↑ Boutique −8,200   │
└─────────────────────┘
```
- **Connexion / inscription**, puis verrou de l'app (empreinte ou code de l'appareil) à chaque ouverture et après 5 min en arrière-plan.
- **Payer** : animation « Approche ton téléphone du badge » + bouton « Scanner un QR » → Confirmer (montant, articles, prénom de l'employé) → empreinte → animation de succès + reçu.
- **Recevoir** : animation « Approche les téléphones », ton numéro de compte (copier / partager) et un QR en secours, montant facultatif. L'écran passe à « +10,000 DT de Sami B. » quand l'argent arrive (vérification toutes les 2,5 s tant que l'écran est ouvert).
- **Envoyer** : deux façons → **« Toucher »** (NFC : on approche les deux téléphones) ou **« N° de compte »** (saisie avec espaces automatiques et contrôle de faute), plus un bouton « Scanner un QR » → destinataire confirmé (« Sami B. ») → montant + note, avec « Il te reste 60,000 DT aujourd'hui » → empreinte → succès.
- **Recharger** : saisie du code (API existante).
- **Historique et reçu** : liste paginée, détail du reçu.
- **Profil** : nom, numéro de compte (copier / partager), plafond du jour, déconnexion.
- Style : sombre et clair, couleurs MARCHA reprises de `tailwind.config.js`, grandes typos pour les montants, retour haptique sur succès et erreur, montants en `0,000 DT`.

### 5.7 Sécurité (résumé)
- L'identité vient toujours du jeton de session vérifié par le serveur ; l'app n'envoie jamais d'identifiant d'utilisateur.
- Le NFC et le QR ne transportent que des jetons courts, à usage unique, dont seule l'empreinte est stockée.
- L'empreinte ou le PIN dans l'app protègent le téléphone. Ils ne remplacent pas les contrôles du serveur.
- `npm run audit:security` est étendu : les nouvelles tables ne sont pas lisibles avec la clé publique, et `wallet_transfer` n'est pas appelable par `anon` ni `authenticated`.

### 5.8 Tests
- Serveur (`node:test`, ajoutés à `test:server`) : validation des montants, mapping des erreurs SQL de transfert, analyse des URL NFC/QR, auth Bearer.
- SQL : `supabase/tests/wallet_transfer_test.sql` (§5.3), lancé à la main.
- App : logique pure (formatage des montants, analyse des liens) testée avec Jest. Le reste est vérifié à la main avec deux téléphones Android NFC, selon une liste écrite dans `mobile/README.md`.

## 6. Décidé par toi
- App Android, moderne, même base de données, pour payer, recevoir et envoyer.
- Crédit MARCHA seulement (pas d'argent réel).
- NFC complet (approche A), pour payer et pour transférer.
- Le design général proposé (Expo, écrans, règles), accepté avec « oui ».
- Plafond d'envoi choisi par l'admin pour chaque client, 100 DT par défaut.
- Envoi par numéro de compte créé automatiquement, ou NFC en touchant les deux téléphones (plus d'envoi par numéro de téléphone).

## 7. Mes choix (à corriger si besoin)
- Les 100 DT sont un plafond **par jour** (et donc aussi par envoi), modifiable par l'admin de 0 à 10 000 DT.
- Numéro de compte de 10 chiffres avec clé de contrôle, qui ne change jamais.
- Jetons de réception valables 2 minutes et à usage unique.
- L'app est dans `mobile/` dans ce dépôt.
- APK de test d'abord, Play Store plus tard. L'APK est servie depuis le site (`public/app/marcha-wallet.apk`), c'est le lien de la page `/recevoir`.
- Pas de notifications push en v1.
- Tout compte actif peut envoyer et recevoir, employés compris (leur crédit client est distinct de leur caisse).
- Le domaine des liens `/recevoir/<token>` vient de `CLIENT_ORIGIN` (ou `VERCEL_PROJECT_PRODUCTION_URL`), comme les liens de paiement actuels.
- Le serveur garde ses messages d'erreur ; l'app les traduit en français à partir du `code`.

## 8. Laissé au développeur
- Structure interne de l'app, composants, animations.
- Choix précis entre EAS Build et build Gradle local selon ce qui est installé.
- Noms exacts des erreurs et des textes, en suivant le style du site.

## 9. Avant le lancement public
- Faire vérifier par un juriste si des transferts de crédit entre particuliers demandent un agrément BCT, même sans retrait.
- Migration `20261220220000` (et les suivantes) appliquées avant la nouvelle.
