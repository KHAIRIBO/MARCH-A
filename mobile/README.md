# MARCHA Wallet (Android et iPhone)

L'application Android du crédit MARCHA : payer en boutique (badge NFC ou QR code), recevoir du crédit et en envoyer à un autre client (en touchant les deux téléphones, par numéro de compte ou par QR code). Elle utilise la même base Supabase que le site, en passant uniquement par l'API Express (`/api/...`). Le crédit reste virtuel : pas d'argent réel, pas de retrait.

Règles métier, sécurité et migration : voir [PAYMENTS.md](../PAYMENTS.md), section 7.

## Stack

- Expo SDK 58, React Native 0.88 (nouvelle architecture), expo-router (écrans dans `src/app/`), TypeScript.
- Lecture NFC : `react-native-nfc-manager`, en mode lecteur Android (le navigateur ne s'ouvre pas quand l'app lit un badge).
- Émulation NFC (écran « Recevoir ») : module Expo local [`modules/marcha-hce`](modules/marcha-hce). Un `HostApduService` en Kotlin se fait passer pour un tag NFC Forum Type 4 qui contient un seul enregistrement URI : le lien `/recevoir/<jeton>`. Le service n'est actif que pendant que l'écran « Recevoir » est ouvert et que l'app est au premier plan.
- Session : jeton d'accès en mémoire, jeton de rafraîchissement dans `expo-secure-store`. L'app s'authentifie avec `Authorization: Bearer` (le site garde ses cookies).
- Verrouillage : empreinte ou code du téléphone à l'ouverture, après 5 minutes en arrière-plan, et avant chaque paiement ou envoi.

## Installation

```bash
cd mobile
npm install
cp .env.example .env
```

Dans `.env` :

| Variable | Rôle |
|---|---|
| `EXPO_PUBLIC_API_URL` | Adresse du serveur MARCHA, par exemple `https://votre-domaine.tn`. Par défaut `http://10.0.2.2:4000`, c'est-à-dire l'API locale vue depuis l'émulateur Android. |
| `EXPO_PUBLIC_LINK_HOSTS` | Autres domaines acceptés dans les liens NFC et QR, séparés par des virgules. Le domaine de `EXPO_PUBLIC_API_URL` est toujours accepté. |

Côté serveur, `CLIENT_ORIGIN` doit être le domaine public du site : c'est lui qui forme les liens `/recevoir/<jeton>` émis par NFC et affichés en QR.

## Développement

Le NFC demande du code natif : Expo Go ne suffit pas, il faut une « development build ».

```bash
npm run android        # expo run:android : compile et installe sur le téléphone branché en USB
npm start              # relance seulement le serveur Metro
```

Vérifications (les mêmes que celles lancées après chaque tâche) :

```bash
npx jest               # logique pure : montants, numéros de compte, liens, NFC, envoi, réception
npx tsc --noEmit
npx expo lint
```

Un émulateur Android n'a pas de NFC : il ne sert qu'à vérifier les écrans. Les essais NFC se font sur deux vrais téléphones.

## Version de production (APK)

La signature passe par le plugin `plugins/release-signing.js` : il lit la clé dans quatre propriétés Gradle (`MARCHA_STORE_FILE`, `MARCHA_STORE_PASSWORD`, `MARCHA_KEY_ALIAS`, `MARCHA_KEY_PASSWORD`). Ni la clé ni ses mots de passe n'entrent dans le dépôt. Sans ces propriétés, l'APK est signé avec la clé de debug : bon pour un essai, pas pour distribuer.

