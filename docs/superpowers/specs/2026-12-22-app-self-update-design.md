# MARCHA Wallet : mise à jour depuis l'app (design court)

Demande : « quand j'envoie une mise à jour, l'installer depuis l'application de l'utilisateur ». Approuvé : mise à jour APK dans l'app, fichiers sur Supabase Storage.

## Ce que voit l'utilisateur
- Au démarrage (et au retour dans l'app, au plus une fois par heure), l'app demande la dernière version au serveur.
- Version plus récente : bandeau « Nouvelle version x.y.z · Mettre à jour » sur l'accueil → écran Mise à jour (nouveautés, taille, barre de progression) → « Télécharger et installer » → Android affiche « Installer ». La première fois, Android demande d'autoriser MARCHA Wallet à installer des applis.
- Version trop ancienne (sous `minVersionCode`) : l'écran Mise à jour bloque l'app jusqu'à l'installation.
- Android ne permet pas une installation silencieuse hors Play Store : l'utilisateur appuie toujours sur « Installer ».

## Règles
- Le fichier téléchargé est vérifié (SHA-256 du manifeste) avant d'ouvrir l'installeur ; un fichier différent est supprimé. Android refuse aussi toute mise à jour non signée avec la clé MARCHA.
- L'app choisit l'APK de son processeur (arm64-v8a, sinon armeabi-v7a).
- La fonction marche à partir de la version qui la contient (v3) : la v3 s'installe encore à la main une fois.

## Serveur et stockage
- Bucket public `app` (migration à appliquer par le propriétaire) : `releases/marcha-wallet-<versionCode>-<abi>.apk` et `latest.json`.
- `GET /api/app/latest` (sans connexion) lit `latest.json` par le client admin (pas de cache CDN), le valide, et renvoie versions, notes et, par ABI, URL publique + SHA-256 + taille. Cache mémoire 60 s. 404 `NO_RELEASE` s'il n'y a rien.
- Publication : `npm run app:publish -- --version-code 3 --version-name 1.1.0 --arm64 <apk> --armv7 <apk> [--min 3] [--notes "…"]`, lancé par le propriétaire (écrit dans son Supabase).

## Approches écartées
- Mises à jour instantanées EAS Update : service Expo en plus, non choisi.
- Google Play : compte et validation Google, non choisi.
- APK universel : un seul fichier mais ~37 Mo au lieu de ~27 Mo à chaque téléchargement (le quota de sortie gratuit de Supabase est de 5 Go/mois).
