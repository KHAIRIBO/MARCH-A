# MARCHA — Documentation technique

Documentation de l'architecture et du fonctionnement complet du site. Pour l'installation et le déploiement, voir [README.md](README.md). Pour le crédit, la caisse employé (QR / NFC) et les finances, voir [PAYMENTS.md](PAYMENTS.md). L'application Android MARCHA Wallet (payer, recevoir et envoyer du crédit, NFC) est dans `mobile/` : voir [mobile/README.md](mobile/README.md) et la section 7 de PAYMENTS.md.

MARCHA (anciennement « MARCHÉO ») est une marketplace alimentaire/épicerie en ligne pour le Grand Tunis. Le dépôt contient à la fois le frontend et le backend.

## 1. Stack technique

| Couche | Techno |
|---|---|
| Frontend | React 18 + TypeScript, build avec Vite 6, routage « maison » (pas de react-router), icônes `lucide-react`, CSS brut |
| Backend | Node.js 20+ / Express 5 en TypeScript (exécuté via `tsx`), validation avec Zod 4 |
| Sécurité serveur | `helmet`, `cors`, `express-rate-limit`, `cookie-parser` |
| Images | `multer` (upload) + `sharp` (resize + conversion WebP) |
| Base de données / Auth / Stockage | Supabase (Postgres + Supabase Auth + Supabase Storage), via l'API Data `@supabase/supabase-js` (pas d'ORM type Prisma) |
| Déploiement | Vercel — frontend statique (`dist/`) + API Express encapsulée en fonction serverless (`api/handler.ts`) |

Il n'existe pas de fichier `prisma/schema.prisma` : les tables (nommées en `PascalCase`) sont créées/modifiées à la main via des fichiers SQL dans `supabase/migrations/`.

## 2. Arborescence du projet

```
francais/
├── api/handler.ts          # Point d'entrée Vercel : encapsule l'app Express
├── data/                   # CSV source du catalogue (102 produits tunisiens + sources de prix)
├── dist/                   # Build Vite (frontend statique)
├── mobile/                 # App Android MARCHA Wallet (Expo / React Native, voir mobile/README.md)
├── public/                 # Assets statiques (images, favicons, logo)
├── server/src/             # Code source de l'API (voir section 5)
├── src/                    # Code source du frontend React (voir section 3)
├── supabase/migrations/    # Migrations SQL manuelles (RLS, fonctions RPC, schéma)
├── vercel.json             # Règles de routage Vercel (API + fallback SPA)
├── vite.config.ts          # Config Vite + proxy dev vers l'API
└── .env.example            # Variables d'environnement nécessaires
```

### `server/src/`

```
server/src/
├── index.ts                 # Démarrage du serveur Express
├── app.ts                   # Config Express : helmet, CORS, cookies, montage des routers
├── config.ts                # Variables d'env validées par Zod
├── database.ts              # Client Supabase (clé secrète / service-role) — accès données
├── supabase-auth.ts         # Client Supabase (clé publique/anon) — login/signup
├── auth-profile.ts          # Lien entre comptes Supabase Auth et table User interne
├── promotion-pricing.ts     # Calcul du meilleur prix promo (arrondi en millimes)
├── product-readiness.ts     # Règle « ce produit peut-il être publié ? »
├── catalog-verification.ts  # Vérification des prix via le GraphQL public de Carrefour Tunisie
├── csv.ts                   # Parseur CSV pour l'import produits/stock
├── middleware/auth.ts       # requireUser / requireAdmin
└── routes/
    ├── auth.ts        # /api/auth/*        — connexion, inscription, session
    ├── catalog.ts     # /api/*             — catalogue public
    ├── customer.ts    # /api/customer/*    — adresses + commandes du client connecté
    ├── suppliers.ts   # /api/suppliers/*   — candidature « devenir fournisseur »
    ├── promotions.ts  # /api/promotions    — campagnes promo (public + admin)
    └── admin.ts        # /api/admin/*       — back-office complet (~2000 lignes)
```

