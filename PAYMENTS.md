# MARCHA — Paiements, caisse employé et crédit

Ce document décrit le système de paiement : le crédit MARCHA, l'encaissement par les employés (QR code, badge NFC, espèces, carte) et le suivi financier de l'administrateur. Il complète [DOCUMENTATION.md](DOCUMENTATION.md). Les transferts entre clients et l'application Android sont décrits en section 7.

## 1. Les quatre types d'argent

Le système ne les additionne jamais :

| Type | D'où il vient | Où on le voit |
|---|---|---|
| **Espèces** | Remises par le client à l'employé (`Payment.collectedMethod = cash`) | Finances → Argent réel |
| **Carte** | Terminal de paiement de l'employé (`collectedMethod = card`). MARCHA n'est pas relié au terminal : l'employé déclare l'encaissement. | Finances → Argent réel, à rapprocher du relevé du terminal |
| **Codes de recharge** | Vendus par Ooredoo ou les boutiques. L'argent est encaissé par le revendeur, pas par MARCHA. | Finances → « Codes de recharge utilisés » |
| **Crédit MARCHA** | Monnaie virtuelle : bonus de bienvenue, recharges, remboursements | Finances → Crédit MARCHA (virtuel) |

Le chiffre « Argent encaissé » de la vue d'ensemble ne compte plus que les espèces et la carte. Les commandes payées avec le crédit apparaissent séparément, sous « Ventes payées en crédit (virtuel) ».

## 2. Parcours

**Vente au comptoir ou en livraison (QR / NFC)**
1. L'employé ouvre `/employe` → « Nouvelle vente », saisit le montant (ou choisit une commande : le serveur calcule alors le montant lui-même).
2. Le client scanne le QR code personnel de l'employé, ou approche son téléphone de son badge NFC. Le lien ouvre `/payer/e/<jeton>`.
3. Le client se connecte si besoin, voit le montant, les articles et le prénom de l'employé, puis paie avec son crédit.
4. Les deux écrans affichent l'animation de paiement réussi. L'employé et le client reçoivent une notification, et le reçu est disponible des deux côtés.

**Espèces ou carte** : l'employé ouvre la commande → « Espèces » ou « Carte ». La commande passe à « payée » et l'encaissement est enregistré à son nom.

**Recharge** : le client saisit son code dans Mon compte → Mon crédit MARCHA.

## 3. Sécurité

- L'identité du payeur vient **toujours de la session** (cookie Supabase vérifié par `requireUser`). Le navigateur n'envoie jamais d'identifiant d'utilisateur.
- Tout mouvement d'argent se fait dans une fonction SQL `SECURITY DEFINER` avec verrou de ligne (`FOR UPDATE`). Ces fonctions sont retirées à `PUBLIC`, `anon` et `authenticated`, et accordées seulement à `service_role`, c'est-à-dire au serveur.
- Le solde ne peut pas devenir négatif (contrainte `CHECK` et contrôle dans `wallet_apply_ref`).
- Une vente est payée au plus une fois et remboursée au plus une fois (index uniques partiels sur `WalletTransaction.paymentRequestId`).
- Payer deux fois (double appui, nouvel essai après une coupure réseau) renvoie le premier résultat sans nouveau débit.
- Un QR code ne fonctionne que si son employé est actif et a encore le rôle employé. L'administrateur peut le remplacer (« Nouveau QR ») : l'ancien QR imprimé et le badge NFC cessent alors de fonctionner.
- Un montant en attente expire au bout de 15 minutes, et il n'y en a qu'un par employé.
- La page publique de paiement n'affiche que le prénom de l'employé, le montant et les articles : ni nom complet, ni adresse, ni téléphone, ni e-mail.
- Limites de débit : 60 requêtes par minute et par IP sur `/api/pay`, 10 paiements par minute et par compte, 10 essais de code de recharge par 15 minutes et par compte.
- Les paiements et recharges refusés sont enregistrés dans le Journal. Au bout de 5 refus en 15 minutes, les administrateurs reçoivent une alerte « Activité suspecte ».
- Les connexions des employés et des administrateurs sont enregistrées.

Vérification : `npm run audit:security` se connecte avec la clé **publique**, comme un attaquant, et vérifie qu'aucune table sensible n'est lisible et qu'aucune fonction d'argent n'est appelable. Ce script ne fait que lire.

## 4. NFC : ce qui marche et ce qui ne marche pas

- Le badge NFC contient simplement le lien du QR code de l'employé (enregistrement URL NDEF). Il se programme **une fois**, depuis `/employe` → « Programmer mon badge NFC », avec **Chrome sur Android** (Web NFC). Les autres navigateurs, et tous les navigateurs sur iPhone, ne savent pas écrire de tag NFC depuis un site web.
- Côté client, **la lecture** du badge ne passe pas par le site : c'est le téléphone qui lit le tag. La plupart des Android, et les iPhone XS et plus récents, ouvrent le lien quand on approche le téléphone, à condition que le NFC soit activé et l'écran déverrouillé.
- Un site web ne peut pas faire de NFC en arrière-plan, ni de « tap to pay » entre deux téléphones, ni émuler une carte bancaire. Le QR code reste donc la méthode universelle, et le badge NFC est un raccourci. L'application Android (section 7) lit le badge sans ouvrir le navigateur et permet le transfert entre deux téléphones.
- Badges conseillés : NTAG213/215/216, non verrouillés, 144 octets ou plus.