1. Une seule fois, créer la clé hors du dépôt : `keytool -genkeypair -v -storetype PKCS12 -keystore marcha-wallet-release.p12 -alias marcha-wallet -keyalg RSA -keysize 3072 -validity 10000`. **Gardez la clé et ses mots de passe en lieu sûr, en deux copies : sans elle, aucune mise à jour de l'app n'est possible (il faudrait désinstaller puis réinstaller).**
2. Sous Windows, le chemin du dépôt est trop long pour la compilation C++ (limite de 260 caractères). Copier `mobile/` dans un dossier court, par exemple, depuis la racine du dépôt, `robocopy mobile C:\mw /E /XD node_modules .expo build "%CD%\mobile\android"`, puis `npm ci` dans `C:\mw`. N’excluez que le dossier `android` du haut (chemin complet) : celui de `modules/marcha-hce/android` contient le code NFC de l’app.
3. Dans ce dossier, écrire `.env` avec `EXPO_PUBLIC_API_URL=https://<domaine>`, puis lancer `npx expo prebuild -p android`. Le prebuild (surtout avec `--clean`) efface `android/local.properties` : le recréer avec `sdk.dir=C\:\\Users\\<vous>\\AppData\\Local\\Android\\Sdk`, ou définir `ANDROID_HOME`, sinon Gradle s'arrête sur « SDK location not found ».
4. Compiler (Git Bash) :

   ```bash
   cd android
   export ORG_GRADLE_PROJECT_MARCHA_STORE_FILE=C:/chemin/marcha-wallet-release.p12
   export ORG_GRADLE_PROJECT_MARCHA_STORE_PASSWORD='…'
   export ORG_GRADLE_PROJECT_MARCHA_KEY_ALIAS=marcha-wallet
   export ORG_GRADLE_PROJECT_MARCHA_KEY_PASSWORD='…'
   ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a -Pexpo.android.cmakeObjectPathMax=240
   ```

   `expo.android.cmakeObjectPathMax=240` laisse CMake raccourcir les chemins des fichiers objets C++ (Expo met 1024, trop long pour Windows).

   L'APK sort dans `android/app/build/outputs/apk/release/app-release.apk`. Vérifier sa signature avec `apksigner verify --print-certs` (outil du SDK, dossier `build-tools`) : l'empreinte SHA-256 doit être celle de la clé.
5. À chaque nouvelle version, augmenter `android.versionCode` dans `app.json`, sinon Android refuse la mise à jour.
6. Pour les App Links : remplir `public/.well-known/assetlinks.json` (package `tn.marcha.wallet` + empreinte SHA-256) et ajouter dans `app.json` les intent filters `autoVerify` pour `https://<domaine>/payer/e/*` et `https://<domaine>/recevoir/*`. Ainsi, un badge touché avec l'app fermée ouvre l'app plutôt que le site.
7. Copier l'APK dans `public/app/marcha-wallet.apk` (le lien de téléchargement de la page `/recevoir`). Au-delà d'environ 50 Mo, hébergez-le ailleurs et changez ce lien.

Autre voie, sans clé locale ni dossier court : EAS Build (compte Expo, clé gérée par Expo, compilation dans le cloud) avec `npx eas-cli@latest build -p android --profile preview`.

## Mise à jour depuis l’app

Depuis la version 1.1.0 (versionCode 3), l’app demande au serveur (`GET /api/app/latest`) s’il existe une version plus récente : au démarrage, puis à chaque retour dans l’app, au plus une fois par heure. Si oui, un bandeau « Nouvelle version » apparaît sur l’accueil. L’app télécharge l’APK fait pour le téléphone (64 ou 32 bits), vérifie sa taille et son empreinte SHA-256, puis ouvre l’installateur d’Android. La première fois, Android demande d’autoriser MARCHA Wallet à installer des applications.

