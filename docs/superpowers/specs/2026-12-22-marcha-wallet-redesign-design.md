# MARCHA Wallet — nouveau design, animations et Khairi (conception courte)

Date : 2026-12-22 · Statut : validé par le propriétaire (« do novele apk widh modern desgin use animtion and use my caracter khairi »)

## Intention

L'app installée ressemble encore à un modèle Expo : icône « A » bleue, écran de démarrage Expo, mot « MARCHA » écrit en texte. Le propriétaire veut une app qui ressemble à MARCHA, moderne, animée, avec son personnage Khairi (`public/khairi.png`). Le résultat attendu : un nouvel APK à réinstaller.

## Objectifs

- Identité MARCHA partout : icône d'app, icône adaptative Android, écran de démarrage et en-tête de connexion avec le vrai logo (chariot vert, vague orange). Source : `public/marcha-logo-full.png`.
- Couleurs du site, déjà dans `mobile/src/theme.ts`, plus l'orange du logo (`#F3741A`) pour les accents. Police du site : Nunito Sans.
- Khairi, découpé sans son fond gris, aux moments clés :
  - connexion et inscription : il flotte doucement avec une bulle « Salut ! Connecte-toi avec ton compte MARCHA » ;
  - paiement, envoi ou réception réussis : il saute de joie à côté du ✓, avec des confettis vert et orange ;
  - historique vide : « Ton premier achat apparaîtra ici ».
- Animations sur l'accueil :
  - le solde défile jusqu'à sa valeur ;
  - les 4 actions apparaissent l'une après l'autre ;
  - les boutons s'enfoncent légèrement sous le doigt ;
  - la carte du solde porte la vague orange du logo.
- L'option Android « réduire les animations » coupe les mouvements : les éléments apparaissent directement à leur place.

## Hors périmètre

- Mode Caisse (paiement téléphone contre téléphone côté employé) : non demandé dans ce message.
- Aucun changement serveur ni base de données. Aucun changement des parcours : mêmes écrans, mêmes règles, mêmes textes d'erreur.
- Pas de nouvelles poses de Khairi : une seule image existe. On le fait bouger (flotter, sauter, apparaître), on ne le redessine pas.

## À ne pas faire (anti-objectifs)

- Envoyer la photo de Khairi à un service en ligne pour la découper : le découpage se fait sur le PC.
- Ralentir les gestes d'argent : aucune animation ne bloque un bouton « Payer », « Envoyer » ou « Confirmer ». Les animations d'entrée durent moins de 600 ms.
- Rendre le texte illisible en mode sombre : le logo, qui a un fond crème, s'affiche sur une carte crème dans les deux modes.

## Contraintes

- Expo SDK 58, React Native 0.88, React 19.3. Les écrans sont dans `mobile/src/app/`.
- Ne jamais modifier `mobile/android/` à la main : icônes et démarrage passent par `app.json`.
- `react-native-reanimated` 4.7.1 est déjà installé : c'est la base des animations.
- APK : même procédure qu'avant (voir `mobile/README.md`), avec la même clé de signature, `versionCode` 2 et deux fichiers APK (64 et 32 bits) de moins de 30 Mo chacun.

## Approches considérées

1. **Animations avec Reanimated, déjà installé (choisie).** Fluide, animations d'entrée prêtes à l'emploi, respecte « réduire les animations ». Ne demande aucune nouvelle bibliothèque native.
2. Animated de React Native, comme aujourd'hui. Suffisant pour un ✓, mais les entrées décalées et le défilement du solde sont plus lourds à écrire.
3. Animations Lottie. Il faudrait dessiner des animations de Khairi qu'on n'a pas, plus une bibliothèque native : écarté.

Découpage de Khairi : modèle de détourage local (`@imgly/background-removal-node`, sur le PC), plutôt qu'un service en ligne (vie privée) ou qu'une demande de PNG transparent au propriétaire (attente).

## Ce qui est laissé au constructeur

- Les tailles exactes, les durées (sous 600 ms) et les ressorts des animations.
- La place exacte de Khairi et de sa bulle sur chaque écran, tant qu'il ne cache ni un champ ni un bouton.
- Les captures d'écran de vérification se font sur la version web d'Expo, avec des données d'exemple, avant le build de l'APK.

## Ajout du 22/12 : Mode Caisse NFC et caméra du site

Demande du propriétaire : payer « juste avec NFC » : la caisse indique le montant, le client paie en collant son téléphone. Le site ne peut pas émettre en NFC, donc la caisse NFC est le téléphone de l'employé avec l'app. Approuvé : Mode Caisse dans l'app ; caméra du site corrigée, commit sur la branche, le propriétaire pousse lui-même.

**Mode Caisse (app)**
- Bouton « Mode caisse » sur l'accueil, seulement pour les rôles employee ou admin.
- Écran : clavier montant (0–9, virgule, effacer ; 3 décimales max ; 0,001 à 5 000 DT), montants rapides 5/10/20/50, « Encaisser ».
- Encaisser → `POST /api/employee/payment-requests { amountTnd }` → attente : montant, « Approchez le téléphone du client », QR du même lien en secours, « Annuler ».
- Pendant l'attente seulement, le téléphone émet en HCE `<apiUrl>/payer/e/<token>` (`GET /api/employee/pay-point`) ; arrêt en quittant l'écran ou quand l'app passe en arrière-plan.
- Suivi `GET /api/employee/payment-requests/:id` toutes les 1,5 s : payé → « Paiement accepté » avec Khairi et confettis (« Merci <prénom> »), vibration, retour au clavier après 5 s ou « Client suivant » ; expiré ou annulé → message, retour au clavier.
- Côté client rien ne change (Payer → NFC → montant → Payer). Aucun changement serveur.

**Caméra du site**
- Sans `BarcodeDetector` (Chrome Windows, Firefox) : lecteur ZXing en WebAssembly (paquet `barcode-detector`), servi par le site (pas de CDN), dans la caisse boutique et la page paiement. Mêmes formats.

**Payer depuis le profil du site** (demande du 22/12, approuvée : « Payer (QR + NFC) », push par moi quand c'est prêt)
- Bouton « Payer » en tête de la carte MARCHA Wallet du profil (aperçu et onglet wallet).
- Ouvre le scanner « Payer avec MARCHA » : caméra (QR de la caisse) et, sur Chrome Android, lecture NFC (Web NFC) du téléphone caisse ou de l'autocollant ; seuls les liens /payer/… de ce site sont ouverts.
- Puis la page de paiement caisse existante (montant → Payer avec le crédit). Aucun changement serveur.