**Tester** : programmez un badge avec Chrome Android, approchez un autre téléphone → la page `/payer/e/…` doit s'ouvrir. Sur ordinateur, le lien du QR code peut aussi être ouvert directement.

## 5. Configuration Supabase (manuelle)

Les migrations s'appliquent à la main dans l'éditeur SQL de Supabase, **dans l'ordre** :

1. `20261220120000_employee_payments.sql`
2. `20261220140000_wallet_codes_activity.sql`
3. `20261220160000_qr_wallet_payment.sql`
4. `20261220180000_employee_pay_points.sql`
5. `20261220200000_pos_security_finance.sql`
6. `20261220220000_optional_zone_delivery_confirmation.sql` (zone facultative, confirmation « livrée / non livrée »)

Elles ne font qu'ajouter des éléments : aucune donnée n'est supprimée, et chaque fichier peut être rejoué sans risque. La fin du fichier 5 indique comment revenir en arrière.

Pour les transferts entre clients, appliquez ensuite `20261222120000_wallet_transfers.sql` (voir section 7).

Après la migration 5, vous pouvez lancer `supabase/tests/pos_payments_test.sql` dans l'éditeur SQL. Il crée ses propres comptes de test et finit par `ROLLBACK` : rien n'est conservé. Il doit afficher 11 messages « PASS ».

Aucune variable d'environnement nouvelle n'est nécessaire. La clé secrète Supabase reste côté serveur uniquement : le frontend n'en contient aucune.

## 6. Limites connues