1. Une seule fois : appliquer la migration `supabase/migrations/20261223090000_app_updates_bucket.sql` (elle crée le bucket public `app`).
2. Construire et signer la nouvelle version, avec un `android.versionCode` plus grand dans `app.json`, et toujours avec la même clé.
3. À la racine du dépôt (le `.env` du serveur donne `SUPABASE_URL` et `SUPABASE_SECRET_KEY`) :

   ```bash
   npm run app:publish -- --version-code 3 --version-name 1.1.0 --arm64 marcha-wallet-arm64-v8a.apk --armv7 marcha-wallet-armeabi-v7a.apk --notes "Ce qui change"
   ```

   La commande envoie les APK, puis `latest.json` en dernier : l’app ne voit jamais une version dont les fichiers manquent. Ajouter `--min N` force la mise à jour de toutes les versions plus anciennes que N (écran bloquant). Le serveur la donne en moins de 2 minutes ; chaque téléphone la voit à la prochaine ouverture de l’app (au plus une vérification par heure).

Les versions 1 et 2 ne savent pas se mettre à jour seules : il faut installer la 1.1.0 à la main une fois. Chaque téléchargement compte dans le trafic sortant de Supabase (5 Go par mois sur l’offre gratuite, soit environ 180 mises à jour de 27 Mo).

## Version iPhone

La même app tourne sur iPhone (**iOS 16.4 minimum** : un iPhone 8 doit être mis à jour en iOS 16.4–16.7). Sur iPhone :

- **Payer et Envoyer par NFC** : l'iPhone **lit** le NFC. On appuie sur « Scanner le NFC », iOS ouvre sa fenêtre « Prêt à scanner », puis on approche le haut de l'iPhone de l'autocollant MARCHA ou du téléphone Android de la caisse (ou de celui qui reçoit). Apple impose ce bouton.
- **Recevoir, Mode caisse et badge NFC** : impossible sur iPhone (un iPhone ne peut pas servir de badge NFC). Ces écrans proposent le QR code.
- **Mises à jour** : par TestFlight ou l'App Store, pas par APK.

Il faut un compte **Apple Developer** (99 $/an) et un compte **Expo** (gratuit). La compilation se fait sur les serveurs d'Expo : pas besoin de Mac. Depuis le dossier `mobile/` :

```bash
npx eas-cli login                                   # compte Expo
npx eas-cli init                                    # une seule fois : relie le projet (ajoute projectId dans app.json)
npx eas-cli build -p ios --profile production       # demande l'identifiant Apple et le code reçu sur l'iPhone
npx eas-cli submit -p ios --latest                  # envoie la version sur App Store Connect (TestFlight)
```

`eas build` crée lui-même le certificat et le profil avec la capacité « NFC Tag Reading ». L'adresse de l'API vient de `eas.json` (`EXPO_PUBLIC_API_URL`), car le fichier `.env` n'est pas envoyé. Le numéro de build augmente tout seul à chaque compilation.

Installer sur l'iPhone : dans [App Store Connect](https://appstoreconnect.apple.com), ouvrir l'app → **TestFlight** → **Tests internes**, s'ajouter comme testeur. Installer l'app **TestFlight** sur l'iPhone, puis MARCHA Wallet depuis TestFlight. Une version TestFlight expire après 90 jours.

**Essai sur iPhone**
- [ ] Connexion, solde, historique, reçu, recharge, envoi par numéro de compte et par QR fonctionnent.
- [ ] Les textes sont dans la police MARCHA (Nunito Sans), pas dans la police système.
- [ ] L'employé saisit un montant sur `/employe`. Sur l'iPhone, « Payer » → « Scanner le NFC » → approcher l'autocollant de l'employé : l'écran de paiement s'ouvre avec le montant.
- [ ] Même chose en approchant le téléphone Android de l'employé (connecté, déverrouillé).
- [ ] Fermer la fenêtre « Prêt à scanner » : retour au bouton, sans message d'erreur. Un autre autocollant (pas MARCHA) : « Ce n'est pas un badge MARCHA. »
- [ ] « Recevoir » et « Mode caisse » affichent « Un iPhone ne peut pas servir de badge NFC » et le QR code.

## Essai sur deux téléphones

Préparation : la migration `20261222120000_wallet_transfers.sql` est appliquée, puis le test `supabase/tests/wallet_transfer_test.sql` affiche 14 « PASS ». On a deux comptes clients A et B avec du crédit, un employé avec son badge NFC programmé, et deux téléphones Android avec NFC et l'app installée.