### `src/` (frontend)

```
src/
├── App.tsx                  # ~1900 lignes : layout, routage client, toutes les pages publiques
├── AdminDashboard.tsx        # ~1450 lignes : back-office admin (tous les onglets)
├── AdminCategoriesPanel.tsx  # Onglet admin « Catégories »
├── AdminPromotionsPanel.tsx  # Onglet admin « Promotions »
├── api.ts                    # Wrapper fetch() + appels API typés
├── data.ts                   # Types partagés (Category, Product, Promotion) + formatPrice()
├── i18n.ts                   # Dictionnaire Français ⇄ Arabe tunisien
└── styles.css / admin.css    # Styles CSS (site public / back-office)
```

Il n'y a **pas** de routeur (ni Next.js ni React Router) : `App.tsx` lit `window.location.pathname` et bascule entre les composants de page « à la main », avec `history.pushState` pour mettre à jour l'URL. En production, `vercel.json` renvoie `index.html` pour toute route non-API (fallback SPA), ce qui permet à `/admin` de fonctionner après un rafraîchissement.

## 3. Pages du site public

| URL | Page | Rôle |
|---|---|---|
| `/`, `/accueil` | Accueil | Recherche, grille de catégories, produits en vedette, promotions, galerie « Vision » (images IA, non contractuelles — boutique pas encore ouverte), argumentaire producteurs/pros |
| `/marche` | Catalogue | Recherche, filtre par catégorie/prix, tri, pagination — alimenté par `GET /api/products` |
| `/promotions` | Promotions | Liste des campagnes actives + compte à rebours de fin de campagne |
| `/produits/:idOrSlug` | Détail produit | Galerie photo, prix (avec promo), origine, stock, ajout au panier |
| `/panier` | Panier | Panier persisté en `localStorage`, choix de zone de livraison, passage de commande |
| `/favoris` | Favoris | Produits mis en favoris (stockage client) |
| `/compte` | Compte | Connexion/inscription/déconnexion, adresses, historique de commandes |
| `/admin`, `/admin/*` | Back-office | Réservé aux comptes avec le rôle `admin` |

Un mode **« Coming soon »** peut être activé depuis l'admin (onglet Paramètres) : si désactivé, le site public entier affiche une page d'attente au lieu de l'accueil.

## 4. Back-office admin (`/admin`)

Onglets disponibles dans `AdminDashboard.tsx` :

- **Vue d'ensemble** — KPIs (produits publiés/en attente, commandes, chiffre 7 jours, stock faible, dernières commandes)
- **Produits** — liste filtrable, création/édition/suppression, import CSV en masse, upload d'image par SKU, recherche d'images Pexels, import d'image par URL externe, publication automatique des produits « prêts », revérification des prix (Carrefour Tunisie) et des liens d'images
- **Catégories** — arbre de catégories (1 niveau de sous-catégories), visibilité, ordre d'affichage
- **Promotions** — campagnes ciblant des produits et/ou catégories, remise en % ou montant fixe, planification, emplacement (accueil/catalogue/les deux)
- **Inventaire** — stock par produit, seuil de stock faible, import CSV de stock
- **Fournisseurs** — approbation/rejet/suspension des candidatures marketplace, commission
- **Commandes** — filtrage par statut, transition de statut (`pending → confirmed → preparing → ready → out_for_delivery → delivered/cancelled`)
- **Clients** — liste, recherche, activation/désactivation de compte
- **Zones de livraison** — CRUD (nom, ville, frais, codes postaux, actif)
- **Paramètres** — nom boutique, devise, seuil stock faible, activation du mode « coming soon »

## 5. Modèle de données