- **Pas de passerelle de paiement** : la carte bancaire passe par le terminal de l'employé, qui déclare lui-même l'encaissement. Le rapprochement se fait avec le relevé du terminal.
- **Pas de temps réel** : l'écran de l'employé interroge le serveur toutes les 2,5 secondes, et les notifications toutes les 20 à 30 secondes. Il n'y a ni WebSocket ni notification push quand l'application est fermée.
- **Une vente liée à une commande** se rembourse en annulant la commande, qui rend le crédit automatiquement. Le bouton « Rembourser » de Finances ne concerne que les ventes libres.
- **Expiration** : un montant dépassé passe à « expiré » quand quelqu'un ouvre la page de paiement. Les autres écrans l'affichent déjà comme expiré grâce à son heure limite. Il n'y a pas de tâche planifiée.
- **Codes de recharge** : MARCHA ne connaît pas les ventes des revendeurs. Seuls les codes utilisés sont comptés.
- **Réinitialisation du mot de passe d'un employé** : l'administrateur choisit un nouveau mot de passe et le communique lui-même. Aucun e-mail n'est envoyé.
- **Transferts et app Android** : voir les limites en fin de section 7.
- **Tests** : les tests automatiques couvrent la logique pure (dates de Tunis, erreurs, seuil d'alerte, codes) et l'audit de sécurité en lecture. Les règles d'argent sont testées par le script SQL ci-dessus, à lancer à la main. Il n'y a pas de test de bout en bout dans un navigateur.

## 7. Transferts entre clients et app Android

L'application **MARCHA Wallet** (Android, dossier `mobile/`, voir [mobile/README.md](mobile/README.md)) permet de payer en boutique, de recevoir du crédit et d'en envoyer à un autre client. Elle utilise la même base et la même API que le site. Le crédit transféré reste virtuel : pas de retrait, pas de passerelle de paiement.

**Parcours**
- **Payer** : l'app lit le badge NFC de l'employé (ou son QR code) et ouvre le même paiement que la page `/payer/e/<jeton>` (`POST /api/pay/employee/:token/requests/:id/wallet`).
- **Recevoir** : l'écran « Recevoir » demande un jeton (`POST /api/transfers/receive-token`) valable **2 minutes** et utilisable **une seule fois**. Le téléphone se comporte alors comme un tag NFC contenant le lien `https://<domaine>/recevoir/<jeton>`, et affiche le même lien en QR code ainsi que le numéro de compte. Un nouveau jeton est émis chaque minute (à mi-vie) et après chaque crédit reçu. L'ancien reste valable jusqu'à son expiration, sauf si le montant demandé change : un expéditeur qui vient de lire le jeton a donc toujours au moins une minute pour finir l'envoi. Le téléphone ne répond au NFC que tant que cet écran est ouvert et l'app au premier plan.
- **Envoyer** : en touchant le téléphone de celui qui reçoit, en scannant son QR code, ou en saisissant son **numéro de compte**. L'app affiche « Envoyer à Sami B. » (prénom + initiale seulement), puis le montant (bloqué si le destinataire a demandé un montant), une note facultative (80 caractères au plus) et ce qu'il reste à envoyer aujourd'hui. L'envoi demande l'empreinte ou le code du téléphone.
- Ouvert dans un navigateur, un lien `/recevoir/<jeton>` affiche une page qui invite à installer l'app.

**Numéro de compte** : 10 chiffres, affichés `XXXX XXXX XX`. Le premier chiffre n'est jamais 0 et le dernier est une clé de Luhn, qui détecte une faute de frappe avant tout appel au serveur. Il est créé automatiquement pour chaque compte (trigger SQL) et ne change jamais. Le client le voit dans l'app (Profil, Recevoir) et sur le site (Mon compte → Mon crédit MARCHA). L'administrateur le voit dans la liste des clients, où la recherche accepte aussi ce numéro.

**Plafond d'envoi** : **100 DT par jour** par défaut (jour calendaire de Tunis). L'administrateur le change client par client (Clients → « Plafond d'envoi / jour »), de 0 à 10 000 DT. **0 bloque les envois.** C'est un total par jour : un seul envoi ne peut donc pas dépasser le plafond non plus. Si l'administrateur baisse le plafond sous ce qui a déjà été envoyé ce jour-là, le reste affiché est 0 et les envois sont refusés. Chaque changement de plafond est inscrit au Journal.

**Sécurité**
- L'app s'authentifie avec `Authorization: Bearer <jeton d'accès Supabase>` (`POST /api/auth/mobile/login`, `/mobile/refresh`, `/mobile/logout`). Le site garde ses cookies, rien ne change pour lui. L'identité de l'expéditeur vient toujours de la session vérifiée.
- Le transfert se fait dans la fonction SQL `wallet_transfer` (`SECURITY DEFINER`, accordée seulement à `service_role`). Elle verrouille les deux comptes dans un ordre fixe, vérifie le jeton, le montant, le solde et le plafond du jour, puis débite et crédite dans la même transaction. Les transferts ne sont jamais comptés comme des ventes ni comme de l'argent encaissé dans Finances.
- Seule l'empreinte SHA-256 des jetons est stockée (table `ReceiveToken`). Un numéro de compte saisi est échangé contre un jeton à usage unique valable 2 minutes : l'app ne reçoit jamais l'identifiant du destinataire.
- Chaque envoi porte un identifiant unique créé par l'app (`clientRequestId`). Un nouvel essai après une coupure réseau renvoie le premier résultat, sans second débit.
- Limites : 10 recherches de numéro de compte par 15 minutes, 60 jetons « Recevoir » par 15 minutes et 10 envois par minute, par compte. Les refus suspects (jeton invalide ou déjà utilisé, destinataire introuvable, envoi à soi-même) sont inscrits au Journal et comptent pour l'alerte « Activité suspecte ».
- L'app se verrouille à l'ouverture et après 5 minutes en arrière-plan. Sur un téléphone sans verrouillage d'écran, l'app ne peut rien demander de plus et le serveur reste seul juge.

**Configuration (manuelle)**
1. Appliquer `supabase/migrations/20261222120000_wallet_transfers.sql` dans l'éditeur SQL de Supabase, après les migrations précédentes. Elle ne fait qu'ajouter des éléments, peut être rejouée sans risque, et sa fin indique comment revenir en arrière. Tant qu'elle n'est pas appliquée, les routes `/api/transfers` répondent `503 TRANSFER_MIGRATION_REQUIRED` et le reste du site fonctionne comme avant.
2. Lancer `supabase/tests/wallet_transfer_test.sql` dans l'éditeur SQL. Il crée ses propres comptes et finit par `ROLLBACK`. Il doit afficher **14 messages « PASS »**.
3. Vérifier que `CLIENT_ORIGIN` contient le domaine public du site : les liens NFC et QR de l'écran « Recevoir » en dépendent.
4. `npm run audit:security` vérifie aussi les nouvelles tables et fonctions.

**Limites connues**
- **Android seulement** : iOS ne permet pas à une app de se comporter comme un tag NFC. L'écran « Recevoir » doit être ouvert, téléphone déverrouillé.
- **Pas de notification push** : le destinataire voit le crédit arriver tant que l'écran « Recevoir » est ouvert (vérification toutes les 2,5 secondes), sinon à la prochaine ouverture de l'app ou dans ses notifications sur le site.
- **Expiration du jeton** : un expéditeur qui met plus d'une minute entre la lecture et l'envoi peut tomber sur un jeton expiré (2 minutes au plus). L'app le lui dit et propose « Recommencer ». Changer le montant demandé annule les jetons déjà affichés.
- **Cadre légal** : permettre aux clients de s'échanger du crédit rapproche MARCHA d'un service de paiement. Faites vérifier ce point (réglementation de la Banque centrale de Tunisie) avant une ouverture au public.