**Connexion et accueil**
- [ ] Se connecter avec A. Fermer l'app, la rouvrir : l'empreinte (ou le code) est demandée.
- [ ] L'accueil montre le solde, l'œil le masque, et le choix est conservé après redémarrage.
- [ ] L'historique se charge, « Charger plus » affiche la suite, et un reçu s'ouvre.
- [ ] Recharger avec un code : le solde augmente.
- [ ] Le profil montre le numéro de compte (`XXXX XXXX XX`). Copier et Partager fonctionnent.
- [ ] Lancer l'app en mode avion : l'écran « Pas de connexion » s'affiche, et « Réessayer » repart quand le réseau revient.

**Payer en boutique**
- [ ] L'employé saisit un montant sur `/employe`. A ouvre « Payer » et approche le téléphone du badge : l'écran de paiement s'ouvre dans l'app, **le navigateur ne s'ouvre pas**. Il montre le montant, les articles et le prénom de l'employé.
- [ ] « Payer » demande l'empreinte, puis l'animation de réussite et la vibration apparaissent. L'employé voit le paiement, et « Voir le reçu » ouvre le bon reçu.
- [ ] Même chose avec « Scanner un QR » sur le QR code de l'employé.
- [ ] Ouvrir « Payer » avant que l'employé ait saisi le montant : « En attente du montant… », puis le montant apparaît tout seul.
- [ ] Couper le NFC du téléphone : « Le NFC est désactivé » s'affiche, avec un bouton vers les réglages. Le réactiver puis revenir dans l'app : la lecture reprend.

**Recevoir**
- [ ] B ouvre « Recevoir » : l'animation, le QR code et son numéro de compte s'affichent.
- [ ] Une app de lecture NFC sur A lit `https://…/recevoir/<jeton>`.
- [ ] Au bout d'une minute sur l'écran, le QR code a changé. Un téléphone qui avait lu l'ancien code peut encore envoyer pendant une minute.
- [ ] Quitter l'écran (ou mettre l'app en arrière-plan) : l'app de lecture ne lit plus rien.
- [ ] Indiquer un montant demandé : le QR code change, et l'envoi depuis A affiche ce montant sans pouvoir le modifier.

**Envoyer**
- [ ] A ouvre « Envoyer » → « Toucher » et approche son téléphone de celui de B (écran « Recevoir ») : « Envoyer à B. » apparaît. Envoyer 5 DT avec l'empreinte. A voit la réussite. B voit « +5,000 DT de A. » avec une vibration, sans rien toucher.
- [ ] Même chose par « N° de compte » : un numéro avec un chiffre faux est refusé avant tout appel au serveur.
- [ ] Même chose par « Scanner un QR ».
- [ ] Mode avion juste après avoir appuyé sur « Envoyer », puis réseau rétabli et « Réessayer » : **un seul débit** chez A, un seul crédit chez B.
- [ ] Attendre plus de 2 minutes sur l'écran de confirmation, puis envoyer : « La demande a expiré, approchez à nouveau les téléphones », un bouton « Recommencer », et aucun débit.
- [ ] Montant « 10,5 » : 10,500 DT sont envoyés. « 10.5555 », « -3 » ou un champ vide sont refusés sans appel au serveur.
- [ ] Dans l'admin, baisser le plafond de A sous ce qu'il a déjà envoyé aujourd'hui : « Il vous reste 0,000 DT » (jamais négatif), et l'envoi est refusé. Plafond à 0 : envois bloqués.
- [ ] S'envoyer à soi-même (son propre QR code ou numéro) est refusé.

**Liens ouverts de l'extérieur** (une fois les App Links configurés)
- [ ] App installée mais fermée : toucher le badge de l'employé ouvre directement l'app sur l'écran de paiement.
- [ ] Téléphone sans l'app : le même badge ouvre le site.