Les tables sont créées/modifiées via les migrations SQL de `supabase/migrations/` (appliquées dans l'ordre des noms de fichiers) :

1. `atomic_checkout.sql` — fonction `create_customer_order()` (commande atomique + réservation de stock + paiement)
2. `marketplace_rls.sql` — RLS sur toutes les tables + `transition_order_status()`
3. `marketplace_image_storage.sql` — bucket Supabase Storage public `marcheo-assets`
4. `supabase_auth_sessions.sql` — migration vers Supabase Auth
5. `products_promotions.sql` — tables `Promotion`, `PromotionProduct`, `PromotionCategory`
6. `nested_category_promotions.sql` — promos héritées sur les sous-catégories
7. `catalogue_verification_metadata.sql` — statuts de vérification image/prix/catégorie
8. `product_purchase_price.sql` — prix d'achat interne (jamais exposé publiquement)
9. `inventory_product_unique.sql` — un seul enregistrement d'inventaire par produit

### Entités principales

- **User** / **Role** / **UserRole** — comptes et rôles (`admin`, `supplier`, `customer`)
- **Category** — nom, slug, image, `parentId` (1 niveau de sous-catégories), visibilité
- **Supplier** — fournisseur marketplace (statut `pending|approved|rejected|suspended`, commission)
- **Product** — nom, slug, SKU unique, prix (`priceTnd`), prix d'achat interne, unité, origine, source (`marcha_direct` ou `marketplace`), statut (`draft|pending|published|archived`), + métadonnées de vérification (image/prix/catégorie)
- **ProductImage** — jusqu'à 8 images par produit
- **Inventory** — quantité, quantité réservée, seuil d'alerte (1:1 avec Product)
- **InventoryMovement** — historique des mouvements de stock (réception, ajustement, réservation, vente)
- **Address** / **DeliveryZone** — adresses clients et zones de livraison avec frais
- **Order** / **OrderItem** / **Payment** — commandes (statut, montants), lignes (prix figé au moment de la commande), paiement (uniquement « paiement à la livraison » actuellement)
- **Promotion** / **PromotionProduct** / **PromotionCategory** — campagnes promotionnelles
- **Setting** — réglages clé/valeur (boutique, seuil stock, mode « coming soon »)

### Règles métier critiques (fonctions SQL `SECURITY DEFINER`)

- `create_customer_order()` : vérifie l'adresse, la zone de livraison, le stock disponible et la quantité minimale, calcule le meilleur prix promo, crée la commande + réserve le stock + initie le paiement — tout en une seule transaction atomique.
- `transition_order_status()` : impose les transitions de statut autorisées et décrémente réellement le stock à la livraison (ou le libère à l'annulation).
- `save_promotion()` : valide qu'une promotion ne fait pas descendre un prix à zéro ou moins, et empêche les campagnes actives qui se chevauchent sur un même produit/catégorie.
- `get_product_effective_price()` : trouve la meilleure promotion active applicable à un produit (directe ou héritée de sa catégorie/catégorie parente).

**Règle de visibilité publique** : un produit n'apparaît sur le site que si son **image**, son **prix** et sa **catégorie** sont chacun marqués « vérifiés » (pas seulement renseignés), qu'il a au moins une photo, et qu'un mouvement de stock réel (réception/ajustement) existe.

## 6. API — vue d'ensemble des routes

Base locale : `http://localhost:4000` (proxée par Vite en dev). En production, Vercel redirige `/api/*` vers `api/handler.ts`.

| Préfixe | Fichier | Accès |
|---|---|---|
| `/api/auth/*` | `auth.ts` | Public (login limité à 10 req/15 min) |
| `/api/*` (catégories, produits, zones) | `catalog.ts` | Public |
| `/api/suppliers/*` | `suppliers.ts` | Public (formulaire de candidature) |
| `/api/customer/*` | `customer.ts` | Client connecté |
| `/api/transfers/*` | `transfers.ts` | Client connecté (transferts de crédit, jetons « Recevoir », recherche par numéro de compte) |
| `/api/promotions` | `promotions.ts` | Public (lecture) |
| `/api/admin/promotions/*`, `/api/admin/*` | `promotions.ts`, `admin.ts` | Admin uniquement |

Points clés :
- `GET /api/products` / `GET /api/products/:idOrSlug` — catalogue public filtré selon les règles de vérification ci-dessus
- `POST /api/customer/orders` — passage de commande (atomique côté base)
- `GET /api/customer/orders` — historique des commandes du client connecté
- `POST /api/admin/products/import-csv` — import en masse de produits (brouillons)
- `POST /api/admin/products/images/by-sku` — upload d'image associée à un SKU (conversion WebP automatique)
- `POST /api/admin/products/verify-prices` — revérification des prix via Carrefour Tunisie

Toutes les erreurs passent par un gestionnaire central (`http.ts`) qui renvoie `{ error: CODE, message }` avec un `requestId`, sans jamais exposer la pile d'erreur au client.

## 7. Authentification

- Fournisseur d'identité : **Supabase Auth** (email + mot de passe)
- Transport de session : cookies `httpOnly`, `sameSite=strict` (`marcheo_access` + `marcheo_refresh`), pas de token Bearer côté frontend
- App Android : en-tête `Authorization: Bearer` (routes `/api/auth/mobile/login`, `/mobile/refresh`, `/mobile/logout`). `requireUser` le lit en priorité, sans rafraîchir la session ni écrire de cookie ; l'app rafraîchit elle-même son jeton
- `requireUser` — vérifie le token, le rafraîchit si besoin, résout le compte interne `User` et ses rôles
- `requireAdmin` — exige le rôle `admin`
- **Migration des anciens comptes** : les comptes créés avant Supabase Auth (mot de passe `bcrypt`) sont automatiquement migrés à la première connexion réussie après la migration SQL correspondante
- Pas de compte admin créé via l'API : on promeut un compte existant via `ADMIN_EMAIL` + `npm run db:seed`

## 8. Intégrations tierces

- **Supabase** — base de données, authentification, stockage de fichiers (bucket public `marcheo-assets`, WebP uniquement, 8 Mo max)
- **Pexels** — recherche/import de photos libres de droit pour l'admin (optionnel, nécessite `PEXELS_API_KEY`)
- **Carrefour Tunisie (GraphQL public)** — source de vérification des prix du catalogue
- **Paiement** — aucune passerelle de paiement en ligne intégrée ; seul le « paiement à la livraison » existe actuellement
- **Images** — traitement systématique via `sharp` (redimensionnement + conversion WebP)
- Pas de suivi GPS, pas d'envoi SMS/e-mail autre que les e-mails natifs de Supabase Auth

## 9. Détails utiles

- **Devise** : TND (dinar tunisien), affiché avec 3 décimales (millimes) ; tous les calculs de prix côté serveur se font en millimes entiers pour éviter les erreurs d'arrondi
- **Langues** : français (par défaut) et arabe tunisien, via un dictionnaire de traduction fait main (`src/i18n.ts`), pas de framework i18n
- **Panier** : persisté côté client dans `localStorage` (`marcheo-cart`)
- **Numéro de commande** : format `MCH-AAAAMMJJ-XXXXXX`

## 10. Scripts utiles

| Commande | Rôle |
|---|---|
| `npm run dev` | Lance l'API (port 4000) et le frontend (port 5173) en parallèle |
| `npm run build` | Vérifie les types puis construit le site statique dans `dist/` |
| `npm start` | Lance uniquement l'API (usage production hors Vercel) |
| `npm run test:server` | Tests unitaires du serveur |
| `npm run audit:security` | Audit de sécurité en lecture seule avec la clé publique (voir PAYMENTS.md) |
| `npm run db:seed` | Initialise les rôles/catégories de base, promeut `ADMIN_EMAIL` en admin |
| `npm run db:seed:categories -- --apply` | Importe les catégories tunisiennes + photos CC0 |
| `npm run db:seed:products -- --apply` | Importe le catalogue de 102 produits tunisiens (brouillons) |
| `npm run test:server` | Lance les tests du serveur (pricing, CSV, vérification catalogue) |
| `npm run typecheck:server` | Vérifie les types côté serveur |
