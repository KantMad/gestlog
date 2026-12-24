# 10 — Guide complet des écrans (fonctionnement, sources, impacts)

> Ce fichier décrit **chaque écran** de GestLog : à quoi il sert, **d'où viennent ses
> données**, ses fonctionnalités, ses **impacts sur le reste de l'outil**, et ses pièges.
> Objectif : qu'une personne qui reprend le projet comprenne tout sans relire le code.
> Le **centre d'aide utilisateur** (écran `/aide`) reprend ces infos en version grand public.


## Menu de navigation

Le menu (`src/lib/navigation.ts`, rendu par `components/layout/sidebar.tsx`) est **groupé
par étape du flux métier**, pas à plat : 26 entrées alignées devenaient illisibles.

| Groupe | Écrans |
|---|---|
| *(premier niveau)* | Tableau de bord |
| **Marchandise** | Import, Correction réception, Comparaison, Échantillons, Infos produits, Recherche EAN, Renommage photos |
| **Commandes** | Commandes client, Lancement de commande, Contrôle commandes, Vente en conditionnelle |
| **Répartition & expédition** | Répartition, Répartition magasin, Préparation, Livraisons, Vue dépôt, Récap clients, À vendre, Placement dépôt |
| **Analyse** | Analyse de l'offre, Statistiques, Comparaison saisons / catalogues, Comparaison clients, Historique des ventes, Ruptures de stock, Tendances, Suivi des collections |
| **Fichiers & exports** | Fichier d'intégration CC, Création produits Texas, Exports |
| *(premier niveau)* | **BtoC** |
| **Réglages** | Configuration, Utilisateurs *(admin)* |
| *(bas de menu)* | Centre d'aide, Mon compte |

⚠️ **Tableau de bord et BtoC restent hors groupe** : consultés en permanence, ils ne doivent
jamais coûter un clic de plus. Le bas de menu (aide + compte) est séparé car accessible à
tout utilisateur connecté, quelles que soient ses permissions.

**Largeur du menu (ordinateur)** : le bord droit du menu se tire à la souris (200 à 480 px)
pour lire les noms en entier. Double-clic sur ce bord = retour à la largeur normale (256 px) ;
au clavier, flèches gauche/droite (Maj = grand pas), Début = largeur normale. La largeur est
**mémorisée par utilisateur** dans le navigateur (`localStorage`, clé `gestlog.nav.width.<id
utilisateur>`) : elle suit la personne connectée sur ce poste, mais pas d'un ordinateur à
l'autre. Elle passe par la variable CSS `--sidebar-w`, que la marge du contenu
(`app/(app)/layout.tsx`) suit aussi. Sur mobile, le menu reste un tiroir de largeur fixe.

⚠️ **« À vendre » est dans Répartition & expédition**, pas dans Analyse : l'écran sert à
écouler du stock, il appartient au parcours de la marchandise, pas au reporting.

Comportement : groupes repliables mémorisés en `localStorage`, groupe de la page courante
toujours ouvert, pastille sur un groupe replié contenant l'écran actif.

**Le centre d'aide indique l'emplacement de chaque écran** : chaque fiche porte un
`screen` (le href), et `menuPath()` en déduit « Menu : Répartition & expédition › À vendre ».
La page `/aide` affiche aussi un **plan complet du menu**, filtré par les droits. Ces
libellés ne sont **jamais recopiés en dur** — déplacer une entrée de `NAV_TREE` met l'aide à
jour toute seule. Un test vérifie que `menuPath` répond pour **chaque** écran de
`APP_SCREENS` : sans emplacement, une fiche dirait quoi faire sans dire où. Les garanties de
filtrage par droits (groupe vide masqué, groupe à un seul écran aplati) sont décrites dans
[`05-authentification.md`](05-authentification.md) et verrouillées par `navigation.test.ts`.

## Contexte : les 3 systèmes externes

| Système | Éditeur | Rôle | Entrée dans GestLog |
|---|---|---|---|
| **TIO** | **Tech in Touch** | Prise de commande B2B + PIM produit | **Automatique** via un **n8n hébergé sur OVH** → `/api/sync/*`. Commandes taguées `source=TIO` (**archive**). |
| **Texas Win** | **Asti** | **ERP** — données de commande « vérité » après corrections | **Import manuel** (Import → Commandes clients (Texas)) → `source=TEXAS` (**source de vérité**). |
| **WooCommerce** (+ **Brevo**) | site MCS | Ventes **BtoC** + marketing VIP | Sync Woo (n8n) → tables `Btoc*` ; VIP poussés vers Brevo. |

**Règle de lecture B2B (essentielle) :** une saison peut contenir des commandes TIO **et**
Texas. Tous les écrans B2B agrégés lisent **Texas si la saison a des commandes Texas avec des lignes, sinon TIO** (repli),
via `resolveOrderSource(seasonId)` / `resolveOrderSourceBySeasonName` (`src/lib/order-source.ts`).
Détail : [`08-fonctionnalites.md`](08-fonctionnalites.md).

## Le flux B2B de bout en bout

```
Commande client (TIO auto / Texas manuel)  ─┐
                                            ├─►  Répartition (allocation)  ─►  Préparation
Commande fournisseur (import) ─► Réception ─┘        (stock reçu réparti)      (livraisons)
                                                                                    │
        Comparaison commande/réception (contrôle écarts)                            ▼
        Dashboard / Statistiques / Comparaisons (analyse)              Dépôt → Livraisons → Caisse
```

- **Import** alimente commandes clients, commandes fournisseurs, réceptions, stock.
- **Réception** = ce que le fournisseur a réellement livré → devient le **stock disponible**.
- **Répartition** partage ce stock entre boutiques selon la config (rang, plafonds).
- **Préparation** transforme une répartition **validée** en livraisons, puis **Dépôt**,
  **Livraisons** (BL/FAC entrepôt) et **Caisse** (réception de stock magasin).

## Comment c'est codé (résumé)

Next.js 15 (App Router) + React 19 + TypeScript ; Prisma 7.8 (client `src/generated/prisma`,
adaptateur `@prisma/adapter-pg`, beaucoup de SQL brut) ; PostgreSQL (Supabase) ; Tailwind v4 +
composants shadcn ; graphes recharts ; Excel via `xlsx` ; PDF via `pdfjs-dist`. Détails :
[`01-architecture.md`](01-architecture.md). Déploiement VPS OVH + pm2 + `deploy.sh` :
[`02-deploiement.md`](02-deploiement.md). Schéma : [`03-base-de-donnees.md`](03-base-de-donnees.md).

---

# Écrans — référence détaillée

## Import (`/import`)
- **Rôle** : alimenter le système B2B depuis des fichiers Excel, **rattachés à une saison
  cible choisie explicitement** (distincte de la saison active), avec suivi et annulation.
- **4 onglets → endpoints** : **Commandes clients (Texas)** (`/api/import/texas-orders`,
  parseur dédié `parseTexasClientOrders`, décodage par gamme, `source=TEXAS`), Commandes
  fournisseurs (`/api/import/supplier-orders`, StatGen + légende gammes), Réceptions
  (`/api/import/receptions`, Packing List, tailles par nom), Stock (`/api/import/stock`,
  Excel générique avec **mapping manuel**).
- ⚠️ **L'import manuel des commandes clients TIO a été retiré** : les commandes TIO
  n'arrivent plus que par la **synchro n8n automatique** (`/api/sync/orders`, `source=TIO`,
  archive). Déposer un StatGen client TIO affiche un message explicite (→ utiliser Texas).
  La route `/api/import/client-orders` + `client-order-mapper` / `importMcsClientOrders`
  existent encore mais **ne sont plus appelés par l'UI** (repli technique).
- **Fonctionnalités** : auto-détection de format MCS (`detectMcsFormat`) avec alerte si mauvais
  onglet ; aide contextuelle par onglet ; **bloc « Imports récents » supprimables**
  (`/api/import/logs`, chaque import tague ses entités via `importLogId` → suppression
  propre) ; **éditeur de correction de réception** (`/import/receptions`).
- **Impacts** : Texas devient la **vérité** de la saison (les écrans basculent) ; TIO passe en
  archive. Une commande = **une seule saison**. Les commandes fournisseurs **créent** un
  produit absent du référentiel (avec sa grille). Supprimer une commande fournisseur supprime
  aussi ses **réceptions** (cascade).
- **Un colisage peut couvrir PLUSIEURS commandes fournisseur.** Quand le fichier porte une
  colonne « COMMANDE FOURNISSEUR » (ou « CDE/CMD FOURNISSEUR », coquille
  « FOURNISEUR » comprise), le parseur rattache chaque ligne à SA commande et l'import crée
  **une réception par commande**, numérotée `<n° réception>-<n° commande>`.
  - *Cas réel « W26 KATA LOT 4 PL GESTLOG » : 100748 (7 lignes, 990 pièces) et 100747
    (1 ligne, 5 pièces), total 995 conforme au fichier.* Avant, les 5 pièces de la seconde
    commande étaient rattachées à la première.
  - ⚠️ Le **n° de commande fait partie de la clé d'agrégation** : deux commandes du même
    fichier livrant la même référence/coloris ne fusionnent plus.
  - L'écran affiche les blocs détectés (n° · lignes · pièces · fournisseur, ou
    « commande inconnue de cette saison ») avec une case **« Créer une réception par
    commande »**, cochée par défaut. Décochée, on retombe sur l'ancien comportement.
  - Le fichier fait alors **autorité** : le champ « Commande fournisseur à rattacher »
    disparaît, il ne sert qu'aux fichiers SANS colonne de commande.
  - L'analyse est faite **côté navigateur** (le fichier y est déjà parsé) et croisée avec
    les commandes de la saison déjà chargées — aucun aller-retour serveur supplémentaire.
- **Pièges** : couleur = code avant le tiret (`208-Cognac`→208) ; réf réception tiret→underscore ;
  réceptions : importer la commande fournisseur **d'abord** (auto-rattachement). ⚠️ Un
  **« produit introuvable »** signifie que la ligne est **écartée** — à traiter, pas à ignorer :
  soit un **code couleur divergent** (→ **équivalence couleur**), soit un **produit non encore
  synchronisé** depuis TIO.

## Correction de réception (`/import/receptions`)
- **Rôle** : corriger une réception importée sans tout réimporter (ex. 2 couleurs échangées).
- **Source** : `SupplierReception` + `ReceptionLine` + `Product` ; couleurs disponibles par
  référence pour permuter. **Mêmes droits que l'écran Import**.
- **Fonctionnalités** : liste des réceptions (recherche fournisseur/n° commande), éditeur
  (changer la couleur d'une ligne, éditer les quantités par taille, ajouter/supprimer,
  **total dynamique** en pied), journalisé (`lastEditedBy`/`lastEditedAt`).
- **Impacts** : recalcule les écarts commande/réception **et** le stock disponible pour la
  répartition (lecture live des `ReceptionLine`). Deux lignes qui retombent sur le **même produit**
  (réf + code couleur) sont **fusionnées à l'enregistrement** (quantités additionnées par taille) —
  une réception ne stocke qu'une ligne par produit, et le fichier source peut légitimement porter
  un produit sur plusieurs colis (`api/import/receptions/[id]` PATCH).

## Répartition (`/allocation`)
- **Marque des sessions (historique + détail)** — `src/lib/brand.ts`, testé.
  La marque se lit sur les **deux premières lettres de la référence** : `TH` → **TDH**,
  `CC` → **Country Classic**, tout le reste → **MCS** (repli volontaire, pas un
  « inconnu »). *Référentiel : 400 TDH, 1 311 Country Classic, 7 178 MCS.*
  - L'historique affiche les marques à côté des fournisseurs, séparées par un trait —
    ce sont deux notions différentes sur la même ligne. Le détail les pose à côté du titre
    (`PageHeader` accepte désormais un `badge`).
  - Côté liste, `/api/allocation/sessions` ne remonte que les **préfixes DISTINCTS** par
    session (`UPPER(LEFT(p.reference, 2))`) : inutile de rapatrier toutes les références
    pour n'en lire que deux lettres. Côté détail, le calcul se fait dans l'écran, les
    lignes y étant déjà chargées.
  - ⚠️ **Ne pas confondre avec `lib/a-vendre-season.ts`**, qui lit la **première** lettre
    pour en déduire la saison. Les deux lectures coexistent sur la même référence :
    `RMPULL_W001` est une **MCS** (préfixe RM) de la saison **AH26** (lettre R).

- **Rôle** : répartir les quantités **reçues** entre boutiques quand le stock ne suffit pas,
  ajuster à la main, valider en session, exporter.
- **Écarter un produit à la main** (vue « Par produit ») : une case **« Exclure de la
  répartition »** à côté de la référence retire le couple **référence + couleur** de la
  répartition **et de la validation** (réception défectueuse, coloris douteux… — **aucun motif
  demandé**). La carte est grisée, la référence barrée, un rappel rouge **« N produits exclus »**
  s'affiche dans la barre d'outils et le bouton indique le nombre exact de lignes validées.
  Rien n'étant enregistré, **le stock n'est pas consommé** : les pièces restent disponibles pour
  une répartition ultérieure. L'état (`excludedProducts`) **survit à une relance de simulation**
  (c'est une décision métier, pas un filtre d'affichage) mais est réinitialisé au **changement de
  saison** ; il est persisté avec la simulation.
- ⚠️ **La colonne « Cmd. clients » = le RESTE À LIVRER**, pas la commande d'origine : ce qui a
  déjà été livré à la boutique dans une répartition **validée** en est déduit, et une ligne
  entièrement livrée **disparaît**. C'est ce qui permet de faire correspondre le reste dû au
  stock d'une **2ᵉ réception** (cf. `08`). Une réception partielle ne « re-demande » donc plus
  ce qui est déjà parti.
- ⚠️ **Le DISPONIBLE n'est pas le reçu** :
  `disponible = reçu − échantillons − déjà réparti dans les répartitions VALIDÉES de la saison`.
  Une pièce engagée dans une répartition validée n'est plus redistribuable : sans cette
  déduction, importer une 2ᵉ réception d'un fournisseur remettait en jeu le stock de la 1ʳᵉ,
  déjà réparti et validé. La déduction lit `AllocationLine.allocatedBySize` des sessions
  `status = "VALIDATED"`. **En REPRISE, la session rejouée est exclue** (`excludeSessionId`) —
  sinon elle se déduirait elle-même. Le serveur renvoie `availableByProduct` (et
  `allocatedElsewhereByProduct`) ; l'écran s'en sert pour **plafonner les ajustements manuels
  et le « Répartir surplus »** — les plafonner sur le reçu laisserait réattribuer des pièces
  déjà engagées. *Ordre de grandeur AH26 au moment de la mise en place : 8 sessions validées,
  16 976 pièces déjà engagées.*
  - **Produits entièrement engagés MASQUÉS** : un produit **reçu** mais dont il ne reste
    **rien** (échantillons + répartitions validées) n'affiche que des lignes à 0 / « Annulé »
    à −100 %, ce qui laisse croire à tort que les boutiques n'ont pas été servies (elles
    l'ont été, dans une répartition précédente). Ces produits sont donc **masqués par défaut**
    dans les deux vues, avec un lien **« Afficher les N produits entièrement engagés »** dans
    la barre d'outils (rien ne disparaît en silence). ⚠️ Un produit **jamais reçu** n'est pas
    concerné : c'est le filtre **« Non réceptionné »** qui le gère.
    *Mesuré sur AH26 : 134 produits masqués sur 709 (713 lignes) — **0 pièce allouée** dedans,
    donc rien de distribuable n'est caché.*
    Ils sont **aussi exclus de la VALIDATION** (`linesToValidate`) : sinon la session
    enregistrait pour eux des lignes à **0 en « Annulé »**, alors que ces boutiques ont bien
    été servies dans une répartition précédente — la confusion se serait déplacée dans les
    données. L'exclusion est **indépendante du bouton d'affichage** (réafficher ne revalide
    pas). Le bouton indique alors « Valider N ligne(s) ».
  - **Affichage (vue « Par produit »)** : sous « Reçu fourn. », mentions *« dont N éch. »*
    (échantillons) et *« dont N engagé »* (déjà réparti/validé, en violet), plus une tuile
    **« Dispo »** = reçu − échantillons − engagé (rouge à 0) → on voit d'un coup pourquoi un
    produit n'a plus de stock à répartir.
- **Sources** : demande = `ClientOrder`/`ClientOrderLine` (**source active** via
  `resolveOrderSource`) ; **stock = réceptions live** (`SupplierOrder.receptions.lines`
  agrégées par produit) ; config = `ClientSeason` (rang, plafonds, seuil, rotation) ;
  EAN = `ProductSizeEan`. Validation → `AllocationSession` + lignes.
- **Base « Production prévue »** (GESTLOG-25, 17/12/2026) : sélecteur **Répartir sur** en haut
  de l'écran. *Production prévue* = on répartit sur un **fichier des quantités produites**
  (ex. « QUANTITES PROD COUNTRY S27 FORTIUS » : Référence | Libellé | Catégorie | Coloris |
  Libellé coloris | tailles… | Total) importé via **Importer un fichier de prod**
  (`POST /api/allocation/production`, lu côté écran par `parseProductionSheet`). Les produits
  sont reconnus par **référence + coloris** ; les tailles sont lues **par nom d'en-tête** et
  rapprochées de `Product.sizeScale` (XXL ↔ 2XL…) ; la colonne Total du fichier est **ignorée**
  (le fichier réel avait une ligne fausse : CH04/752 Total 121 pour 128 pièces). Le fournisseur
  est **déduit** des commandes fournisseur de la saison (le fichier porte le nom de l'usine,
  pas celui de GestLog : Fortius → APPARELSTUDIO).
  - La simulation remplace les réceptions par le fichier (`productionForecastId`), restreint la
    demande aux produits du fichier, sans échantillons ; elle déduit quand même le déjà-validé.
  - Validation → session **`PREVISIONNEL`**, `kind = PRODUCTION` : jamais déduite du
    disponible (seules les `VALIDATED` le sont), **jamais de livraison** (`generator` exige
    `VALIDATED`), **pas de +1 de rotation**. « Reprendre pour modifier » la rejoue sur son
    fichier et la met à jour en place.
- **Reprise prod → réception** : base *Réception fournisseur* + **Reprendre le travail d'une
  répartition prod** (`fromProductionSessionId`). Pour chaque produit **présent dans la prod ET
  reçu** (et non décoché, `productionTakeoverExcludedIds`), `reconcileProductionTakeover`
  (`src/lib/allocation/production.ts`, testé) rejoue l'alloué prod : plafonné à la commande
  actuelle **+ le surplus volontaire de la prod** (alloué − commandé prod) ; manque de réception
  → pièces reprises une à une à la boutique **la mieux servie en %**, en évitant de créer un
  trou de taille, puis rang/rotation ; trou inévitable → règle `enforceNoSizeGaps`. Pièces en
  plus → **rien d'office**, proposées en « +N à répartir » (même `distributeSurplus`). Les autres
  produits passent par le moteur normal. La réponse porte `productionComparison` (prévu / reçu /
  écart par taille, statut IDENTIQUE / PLUS / MOINS / MIXTE / NOUVEAU / NON_RECU, repris aux
  boutiques, plafonné) et chaque ligne reprise porte `prodAllocated` (affiché « prod : X (±N) »).
  À la validation, la nouvelle session porte `basedOnSessionId` → la répartition prod n'est
  **jamais écrasée**.
- **Moteur** (`src/lib/allocation/engine.ts`, 8 règles) : si reçu ≥ demande → tout alloué ;
  sinon pro-rata par taille + arrondis aux mieux classés, **cap réduction ligne/commande borné
  au stock réellement reçu** (pas de pièce « fantôme »), pas de trous de taille, chacun reçoit
  quelque chose, tri par rang puis rotation, seuil mini → statut EN_ATTENTE.
- **Fonctionnalités** : vues **par boutique / par produit** (en-tête produit : Cmd. clients /
  Reçu fourn. / **Écart = Reçu−Commande** / Alloué) ; édition cellule ; **filtre réception**
  (Tout / Réceptionné / Non) ; **bouton « Répartir surplus »** (pièces livrées en plus,
  prorata des commandes, ranking pour arrondis) ; **persistance de la simulation**
  (sessionStorage, restaurée en changeant de page) ; exports **Excel** + **EAN/quantité**.
- **Impacts** : nécessite commandes + **réceptions** + config `ClientSeason` active. En aval,
  la **validation** alimente la Préparation. Corriger une réception puis **Relancer** recompute
  la répartition (la simulation lit les réceptions live).
- **Pièges** : sans `ClientSeason` pour un client, aucune règle ne s'applique ; le surplus ne se
  répartit que sur des tailles commandées ; une session **validée** est un instantané figé.

## Configuration (`/configuration`)
- **Rôle** : régler **par client et par saison** les paramètres de la répartition.
- **Source** : `ClientSeason` via `GET /api/clients?seasonId=`, écriture
  `PATCH /api/client-seasons/[id]`.
- **Champs** : `ranking` (rang, plus petit = servi en premier), `maxReductionOrder` (% max
  commande), `maxReductionLine` (% max ligne), `minDeliveryThreshold` (seuil min. livraison),
  `rotationScore` (départage à rang égal), `isActive`. Édition inline, popover d'aide.
- **Impacts** : consommé directement par le moteur de répartition. **Sans saison active, rien
  ne s'affiche.** Le PATCH prend l'id du `ClientSeason` (exposé en `season.id`), pas l'id client.

## Préparation (`/deliveries`)
- **Rôle** : transformer une répartition **validée** en livraisons boutique et piloter leur
  statut jusqu'à l'expédition.
- **Source** : `Delivery`/`DeliveryLine` (liés à `AllocationSession`), `ShipmentGroup`,
  `EanExport`, `ProductSizeEan`.
- **Fonctionnalités** : `generate` (lit une session **VALIDATED**, ne garde que les lignes
  **LIVRABLE** > 0, une livraison par client, statut PLANIFIEE) ; cycle de statut
  PLANIFIEE→EN_PREPARATION→ENVOYEE_DEPOT→VALIDEE_DEPOT→**EXPEDIEE** avec horodatages ; export
  **EAN CSV** (`ean;quantité`) requis avant envoi dépôt ; **intégration caisse** automatique
  au statut `EXPEDIEE` (`sendDeliveryToCaisse`, non bloquante).
- **Impacts** : nécessite une **session d'allocation validée**. Déclenche la caisse en aval.
  Numérotation `deliveryNumber` **globale** (toutes saisons).
- **Pièges** : EAN manquants → `MISSING_ref_color_size` ; seules les lignes LIVRABLE génèrent
  des livraisons ; un échec caisse est tracé (`caisseSyncStatus=FAILED`) sans bloquer.

## Vue dépôt (`/depot`)
- **Rôle** : côté entrepôt, valider la **réception physique** des livraisons envoyées, saisir
  le nb de colis, signaler des anomalies.
- **Source** : `Delivery` filtrées `status ∈ {ENVOYEE_DEPOT, VALIDEE_DEPOT}` (**pas de filtre
  saison**, vue globale). Actions via `PATCH /api/deliveries/[deliveryId]`.
- **Pièges** : ne pas confondre avec **Livraisons** (`/shipments`) qui ingère les BL/FAC FTP —
  la Vue dépôt travaille sur les `Delivery` **internes** issues de la répartition.

## Livraisons (`/shipments`)
- **Rôle** : consulter les **BL et factures importés de l'entrepôt** (FTP), regroupés par
  commande TIO ; ouvrir le PDF, voir le détail des lignes.
- **Import manuel** (`/api/shipments/import`, droit d'écran `/shipments` — **pas** la clé de
  synchro) : dépose un export Texas « CodesBarres » contenant **un ou plusieurs BL**.
  Aperçu obligatoire en `dryRun` avant toute écriture — documents, pièces, période,
  boutiques, doublons, types de traitement — puis second clic pour écrire.
  - 🔴 **Pourquoi cet écran alors que n8n synchronise déjà** : *le dépôt FTP `/in/EAN`
    n'a plus reçu un seul fichier depuis le 10/06/2026*, et le workflow réimporte chaque
    nuit les mêmes 294 fichiers **en succès**. Un flux mort et un flux sain se
    ressemblaient exactement. L'import manuel rend le rattrapage possible sans l'entrepôt.
  - 🔴 **Découpage par « N° Document »** (`src/lib/warehouse-import.ts`, testé).
    L'implémentation d'origine lisait l'en-tête sur la **première ligne du fichier** et
    sommait tout le reste : le fichier réel de **475 documents / 63 679 pièces** serait
    devenu **un seul document** portant le premier numéro, sans erreur. Les deux chemins
    (FTP et manuel) partagent désormais ce découpage.
  - ⚠️ **Un export groupé ne porte aucun `IS-`/`PO-` dans son nom** : `tioOrderNumber`
    reste nul, donc **pas de lien BL ↔ commande TIO**. Le rattachement se fait par le
    seul `clientCode`. L'écran le dit avant d'importer.
  - ⚠️ **`Type Traitement`** (`LIV` / `LIC`) est exposé et cochable. *Sur le fichier réel,
    `LIC` = 100 % Country Classic (16 738 pcs, 12 clients) et `LIV` = tout le reste
    (46 941 pcs) — c'est un partage par MARQUE, pas par nature de livraison.* Tout est
    coché par défaut : on ne décide pas à la place de l'exploitant.
  - ⚠️ **`Prix du Document` n'est PAS un total de document.** *Sur le document 143718 :
    99,67 € au maximum pour 1 439 pièces, là où `Prix Unitaire × Qté` donne 51 844 €.*
    La règle historique (le maximum de la colonne) est **conservée** pour ne pas diverger
    des 5 030 documents déjà en base — et parce que `documentTotal` **n'est lu nulle part
    dans l'application**. Le corriger demande de trancher quelle colonne fait foi.
- **Source** : `WarehouseDocument` (`source='warehouse_ftp'`) + `WarehouseDocumentLine` ;
  rattachement client/saison par `orderNumber = tioOrderNumber`. PDF via `/api/shipments/pdf`.
- **Pièges** : un doc sans commande TIO correspondante est exclu quand une saison est active ;
  jointure fragile sur `tioOrderNumber` (chaîne).

## Commandes client / Réassort (`/reassort`)
- **Rôle** : suivre les commandes B2B confrontées aux **livraisons réelles** (BL/FAC entrepôt)
  et **solder** les pièces qui ne seront jamais livrées.
- **Source** : `ClientOrder`/`ClientOrderLine` (**source active** par saison) ; livré/facturé =
  `WarehouseDocument`/`Line` (BL/FAC) par `tioOrderNumber`. Soldage :
  `POST /api/reassort/cancel` écrit `cancelledBySize`/`cancelledTotal` + trace qui/quand.
- **Pièges** : réconciliation dépendante des clés `reference|colorCode|size` ; « livré » ici =
  BL entrepôt (≠ `Delivery` internes du Récap).

## Récap clients (`/recap`)
- **Rôle** : vue par client d'une saison (commandé / livré / reste / taux) + détail par commande.
- **Source** : `ClientSeason`, `ClientOrder` (source active), `Delivery`/`DeliveryLine` (via
  `allocationSession.seasonId`). Détail via `/api/orders/[orderId]`.
- **Piège clé** : ici « livré » = **Delivery internes** (statut EXPEDIEE/VALIDEE_DEPOT), tandis
  que Réassort utilise les **BL entrepôt** — les deux notions peuvent diverger.

### Onglet « Montants livraison » (`/statistics`)
- **Rôle** : lire en euros **commandé / livré / manquant**, par **boutique** et par
  **catalogue**, avec le **réparti** en regard.
- **Trois sources distinctes**, volontairement séparées (logique pure et testée dans
  [`src/lib/repartition-montants.ts`](../src/lib/repartition-montants.ts)) :
  `ClientOrderLine.amount` pour le commandé, `AllocationLine.allocatedBySize` des sessions
  **`VALIDATED`** pour le réparti, et les **bons de livraison entrepôt**
  (`WarehouseDocumentLine`, `docType='BL'`) pour le livré.
- 🔴 **Réparti ≠ livré, et l'écart est le sujet.** *AH26 au 24/09/2026 : 23 022 pièces
  réparties pour 63 676 livrées. Le catalogue `MCS Homme W26` n'a JAMAIS été réparti et
  affiche pourtant **82,1 % livré** (1 340 907 €).* Les deux colonnes cohabitent pour que
  la divergence se voie.
- **Jointure du livré** : boutique par `WarehouseDocument.clientCode` = `Client.code`,
  produit par `reference` + `colorCode`. *Sur AH26 : 179 codes boutique sur 179 et 730
  couples référence-coloris sur 731 sont reconnus.* Saison via `warehouseSeasonCode`
  (AH 2026 → `W26`).
- 🔴 **Le rattachement se fait à (boutique, produit), pas à la commande** : les BL importés
  en masse ne portent aucun `tioOrderNumber`. Quand une boutique a commandé le même produit
  sur deux commandes, la quantité livrée n'est portée que par la **première** — sinon elle
  compterait deux fois.
- ⚠️ **Pièces livrées sans ligne de commande** : sans commande, ni prix ni catalogue, donc
  **hors des euros**. Comptées et affichées. *AH26 : 12 964 pièces sur 63 676, soit 20 %
  — la boutique a reçu un produit qu'elle n'avait pas commandé sur le périmètre lu.*
- 🔴 **Un catalogue à 0 % livré ne prouve pas qu'il n'a rien reçu.** *`Territoire d'homme
  W26` sort à 0 € livré pour 214 954 € répartis : le fichier de livraisons importé ne
  contient AUCUNE référence `TH`.* Absence de donnée, pas absence de livraison.
- 🔴 **Pourquoi pas `Delivery` ?** La table est **vide** et **aucun chemin de code de
  GestLog n'en crée jamais** — elle n'est que lue (Récap clients, Préparation, Vue dépôt,
  `api/statistics/*`). *Le « livré » de ces écrans vaut donc 0 depuis toujours.* Ce que la
  répartition produit réellement, ce sont des `AllocationLine`.
- 🔴 **Aucun montant n'est stocké sur une quantité répartie** : `AllocationLine` et
  `DeliveryLine` ne portent que des quantités. Le montant réparti est **déduit au prorata
  de la pièce** (`montant de la ligne ÷ quantité commandée × quantité répartie`) — exact
  tant que le prix est uniforme sur les tailles d'un coloris, ce qu'il est chez MCS.
- ⚠️ **Le soldé est retiré du manquant** : une pièce soldée ne manque pas, elle n'existe
  plus. Même règle que le Récap clients.
- ⚠️ **Source active uniquement** (`resolveOrderSource`). *AH26 porte 282 commandes TEXAS
  et 334 TIO ; les répartitions ne référencent que les TEXAS (90 sur 282).* Lire les deux
  doublerait tout.
- ⚠️ **Sessions `CANCELLED` exclues.** *Une existe en base, 460 lignes : la compter
  ferait apparaître comme répartie une distribution annulée.*
- ⚠️ **Le manquant se mesure sur le LIVRÉ** (`commandé − soldé − livré`), pas sur le
  réparti : une pièce attribuée mais jamais expédiée manque toujours à la boutique.
- 🔴 **Sur-répartition ET sur-livraison signalées, jamais écrêtées.** *362 lignes AH26 (21 % des couples
  servis) portent un `allocatedBySize` SUPÉRIEUR à `originalBySize`, dans une seule
  session — 437 pièces en trop sur 23 022, soit 1,9 %.* Présent **dès la première session
  du 17/07/2026**, donc antérieur au correctif de répartition du 04/09 : ce n'est pas une
  régression. L'écart n'est pas corrigé — le manquant devient négatif là où c'est le cas,
  pour que l'anomalie se voie.
- **État au 24/09/2026 (AH26)** : **2 403 558 € commandés**, **1 776 950 € livrés
  (73,9 %)**, **626 609 € manquants**, pour seulement **589 235 € répartis (24,5 %)**.
  Par catalogue : `MCS Homme W26` 82,1 % livré / 0 % réparti, `MCS Country classic W26`
  87,9 % / 84,7 %, `Territoire d'homme W26` **0 % livré** / 81,3 % réparti (voir
  ci-dessus : aucun `TH` dans le fichier importé).
- ⚠️ **Les montants ne sont pas fiables sur toutes les saisons** : *PE25 n'a un montant que
  sur 438 lignes sur 7 831*. L'onglet compte les lignes sans montant et l'affiche.
- **Onglet plutôt qu'écran neuf** : le droit `/statistics` s'applique tel quel, sans avoir
  à accorder un nouvel écran à chaque utilisateur.

### Onglet « TIO / Texas » (`/statistics`)
- **Rôle** : comparer les commandes clients **importées** dans les deux sources — TIO
  (prise de commande, archive) et TEXAS (ERP, vérité) — en commandes, lignes, pièces et
  euros, par **catalogue** et par **boutique**. Logique pure et testée dans
  [`src/lib/source-comparison.ts`](../src/lib/source-comparison.ts).
- 🔴 **C'est le SEUL écran qui lit les deux sources.** Partout ailleurs
  `resolveOrderSource` n'en retient qu'une (TEXAS dès qu'elle existe) : *ce que porte
  l'autre n'apparaît nulle part, sans moyen de savoir ce qu'on ne voit plus.* L'écran
  rappelle donc laquelle est lue.
- ⚠️ **Les numéros de commande ne se recoupent PAS** d'une source à l'autre — *0 commun sur
  AH26, chaque source a sa numérotation.* Le rapprochement se fait sur `tioOrderNumber`
  (274 communs sur 320 TIO et 281 TEXAS) ; les volumes se comparent par boutique et par
  catalogue.
- 🔴 **Des boutiques ont DEUX fiches `Client`**, une par source, et leurs volumes sont donc
  comptés séparément — chacune paraissant absente de l'autre source. *Sur AH26 :
  « CLASSIC STOCK TALANGE » (TIO, 5 271 pcs) et « Classic stock Talange MCS » (TEXAS,
  2 517 pcs) ; « BRANDS CORNER » et « BJB SAS / BRANDS CORNER » ; et une vingtaine de
  « TERRITOIRE D'HOMME - … » au nom **rigoureusement identique**.* `nomsProches()` les
  signale, **sans jamais fusionner**.
  - ⚠️ **Le seuil de mots significatifs est à 3 lettres, pas 4.** À 4, « LE KORNER -
    Saint-**Leu** » et « Saint-**Paul** » étaient déclarés proches : le mot court était
    jeté, et c'est lui qui distingue. Il faut aussi **au moins deux mots** du côté inclus,
    sinon « MCS » rapprocherait « MCS Romans ».
  - ⚠️ Une jumelle n'est **appariée qu'une fois** : sans cela, plusieurs homonymes se
    désigneraient tous la même et le compte des doublons serait faux.
- 🔴 **« Sans catalogue » n'est pas un catalogue** : c'est `ClientOrder.catalogId` vide, et
  il recouvre **deux choses sans rapport** selon la source, ce qui rend l'écart de cette
  seule ligne ininterprétable.
  - **TIO** : le catalogue vient de la colonne « Nom du catalogue de vente » du fichier
    (`lib/import/client-order-mapper.ts`) ; vide → rien n'est rattaché. *Sur AH26 :
    14 commandes, 629 lignes, 10 066 pièces et **0 €**, sans référence `IS-`/`PO-`, toutes
    avec une fenêtre de livraison, presque toutes vers des points de déstockage
    (CLASSIC STOCK Talange/Franconville/Corbeil, PJ Company, PMC-Brooklyn…). Des mises à
    disposition de stock, saisies sans catalogue de vente.*
  - **TEXAS** : les fichiers Texas ne portent AUCUN catalogue ; il est **hérité de la
    commande TIO jumelle** via `tioOrderNumber` (`lib/import/mcs-mapper.ts`). Sans jumelle,
    pas de catalogue — et c'est **correct** : ce sont des **réassorts** (`IS-…`), qui n'ont
    pas de commande de collection en face. *Sur AH26 : 8 commandes, 638 pièces, 19 005 €.*
- **État au 24/09/2026** : **AH26 est la seule saison à porter les deux sources**.
  TIO 334 commandes / 88 750 pcs / 2 469 429 € contre TEXAS 282 / 69 925 / 2 403 558 € —
  **18 825 pièces et 65 871 € d'écart**, invisibles jusqu'ici. Trois catalogues n'existent
  que dans TIO (`MCS BHV week W26`, `Territoire d'homme W26 actua`, `Stock hiver w26`), et
  les commandes **sans catalogue** pèsent 10 066 pcs côté TIO contre 638 côté TEXAS.

## Comparaison commande / réception (`/comparison`)
- **Rôle** : contrôler les **écarts commande fournisseur vs réception réelle**, par fournisseur
  puis par référence/couleur (conforme / écart mineur / majeur).
- **Source** : `SupplierOrder` (lignes commandées + `receptions.lines`), joints par `productId`.
  **Indépendant de TIO/Texas et du CA.**
- **Fonctionnalités** : recherche fournisseur + **filtre réception** (Tout/Réceptionné/Non) ;
  fournisseurs triés **alphabétiquement** ; export Excel ; lien « Corriger une réception ».
- **Réceptions séparées en BLOCS** : chaque fournisseur est découpé en **un bloc par réception**
  (`R1`, `R2`… + date), chaque bloc étant son **propre tableau** (Référence, Couleur, Commandé,
  Reçu, Écart, %, Statut) avec **son total** (ligne « Total R… » + en-tête « Total réception : N
  pcs »). Un bloc **« Non réceptionné »** regroupe les références commandées reçues nulle part.
  L'en-tête de bloc affiche le **total physique** de la réception ; s'il dépasse le reçu sur
  références commandées, un « **dont N hors commande** » signale les pièces livrées sur des
  références absentes de la commande. Le moteur renvoie `receptions[]` (par fournisseur, triées
  par date) et `receivedByReception` (par ligne) ; l'écart/statut d'une ligne dans un bloc se
  calcule **commandé vs reçu de cette réception** (`deriveGap`). L'export Excel ajoute une colonne
  **« Réceptions »** (`R1 date: qté | R2 date: qté`).
- **Pièges** : l'export Excel exporte **tout** (ignore recherche/filtre affichés) ; statut ligne :
  conforme (écart nul), mineur (≤10 %), majeur (>10 %).

## Contrôle commandes (`/controle-commandes`)
- **Rôle** : repérer les « **sélections** » — les lignes où un client n'a commandé qu'**une
  seule taille** pour un produit/couleur, afin de les faire supprimer dans **TIO**.
- **Source** : `ClientOrderLine` + `ClientOrder` (**source active** via `resolveOrderSource`)
  + `Product`. Détection en SQL : exactement **1 taille avec qté > 0** dans
  `quantitiesBySize` (`jsonb_each_text`) **ET** grille produit à **≥ 2 tailles DISTINCTES**.
- ⚠️ **Le `DISTINCT` est indispensable** : certaines grilles arrivent dupliquées (`"TU,TU"`) →
  sans lui, tous les produits taille unique (ex. `ZZZ_LOGO`) sortaient en faux positifs
  (185 → 65 lignes sur AH26 après correction).
- **Fonctionnalités** : compteurs (lignes / commandes / boutiques / pièces), recherche
  (boutique, n° commande, référence), **export Excel** de la liste filtrée.
- **Nuance métier** : en saison **Réassort**, une seule taille est **normal** (réassort à
  l'unité) — le contrôle vise les commandes de collection.

## Contrôle TIO ↔ Texas (`/controle-tio-texas`)
- **Rôle** : vérifier que les commandes prises dans **TIO** ont été ressaisies **à l'identique**
  dans l'ERP **Texas** — commandes présentes, produits, quantités **par taille**, montants.
- **Deux fichiers déposés, aucune base** : l'écran ne lit **pas** `ClientOrder`. On dépose
  l'export TIO et l'export Texas, et ils sont comparés entre eux. 🔴 **La route n'écrit RIEN**
  (`POST /api/controle-tio-texas`) : ni `ImportLog`, ni commande, ni produit re-clé. Elle
  n'utilise donc **pas** `resolveProductWithEquivalence`, qui re-clé les produits au passage.
- 🔴 **La clé de rapprochement est le n° de commande TIO — et lui seul.** Les n° de commande
  Texas et TIO sont **totalement disjoints** ; côté Texas le n° TIO est porté par la colonne
  **« Référence commande client »** (`PO-…` catalogue, `IS-…` réassort). Une ligne Texas sans
  cette référence est **signalée comme non rapprochable**, jamais comptée conforme.
- **Formats acceptés** (détection automatique, `src/lib/controle-tio-texas/formats.ts`) :
  - `texas` — export commande client Texas : `Q.N` **absolus**, décodés par la légende de gamme
    + `Taille début`/`Taille fin` ; porte `Montant commandé net total` et `Soldé` ;
  - `texas-statgen` — **StatGen commande client de Texas**, variante SANS « Langue+Gamme » ni
    « Taille début / Taille fin ». Reconnue à sa colonne **« Référence commande client »** (le
    n° TIO) ; ⚠️ elle porte aussi « Fiche client », donc elle doit être testée **avant** le
    StatGen TIO. Donne `Total Q`, `Q.1..Q.16`, `Total CA` (montant NET de la ligne, prix
    unitaire réel — pas un total de commande réparti au prorata) et une **légende de gammes**
    en tête de fichier.
    - 🔴 **Les `Q.N` y sont ABSOLUS dans la gamme, pas dans la grille du produit** — l'inverse
      de l'export TIO. *Mesuré le 12/11/2026 en croisant le StatGen Texas et l'export TIO des
      mêmes 145 commandes : 1 219 lignes sur 5 888 ont le même total mais un vecteur décalé
      d'exactement un cran, toutes des pantalons — la gamme `PAN` commence à 28 quand la
      grille de ces produits commence à 29.* Le décodage croise donc la **légende** (origine
      des positions) et la **grille du produit** (bornes), et n'est retenu que si chaque
      taille décodée appartient à la grille **et** que le total retombe. ⚠️ Le seul contrôle
      de total ne suffirait pas : un décalage de position le conserve.
  - `color-orders` — **export CSV TIO « commandes à la couleur »** : une ligne par commande ×
    produit × coloris, quantités en colonnes **`T0..T12` positionnelles**. Reconnu sur son
    texte (point-virgule, BOM, et repli **Windows-1252** si l'UTF-8 donne des caractères de
    remplacement), jamais passé à SheetJS. *Export du 12/11/2026 : 5 934 enregistrements,
    37 lignes annulées écartées, 145 commandes, 42 370 pièces, 1 263 117,05 €, et les
    5 897 lignes restantes toutes décodables taille par taille.*
    - 🔴 **`T0..Tn` suit la grille TRIÉE du produit (`Product.sizeScale`), pas l'ordre des
      positions TIO.** *Mesuré sur 40 lignes confrontées aux mêmes lignes déjà synchronisées :
      la grille triée retombe juste **40/40**, `SizeTypeMapping.position` seulement **3/40**.
      Pour `HAU`, les positions TIO donnent M, L, XL, S, 2XL quand le fichier suit
      S, M, L, XL, 2XL.* Repli si le produit est inconnu : la grille du **type de taille**,
      triée elle aussi (`sortSizeScale`).
    - 🔴 **Le découpage doit respecter les retours à la ligne DANS un champ.** *75 des 5 934
      enregistrements portent un « Modalités de paiement » sur deux lignes, et cette colonne
      **précède** les `T0..T12` : découpé ligne par ligne, le fichier rendait 75 répartitions
      muettes sans rien signaler.* (`parseColorOrdersCsv` de l'écran Recoupement n'est pas
      concerné : il n'exploite que des colonnes situées **avant** ce champ.)
    - 🔴 **`Montant total` fait foi, remise déjà appliquée.** *1 139 lignes portent une
      « Remise couleur » non nulle alors que le montant vaut exactement prix × quantité : la
      remise est DANS le prix, la réappliquer la compterait deux fois. Et le prix affiché est
      arrondi au centime — 33,61 × 14 donnerait 470,54 € là où le fichier dit 470,47 €
      (prix réel 33,605).* Ne jamais recalculer le montant.
    - **Commandes annulées exclues** (statut `cancel` / `annul…`) : les garder ferait sortir
      des « commandes absentes de Texas » qui n'avaient pas à y être saisies. Un statut
      inhabituel, lui, est **conservé** et signalé.
    - **Pièces = « Quantité à la couleur »**, pas la somme des `T0..Tn` ; si les deux ne
      concordent pas, les tailles sont abandonnées.
    - 🔴 **Les répartitions déjà synchronisées depuis TIO font autorité sur le décodage
      positionnel.** *Mesuré sur 5 893 lignes confrontées à ce que la synchro TIO avait écrit :
      le décodage par la grille du produit retombe juste **5 859 fois (99,4 %)** mais échoue sur
      trois gammes à tailles groupées — **CER 2/33, CAL 2/4, SOC 2/3** (ceintures, chaussettes).
      Exemple : `AMBELT_P004`, grille « L,3XL », le fichier donne `T0=4` ce qui vaudrait « L »
      là où TIO a bien envoyé « 3XL ».* Sans ce recoupement, le contrôle inventerait 34 écarts
      de répartition. La base n'est retenue que si elle totalise le même nombre de pièces que
      le fichier ; sinon on garde le décodage positionnel.
  - `long` — **une ligne par taille** : c'est la forme de l'export GestLog « Commandes clients —
    détail par code-barres », et de tout fichier ayant n° de commande / référence / taille /
    quantité. Le montant de ligne vient d'une colonne `Montant`, sinon de `Prix wholesale` × qté ;
  - `statgen` — export commande client TIO : les `Q.1..Q.n` y sont **RELATIFS à la grille du
    produit** → les tailles sont reconstituées depuis `Product.sizeScale` (lecture seule,
    + `ColorEquivalence`). Produit inconnu du référentiel = tailles non décodées.
- ⚠️ **Tailles abandonnées plutôt que fausses** : si les tailles décodées ne totalisent pas le
  même nombre de pièces que le fichier, elles sont **jetées** et la ligne n'est comparée que sur
  son **total**. Comparer une répartition incomplète inventerait des écarts de taille.
- **Trois niveaux de contrôle** (`src/lib/controle-tio-texas/engine.ts`, pur et testé) :
  1. **commande** — absente de Texas / en trop dans Texas / écart de pièces / écart de montant /
     code client divergent ;
  2. **produit** (réf + coloris) — absent d'un côté, écart de quantité ;
  3. **taille** — 🔴 le cas traître : **même total, répartition différente** (`S 1→3, L 3→1`).
     Il ne se voit sur **aucun** total, et c'est l'erreur de ressaisie la plus fréquente.
- **Tolérances de rapprochement** : n° de commande et code client comparés **sans séparateurs**
  (`IS-26 0014` = `IS260014`) ; code couleur numérique **sans zéros de tête** (`006` = `6`) ;
  un produit réparti sur plusieurs lignes du même fichier est **additionné**.
  - 🔴 **Les équivalences de couleur (`ColorEquivalence`) s'appliquent à la CLÉ**, via
    `LigneNormalisee.codeCouleurCanonique` — le code d'origine reste affiché. *Mesuré le
    12/11/2026 sur 145 commandes : sans cette tolérance, 9 produits sortaient « absents de
    Texas » et 9 autres « en trop » alors que c'étaient les mêmes lignes — `ZZZ_LOGO` et
    `QMCHEC_C999` en coloris « 000 » côté TIO, « SSS » côté Texas.*
- **Montants** : `Montant commandé net total` est **répété sur chaque ligne** côté Texas → il est
  pris **une fois** par commande, jamais sommé. Les montants donnés à la ligne, eux, sont sommés.
  Si un seul des deux fichiers porte un montant, l'écran le dit (« montants non comparés »)
  plutôt que d'afficher un faux écart. Tolérance réglable, **0,01 € par défaut**.
- **Garde-fous** : 25 Mo par fichier (le VPS héberge aussi l'API caisse), détail renvoyé limité
  aux **écarts** par défaut et tronqué à **20 000** produits, 500 lignes affichées à l'écran —
  le **rapport Excel** (Synthèse / Commandes / Produits / Tailles) contient tout.

## Vérification imports Texas (`/verification-imports`)
- **Rôle** : voir ce que GestLog contient après l'import des **commandes clients Texas**
  (`ClientOrder.source = TEXAS`) ou des **commandes fournisseurs** (`SupplierOrder`), et comparer
  un fichier Texas à ce contenu. **Lecture seule** : ni `ImportLog`, ni commande, ni bascule de
  code couleur (l'équivalence est simulée).
- **API** : `GET /api/verification-imports?seasonId&kind=client|supplier` (imports de la saison +
  commandes résumées : lignes, pièces, pièces soldées, montant, fichier du dernier import) ;
  `&orderId=` → lignes d'une commande (quantités par taille, grille du produit).
  `POST` (fichier, seasonId, kind) → comparaison.
- **Filtre par import** : `ImportLog` de type `CLIENT_ORDER_TEXAS` ou `SUPPLIER_ORDER`. Une
  commande n'apparaît que sous son **dernier** import (`importLogId` est réécrit à chaque import).
  Les messages de l'import (`ImportLog.errors`, dont « Produit introuvable ») sont affichés.
- **Comparaison** (`src/lib/verification-imports/compare.ts`, pur et testé) : mêmes parseurs que
  l'import (`parseTexasClientOrders`, `parseMcsStatgen`), rattachement produit par code exact
  (± zéros initiaux) puis équivalence couleur. Résultats par commande × produit : Conforme,
  Quantités différentes (détail par taille), Ligne absente, Commande absente (avec la saison où
  elle se trouve, le cas échéant), Produit introuvable, En trop dans GestLog. Les commandes
  GestLog absentes du fichier ne sont **pas** signalées (fichier partiel possible).

## Dashboard (`/dashboard`)
- **Rôle** : vue d'ensemble d'une saison (7 KPI + graphes).
- **Source** : `/api/statistics/season` + `/api/statistics/charts`. `ClientOrder` **source
  active** ; livré = BL, facturé = FAC (`WarehouseDocument`), réception = statuts
  `SupplierOrder`, répartitions en attente = `AllocationSession` SIMULATION, clients actifs =
  `ClientSeason.isActive`.
- **Pièges** : taux de livraison = livré / (commandé − **soldé**) ; taux de facturation =
  facturé / **livré** (pas / commandé).

## Statistiques (`/statistics`)
- **Rôle** : analyses graphiques détaillées d'une saison, filtrables par référence produit.
- **Source** : `/api/statistics/charts`. Attention : **CA ici = montant HT des FAC**
  (`WarehouseDocumentLine.amount`), différent des écrans de comparaison.
- **Pièges** : deux notions de « livré » (BL réels vs `Delivery` allocation) ; top 15 clients
  pour le détail mais montant facturé global.

- **Répartition des tailles commandées** (`src/lib/size-mix.ts`, testé) : part de chaque
  taille, **dans sa catégorie**, sur les quantités **commandées** de la saison.
  - 🔴 **Le découpage par catégorie n'est pas cosmétique.** AH26 compte **35 tailles
    distinctes** : un classement global affiche « L : 20 % » alors que L n'existe ni pour
    un jean (30-40) ni pour un accessoire (TU). Le cumul « Toutes catégories » reste
    proposé comme repère de volume, avec un avertissement — et la sélection par **défaut
    est la plus grosse catégorie réelle**, pas le cumul.
  - Tailles ordonnées par la **grille** (`sortSizeScale`), pas par volume : on lit une
    courbe de tailles, pas un classement. *Maille AH26 : S 4,9 % · M 22,1 % · L 30,2 % ·
    XL 24,8 % · 2XL 12,9 % · 3XL 4,2 % · 4XL 0,8 %.*
  - Parts arrondies à **une décimale** ; la somme affiche donc 99,9 % ou 100,1 % — c'est
    l'arrondi, pas une perte de pièces.
  - Calculé **depuis les commandes déjà chargées** par la route (elles incluent déjà lignes
    et produits) : aucune requête supplémentaire. Suit le filtre référence de l'écran.

### ⚠️ Pièges de comptage corrigés (audit)
- **Pièces commandées et soldées : filtre `source` manquant** (`/api/statistics/season`).
  `totalPieces` et `cancelledPieces` interrogeaient `ClientOrderLine` sans filtrer la
  source, alors qu'une saison peut porter les mêmes commandes en TIO **et** en TEXAS.
  *Cas réel AH26 : **158 636 pièces affichées pour 69 925 réelles** (x2,27).* Les autres
  saisons n'ayant qu'une source, elles étaient justes — d'où un bug invisible jusqu'ici.
  ⚠️ Toute lecture de `ClientOrder`/`ClientOrderLine` doit passer par `resolveOrderSource`.
- **Livraisons expédiées non filtrées par saison** : la tuile comptait les livraisons de
  **toutes** les saisons. Corrigé via `allocationSession: { seasonId }`. (Impact nul
  aujourd'hui — 0 livraison expédiée en base — mais le compteur était faux par construction.)
- **Comparaison saisons : les commandes sans date disparaissent.** Poser une date de fin
  applique `orderDate IS NOT NULL`. *Les 282 commandes TEXAS d'AH26 ont toutes
  `orderDate` NULL* → l'élément 2 tombait à 0 sans explication. La route renvoie
  `season2.undatedOrders` et l'écran affiche un avertissement.
- **Récap clients : pièces soldées non déduites du reste à livrer.** `totalRemaining`
  valait `commandé − livré` : une pièce soldée, qui ne sera jamais livrée, restait
  éternellement « à livrer ». Corrigé en `commandé − soldé − livré`, avec `totalCancelled`
  exposé. *Impact nul aujourd'hui (aucune pièce soldée en base) — correctif préventif.*
- 🔴 **Taux de réception : 0 % structurel sur TOUTES les saisons.** Il était calculé sur le
  **statut** des commandes fournisseur — part des `COMPLET` ou `SOLDE`. Or **rien dans
  l'application ne pose jamais ces deux statuts** : l'import de réception force `PARTIEL`
  (`lib/import/mcs-mapper.ts`) et le défaut du modèle est `EN_ATTENTE`. La base ne contient
  donc que ces deux valeurs, et le numérateur était toujours nul quoi qu'on reçoive.
  *Cas réel AH26 : 24 commandes `EN_ATTENTE` + 20 `PARTIEL`, **42 167 pièces reçues sur
  84 851 commandées** → 0 % affiché au lieu de **50 %**.*
  - Le taux compte désormais des **PIÈCES** (`ReceptionLine` / `SupplierOrderLine`), comme
    l'écran Comparaison — les deux concordent. Non plafonné : au-delà de 100 % on a reçu
    plus que commandé, c'est une information.
  - Les tuiles **Réception / Livraison / Facturation** affichent maintenant le **détail en
    pièces** sous le pourcentage. C'est justement l'absence de détail qui a laissé passer
    un 0 % permanent.
  - ⚠️ `SupplierOrder.status` reste donc limité à `EN_ATTENTE`/`PARTIEL` en pratique :
    **ne pas s'en servir pour juger qu'une commande est soldée ou complète.**
- 🔴 **Écran Commandes client : les compteurs sommaient une liste plafonnée à 1 000.**
  `/api/reassort` calcule son `summary` (commandé, soldé, livré, facturé, et les
  répartitions par statut) en **réduisant le tableau `documents`**, lui-même borné par un
  `LIMIT 1000`. Sur la saison **Réassort (2 124 commandes)**, **1 124 commandes**
  n'entraient dans aucun compteur, sans le moindre signalement. Plafond porté à 20 000
  (la base compte 4 383 commandes toutes saisons) + drapeau `truncated`.
- 🔴 **Écran Livraisons : tableau groupé plafonné à 1 000 sur 5 030 documents.** Les tuiles
  viennent d'un `summary` SQL calculé sur **tout** le périmètre — elles étaient justes —
  mais le tableau regroupe par client la **liste renvoyée**, plafonnée à 1 000. L'écran
  affichait donc un total exact au-dessus d'un tableau amputé de 4 030 documents. Plafond
  porté à 10 000, drapeau `truncated` et bandeau d'avertissement.
- 🔴 **Écran Statistiques : les tuiles ne comptaient que le TOP 15 clients.** `totalOrdered`
  / `totalDelivered` / `totalInvoiced` étaient sommés depuis `clientBreakdown`, or celui-ci
  est **tronqué au top 15** pour la lisibilité du graphe. Selon la saison, les tuiles
  n'affichaient qu'entre **32 % et 53 %** des pièces :

  | Saison | affiché | réel | manquant |
  |---|---|---|---|
  | PE27 | 16 703 | 51 791 | 35 088 |
  | AH26 | 26 426 | 69 925 | 43 499 |
  | AH25 | 37 994 | 79 706 | 41 712 |

  Pire, la **même tuile** affichait un *montant facturé* calculé, lui, sur **tous** les
  clients — un montant global au-dessus d'un compte de pièces partiel.
  `/api/statistics/charts` renvoie désormais **`totals`** (tous clients) à côté de
  `clientBreakdown` (top 15, pour le seul graphe, qui l'annonce dans son titre).
  ⚠️ **Ne jamais sommer `clientBreakdown` pour obtenir un total de saison.**

  ⚠️ **Règle générale, vérifiée trois fois dans cet audit : ne JAMAIS agréger une liste
  plafonnée.** Un total se calcule en SQL sur l'ensemble du périmètre (`summary`,
  `totals`), la liste ne sert qu'à l'affichage — et quand elle est tronquée, l'écran doit
  le dire.

  **Écrans audités et jugés corrects** : À vendre (les totaux portent sur la liste filtrée
  complète, seul le *rendu* est limité à 300 lignes et l'écran l'annonce), Clients BtoC
  (pagination serveur, compteur `data.total`, export qui boucle sur toutes les pages),
  Récap clients (`stats` calculé sur tous les clients), Comparaison, Comparaison clients et
  Comparaison saisons (sommes sur des listes complètes, filtrées côté écran à dessein),
  Répartition, Échantillons, Vue dépôt, Contrôle commandes, Conditionnelle, Fichier
  d'intégration CC et Lancement de commande (calculs sur le fichier local), Tableau de bord
  (aucun calcul propre).
- 🔴 **Conformité fournisseur : moyenne non pondérée des pourcentages.** L'écran faisait la
  moyenne des `conformité` par fournisseur — un fournisseur de 5 pièces pesait autant qu'un
  fournisseur de 40 000. *AH26 : **35 %** en moyenne simple contre **51 %** en pondéré.*
  La route renvoie `supplierTotals` et l'écran calcule **reçu / commandé**, ce qui le rend
  cohérent avec le taux de réception du tableau de bord.
- **Tableau de bord** : il n'effectue **aucun calcul propre**, il affiche les valeurs de
  `/api/statistics/season` et `/charts`. Le surcompte AH26 le touchait donc aussi
  (`deliveryRate` = livré / pièces effectives, dénominateur doublé → taux divisé par deux).
- **Audités et corrects** : `/api/statistics/charts` (source filtrée partout),
  `/api/statistics/client-comparison` et `/api/statistics/season-comparison` (source
  résolue par sous-select corrélé), `/api/recap`, `/api/reassort`.

## Comparaison saisons / catalogues (`/season-comparison`)
- **Rôle** : comparer deux **saisons** OU deux **catalogues** par catégorie produit (CA,
  quantité, poids, évolution). Item 2 filtrable jusqu'à une date de commande.
- **Source** : `/api/statistics/season-comparison`. **CA = `ClientOrderLine.amount`** (≠
  Statistiques). Filtre source **en SQL corrélé** (Texas si la saison de la commande en a).
  Filtre boutique inclusion/exclusion **côté API**. **Export Excel**. PLV exclu.

## Comparaison clients (`/client-comparison`)
- **Rôle** : comparer deux saisons/catalogues **client par client** (CA + quantité + détail
  catégorie).
- **Source** : `/api/statistics/client-comparison`. **CA = `ClientOrderLine.amount`**. Filtre
  boutique **côté front** (l'API renvoie tout, recalcul JS). PLV exclu.

## Historique des ventes (`/historique-ventes`, menu Analyse)
- **Rôle** : ventes sur plusieurs années **par modèle, couleur et taille**, pour une ou
  plusieurs catégories au choix (Pull, Gilet, Chemise, Jean…), en **Site (BtoC)** ou en
  **Commandes clients (B2B)** — même méthode des deux côtés. Demandé pour la réunion pulls
  (24/11/2026) et l'analyse des tendances.
- **Regroupement** : par **code modèle** (tous les `PULL_W001` de toutes les saisons
  ensemble), ou au choix par référence hors saison ou par nom. Pour chaque modèle, une **grille
  des tailles par couleur et par période**, en pièces et/ou en **% des tailles**, avec la
  taille n°1 ; en tête, la répartition des tailles de toute la sélection par période.
  Filtres catégories / nom ou référence ; **export Excel** (grilles pièces + %, synthèses par
  modèle, couleur, taille).
- **Part des ventes** (`modelShares`, testé) : tableau du **poids de chaque modèle** dans la
  sélection — % des pièces, % du CA, % de sa catégorie (quand plusieurs catégories sont
  choisies) et % **par période**, calculé contre les pièces de la sélection **de cette période**
  (le demi-zip pèse 45 % des pulls du site en 2024, 33 % en 2026). Rappelé sur chaque modèle ;
  dans les grilles, colonne **% du modèle** par couleur. Repris dans l'export (onglets Par
  modèle, Par couleur, Grilles).
- **Période** : BtoC = **année** ; B2B = **saison** (PE26, AH26…), les commandes « Réassort »
  et « Hors-saison » étant rangées par **année de commande** (« Réassort 2025 »).
- **BtoC** : filtre de dates ; **couverture mois par mois** (bleu = historique importé, vert =
  synchro live, rouge = trou) et bouton **Importer des exports WooCommerce**. ⚠️ Mois sans
  donnée = ventes absentes, pas ventes nulles.
- **B2B** : filtre *Tout / Saisons de collection / Réassort et hors-saison* et dates
  **Commandé du / au** (les commandes Texas, sans date, prennent celle de leur commande TIO
  d'origine ; un avertissement chiffre les pièces écartées faute de date). Pièces par
  période en tête.
- **Source** : `/api/historique-ventes` (+ `/import`). Règles détaillées : BtoC dans
  [`07-btoc-brevo.md`](07-btoc-brevo.md#historique-des-ventes-saleshistoryline), B2B dans
  [`08-fonctionnalites.md`](08-fonctionnalites.md#historique-des-ventes-b2b-historique-ventes).
- **Accès** : écran à part (`/historique-ventes`) : un utilisateur restreint doit le recevoir
  dans `/users` — avoir « BtoC » ne suffit pas.

## Contrôle marketplaces (onglet Marketplaces de `/btoc`)

- **But** : vérifier que chaque commande **La Redoute** (lue dans Shopping Feed) est bien dans
  **WooCommerce**, et repérer les écarts (GESTLOG-15).
- **Filtres** : dates de commande (défaut : 30 derniers jours), n° de commande, boutons
  Anomalies (par défaut) / Absentes de Woo / Écarts / Absentes de Shopping Feed / Cohérentes /
  En attente / Annulées avant import / Toutes. **Export Excel** de la liste affichée.
- **Synthèse** : commandes marketplace, cohérentes, anomalies, montants des deux côtés, heures de
  la dernière lecture Shopping Feed et de la dernière synchro Woo.
- **Boutons** : **Actualiser maintenant** (relit tout de suite les commandes Woo des 3 derniers
  jours et Shopping Feed, ≈ 10 s) ; sur chaque anomalie, **Marquer comme traitée** avec une note
  (ex. commande recréée à la main dans Woo) → filtre « Traitées à la main », annulable.
- **Accès** : toute personne qui a l'écran « BtoC » (pas de permission séparée). L'ancienne
  adresse `/controle-marketplaces` redirige vers l'onglet.
- Règles : [`07-btoc-brevo.md`](07-btoc-brevo.md#contrôle-marketplaces-la-redoute--woocommerce).

## Suivi des collections (`/suivi-collections`, menu Analyse)

- **But** : savoir si l'on présente trop ou pas assez de produits (GESTLOG-13, chefs de produit).
- **Filtres** : saison, famille (catégorie / sous-catégorie), catalogues TIO retenus (boutons ;
  par défaut ceux de collection). **Export Excel** (saison, comparaison, ajouts/retraits).
- **Tableau** par famille : produits / coloris présentés, retirés, gardés, commandés clients,
  commandés usine, et **Présenté → usine** (%). Puis **comparaison des saisons** et **ajouts et
  retraits datés** (depuis le 1er relevé).
- Règles : [`08-fonctionnalites.md`](08-fonctionnalites.md#suivi-des-collections-suivi-collections-menu-analyse).

## Analyse de l'offre (`/analyse-offre`, menu Analyse)

- **But** : pour une **saison** et une **catégorie** (toutes les saisons, toutes les
  catégories), comparer ce qu'on a **montré** aux boutiques dans les catalogues TIO à ce
  qu'on a **fait fabriquer**, ventilé par **regroupement**. Première demande (02/12/2026) :
  les chemises AH26 par motif — rayures, micro-motif, uni, à carreaux, surchemise. La 1re
  version s'appelait « Analyse chemises » (`/analyse-chemises`, redirige ici).
- **Structure de l'écran** (revue le 03/12/2026 à la demande de Quentin, la 1re était
  illisible) : choix saison / catégorie / **compter en modèles ou en coloris** → **3 grands
  chiffres** (montrés, fabriqués + %, pièces commandées / fabriquées) → onglets
  **Résultats** (un tableau simple : Montrés · Fabriqués · % fabriqué · Pièces commandées ·
  Pièces fabriquées, + encadré « comment lire »), **Classement**, **Regroupements**.
  Modèle = référence ; coloris = référence × couleur. Pas de cases « 12 / 30 » : l'unité se
  choisit par la bascule.
- **Montrés mais pas fabriqués** (ajout du 04/12/2026, demande de Quentin) : coupés en
  **jamais commandés** (aucune boutique) et **commandés** (des boutiques en ont commandé,
  fabrication non lancée — sans doute pas assez de pièces), avec les **pièces commandées
  perdues** sur ces derniers. Montrés = fabriqués + jamais commandés + commandés non
  fabriqués. ⚠️ **En modèles**, un modèle n'est « non fabriqué » que si **aucun** de ses
  coloris ne l'a été, et « commandé » si **au moins un** l'a été : les trois parts
  s'additionnent aussi. Une 4e carte en haut, trois colonnes encadrées dans Résultats,
  une colonne **État** (Fabriqué / Commandé, pas fabriqué / Jamais commandé / Hors
  catalogue, `offerStatus`) et un filtre par état dans l'onglet **Détail et classement**.
- **Ranger par** : `view=subCategory` force les **sous-catégories TIO** même quand la
  catégorie a des regroupements (chemises → par sous-catégorie au lieu des motifs). Les
  classements manuels qui sont des clés de regroupement sont alors ignorés
  (`overridesForSubCategoryView`) ; « hors analyse » et sous-catégories manuelles restent.
- **Sources** (mêmes règles que le Suivi des collections) :
  - **Montré** = `TioCatalogItem` des catalogues TIO **de collection** de la saison
    (`NON_COLLECTION` écarte stock / offres / propositions), retirés compris.
  - **Commandé** = `ClientOrderLine` de la **source active** (Texas si importé, sinon TIO),
    hors commandes `ANNULEE`.
  - **Fabriqué** = montré ET présent dans une `SupplierOrderLine` de la saison (import
    StatGen). *Au 24/09/2026 elles couvraient 245 réfs AH26 sur 343 (96 % des pièces)* : une
    commande fournisseur non importée fait baisser le taux. Les coloris fabriqués sans
    avoir été montrés sont comptés à part (« fabriqués sans avoir été montrés »).
  - **Catégorie** = `Product.category` ; la famille **englobe** les catégories qui la
    contiennent (« Chemise » prend aussi « Surchemise »). La liste des catégories vient des
    produits de la saison, les plus fournies d'abord ; « Chemise » est choisie par défaut.
- 🔴 **Regroupements = « catégories éphémères »** : on **ne touche jamais**
  `Product.category` / `subCategory` (TIO les écraserait). Ordre de résolution, par coloris :
  1. **Classement manuel** (`EphemeralTag`, `analysis = "GROUPE:<catégorie normalisée>"`) :
     clé de regroupement, sous-catégorie, ou `EXCLU` (« Hors analyse », sorti des comptes).
     Un produit d'une autre catégorie rangé à la main entre dans l'analyse.
  2. **Regroupements personnalisés** de la catégorie (`EphemeralGroup` : nom, mots-clés,
     ordre) → le **premier** dont un mot-clé apparaît dans la couleur, le libellé, la
     sous-catégorie ou la catégorie ; sinon « À classer ».
  3. **Sans regroupement personnalisé** → la **sous-catégorie TIO**.
  - Les **chemises** ont des regroupements **par défaut dans le code** (`CHEMISE_GROUPS`,
    ordre Surchemise > Carreaux > Rayures > Micro-motif > Uni), utilisés tant que rien n'est
    enregistré. ⚠️ « Revenir au rangement par défaut » (liste vide) les ramène : on ne peut
    pas ranger les chemises par sous-catégorie.
  - **Mots-clés** : mots entiers, accents/majuscules ignorés, accords tolérés (`uni` trouve
    unie/unis/unies, pas « unicolore » ; `carreau` trouve carreaux). `hasKeyword`.
  - Un regroupement garde sa **clé** quand on le renomme (ses classements manuels suivent) ;
    supprimé, ses classements manuels sont ignorés (retour à l'automatique).
  - Les classements de la 1re version (`analysis = "CHEMISE_MOTIF"`, mêmes clés que les
    motifs par défaut) restent **lus** pour les chemises ; le nouveau nom l'emporte.
- **Code** : logique pure `src/lib/analyse-offre.ts` (testée), base
  `src/lib/analyse-offre-db.ts`, API `GET /api/analyse-offre?season=&category=`,
  `POST /api/analyse-offre` `{ category, keys, tag }` (`tag: null` = automatique),
  `PUT /api/analyse-offre/regroupements` `{ category, groups }`. Export Excel côté
  navigateur (Résultats en modèles ET coloris, Détail, Source).

## Tendances (`/tendances`, menu Analyse)

- **But** : voir ce qui se perd entre la **précommande** (TIO) et la **commande finale** (Texas),
  MCS et TDH **séparés**, pour construire une offre plus courte (GESTLOG-12).
- **Filtres** : saison (marquée « précommande + finale » si un export Texas existe), marque (MCS
  par défaut / TDH / les deux), détail par catégorie / sous-catégorie / produit / produit × coloris,
  recherche. **Export Excel** (comparaison, synthèse marques, évolution).
- **Synthèse** par marque : pièces et € précommandés, finaux, % de perte, commandes perdues en
  entier. **Détail** trié par pièces perdues avec verdict (tient bien / dans la moyenne / perd plus).
- **Évolution** : part de chaque catégorie dans les précommandes, saison après saison (même type).
- ⚠️ Saison sans export Texas = précommandes seules. Commandes TIO incomplètes écartées et signalées.
- Règles : [`08-fonctionnalites.md`](08-fonctionnalites.md#tendances--précommandes-vs-commandes-finales-tendances-menu-analyse).

## Précommande / Réassort (`/precommande-reassort`, menu Analyse)

- **But** : savoir ce qui se revend en **réassort** par rapport à la **précommande**, en %, d'après TIO.
- **Filtres** : saison, **catalogues de précommande** (un ou plusieurs), **catégorie** (affiche ses
  produits, toutes sous-catégories comprises) puis **sous-catégorie**, détail par catégorie /
  sous-catégorie / produit / produit × couleur / produit × couleur × taille, recherche. Deux cases :
  produits non précommandés, offres et promotions sur stock.
- **Dépliage** : un clic sur une catégorie ouvre ses sous-catégories, puis les produits, les couleurs
  et enfin les clients. **Tri** au clic sur un titre de colonne. Un clic sur un **nombre de clients** ouvre leur liste, à tous ces niveaux.
- **Export Excel** : un onglet par niveau, « Clients par couleur » et « Critères ».
- ⚠️ Saison en cours : la période n'est pas finie, les pourcentages vont encore monter.
- **Onglet « Comparer les saisons »** : hivers ou étés côte à côte (montants, pièces, % de réassort, prix
  moyen, clients), à date égale, avec 4 graphiques, un tableau dépliable, le détail par client et un export.
  **Prix moyen** par catégorie, sous-catégorie ou produit. **Document pour la direction** (suit les filtres) : document à relire,
  corriger et enregistrer en PDF.
- Règles : [`08-fonctionnalites.md`](08-fonctionnalites.md#précommande--réassort-precommande-reassort-menu-analyse).

## Ruptures de stock (`/ruptures`, menu Analyse)

- **But** : voir quelles **couleurs × tailles** du site ont manqué, combien de jours, et les
  **ventes manquées estimées** (pièces et €), pour ajuster les quantités des saisons suivantes.
- **Filtres** : dates (défaut : 1er janvier → dernière photo), recherche nom / référence,
  **En rupture aujourd'hui**, **20 meilleures ventes**, catégorie. **Export Excel** de la liste.
- **Synthèse** : nombre de variations en rupture, dont en cours, pièces et € manqués, date de
  début du suivi. Tri par € manqués décroissants.
- ⚠️ Estimation : un client a pu prendre une autre taille ou couleur. Historique seulement
  depuis la mise en place du suivi (pas de reconstitution du passé).
- **Source** : `/api/ruptures`. Règles : [`07-btoc-brevo.md`](07-btoc-brevo.md#ruptures-de-stock-btocstockout).

## Infos produits (`/product-info`)
- **Rôle** : gérer le **référentiel trans-saison** : Types de taille, Correspondances
  Fournisseur→Réf, base **EAN**, **Équivalences couleur**.
- **Équivalences couleur** : fait correspondre un code couleur des **fichiers** (ex. `SSS` de
  Texas, **celui qui sera affiché**) au code du **référentiel TIO** (ex. `000`, porteur des EAN
  et de la grille). À l'import, le produit est retrouvé sous `000` puis **re-clé** en `SSS`
  (produit + EAN) → affichage partout en `SSS`, données conservées. Bascule **paresseuse**,
  référence par référence. La synchro TIO remappe `000→SSS` pour les réfs déjà basculées.
  Détail : [`08-fonctionnalites.md`](08-fonctionnalites.md).
- **Source** : `SizeType`/`SizeTypeMapping`, `Supplier`/`SupplierProductRef`, `ProductSizeEan`
  (jointe à `Product` pour l'ordre des tailles et à `StockEntry` pour le stock affiché).
  Alimentée par imports Excel/CSV.
- **Impacts** : sert d'appariement produit dans **tous** les imports et exports (EAN, tailles).
- **Piège** : ces imports ne sont **pas tracés** en `ImportLog` (pas de saison envoyée).

### Correspondances Fournisseur → Réf (`SupplierProductRef`)
- **Quoi** : quel fournisseur fabrique quelle référence. Logique pure et testée dans
  [`src/lib/supplier-refs.ts`](../src/lib/supplier-refs.ts) (`planSupplierRefImport`).
- 🔴 **Information commercialement sensible.** Elle est stockée et consultable **dans ce seul
  onglet** — délibérément affichée par **aucun** autre écran. Le middleware filtre pages **et**
  API sur le droit `/product-info` (`API_SCREEN_MAP`, cf. `lib/screens.ts`) : au 23/09/2026,
  **2 comptes sur 7** y ont accès. Ne pas la rediffuser sans décision explicite.
- ⚠️ **Ne pas confondre avec le fournisseur affiché ailleurs** (répartition, réceptions,
  exports) : celui-là vient de `SupplierOrder`/`SupplierReception`, jamais d'ici.
- 🔴 **Le rapprochement des codes est insensible à la casse et aux accents.** L'import
  d'origine faisait un `upsert` sur le code brut : « Enteks » ne reconnaissait pas le
  `ENTEKS` déjà en base et **créait un second fournisseur**, pendant que ses 3 commandes
  restaient sur le premier — le lien produit aurait désigné un fournisseur fantôme. Les
  rapprochements effectués et les fournisseurs réellement créés sont **listés au
  compte-rendu**, parce qu'une correspondance fausse ne se verrait pas autrement.
- ⚠️ **Les références inconnues au catalogue sont signalées, jamais rejetées** : une
  référence peut précéder sa synchro TIO. Quand elle existe, c'est **l'orthographe du
  catalogue** qui est retenue — c'est elle qui servira de jointure plus tard.
- 🔴 **Écritures par lots.** L'implémentation d'origine faisait deux `upsert` par ligne :
  sur 3 000 références, 6 000 allers-retours vers Supabase, soit plusieurs minutes et un
  délai d'attente dépassé avant la fin. Désormais 2 lectures + 2 écritures groupées.
- **Réimport** : additif par défaut (`skipDuplicates`), donc un fichier corrigé laisserait
  les lignes fautives du passage précédent. Case **« Remplacer les correspondances
  existantes »** pour repartir du fichier seul ; les fournisseurs ne sont jamais supprimés.
- 🔴 **Un code peut être une TRONCATURE d'un fournisseur existant** — écart que la clé
  normalisée ne voit pas. *Cas réel, export Texas du 24/09/2026 : `RASENTEKSTIL` sur
  21 jeans et `RASEN` sur un 22ᵉ, le même fabricant tronqué à la saisie.* `ressembleA()`
  signale ces cas (préfixe commun, 4 caractères minimum), y compris entre deux codes du
  même fichier — mais **ne fusionne jamais** : une troncature et un vrai nouveau
  fournisseur se ressemblent, seul l'humain tranche.
- ⚠️ **La colonne fournisseur de l'export Texas « CodesBarres » n'a PAS d'en-tête** (79ᵉ
  colonne). La lecture du tableur la nomme `__EMPTY` — illisible dans la liste de
  rapprochement. `libelleColonne()` (cf. `components/import/column-mapper.tsx`) l'affiche
  « (colonne sans titre) — ex. « KESSLY » » ; la détection automatique, elle, ne peut rien
  pour une colonne anonyme : à choisir à la main.
- **État au 24/09/2026** : table **vide** (0 correspondance pour 3 280 références produit).
  Les 27 fournisseurs, eux, existent — créés par les imports de commandes fournisseurs.

## Répartition magasin (`/repartition`)
- **Rôle** : transformer un export commande client **Texas (« StatGen »)** ou TIO (mono-onglet,
  même disposition) en Excel **1 onglet par fournisseur** = récap de ce que chaque fournisseur
  doit produire par client, quantités replacées sous les bons libellés de taille.
- **Source** : fichier `.xlsx` uploadé + `Product.sizeScale`. L'export Texas n'a **pas de
  colonne Ville** → la ville vient de la fiche client (`Client.deliveryCity`, en majuscules).
  Logique pure `src/lib/repartition.ts` (testée). ⚠️ distinct de la **Répartition (allocation)**.
- **Mise en page** (`src/lib/repartition-xlsx.ts`, via `exceljs`) : reprend le modèle fait à la
  main (« Aretex repart mag ») — colonnes Client/Ville/Référence/Coloris élargies, cellule
  **Ville colorée, une couleur par magasin** (palette dans l'ordre des clients de l'onglet).
- **Pièges** : réfs hors catalogue → `missingRefs` ; pièces hors grille → `totalDropped` ;
  client absent de la base → Ville vide.

## ~~Emplacement stock~~ (retiré le 17/12/2026)
- L'ancien écran `/emplacement-stock` (feuilles d'emplacements photographiées, lues par Claude →
  `EmpStk.csv`) est **supprimé** : **Placement dépôt** le remplace et produit aussi `EmpStk.csv`.
- Restent : `src/lib/emplacement-stock.ts` (format `EmpStk.csv`, utilisé par Placement dépôt) et
  la table `StockLocationBatch` (1 ancien lot, gardé en lecture seule, plus aucun écran ne la lit).
- Droits : un compte qui avait « Emplacement stock » reçoit automatiquement « Placement dépôt »
  (`RETIRED_SCREENS` dans `src/lib/screens.ts`, appliqué à la lecture des droits et au contrôle d'accès).

## Placement dépôt (`/placement-depot`, menu Répartition & expédition)
- **Rôle** : ranger automatiquement les cartons d'une packing list fournisseur dans les étagères du
  dépôt de Sorbiers (« Tetris »), puis sortir la **feuille de manutention** et **`EmpStk.csv`**
  pour Texas. Spécification et règles : [`13-placement-sorbiers.md`](13-placement-sorbiers.md).
- **Source** : fichier `.xlsx` lu **dans le navigateur** (premier onglet lisible), plan du dépôt
  (`/api/placement-depot/plan`, table `WarehouseLocationRow`). Calcul 100 % côté navigateur
  (`computePlacement`, `src/lib/placement-sorbiers.ts`) ; le serveur ne fait qu'enregistrer.
- **Parcours** : packing list → emplacement de départ (ex. `H01`) → **Calculer** → vue
  **Étagères** (colonnes de 5 étagères, haut en premier, cases G/M/D colorées par
  référence-couleur ; glisser-déposer = échange, ou toucher un carton puis une case) ou vue
  **Liste** (casier modifiable) → **Feuille de manutention** (xlsx, onglets « Manutention » et
  « Plan ») / **EmpStk.csv** (une ligne par référence-couleur `H01/H02/H03`, ou une ligne par
  étagère via l'interrupteur — à trancher selon l'import Texas).
- **Enregistrement** : automatique (1 s après chaque changement) dans `PlacementBatch`
  (`/api/placement-depot/lots`) ; carte « Placements enregistrés » (50 derniers, **Ouvrir**).
  Départ proposé : la **première étagère entièrement libre** après le dernier placement.
- **Étagères occupées** : les cartons des placements enregistrés occupent leurs cases tant qu'ils
  ne sont pas **Sortis** (bouton dans « Placements enregistrés », annulable par **Remettre**) ;
  carte « Étagères occupées » pour marquer / libérer une plage (`H01-H20`, `H`) — stock d'avant
  l'outil. Cases sautées au calcul, grisées dans la vue Étagères (`/api/placement-depot/occupation`).
- **Contrôle** : carte recalculée à chaque correction — colis tous traités, pièces (Qty, TOTAL,
  récapitulatif taille par taille), cases, et regroupement de chaque référence-couleur avec la
  raison quand elle n'est pas d'un seul bloc dans une seule colonne (cadre orange/rouge sur les
  cartons concernés).
- **Plan du dépôt** : carte en bas d'écran, import Excel `Rangée | Début | Fin` (remplace tout le
  plan), modèle vide téléchargeable. Sans plan importé : le plan relevé par l'équipe le
  16/12/2026 (`DEFAULT_WAREHOUSE_PLAN`, A…QQ, 01 à 35 ou 30).
- **Accès** : écran `/placement-depot` ; compatible avec la session longue des comptes entrepôt
  (`LONG_SESSION_SCREENS`).
- **Tailles** : trame à deux grilles (lettres au-dessus des chiffres) → la **grille du catalogue
  GestLog** (`Product.sizeScale`) de chaque référence décide lettres ou chiffres, sans choix
  pour l'équipe. Référence absente du catalogue : règle automatique (quantités en 38, 40… →
  chiffres), signalée en orange. Taille hors grille = erreur du Contrôle. Un placement
  enregistré est remis dans la bonne grille à l'ouverture.
- **Dépôt 2** (17/12/2026) : au-delà de **2 cartons d'un même produit-couleur-taille** (cartons
  d'une seule taille), les suivants (plus grands n° de colis) ne vont pas en rayon mais au
  **dépôt 2** : carte « Dépôt 2 » (une ligne par taille), casier `DÉPÔT 2` dans la feuille de
  manutention + onglet « Dépôt 2 ». Pas dans l'EmpStk Texas.
- **Réassort — anciens cartons** (17/12/2026) : grille « Stock restant au dépôt » (référence-couleur
  × taille, par défaut **seulement ce qui est dispo à la vente dans GestLog** ; interrupteur « Toutes
  les tailles » pour le stock prévendu des RCP et bouton « Ajouter une référence » hors packing list,
  via `GET /api/placement-depot/produits`) et puce
  **« Carton en plus »** à glisser sur une case de la vue Étagères : sur une case vide il s'y pose,
  sur un carton il s'insère et les suivants avancent d'une case. Croix pour le retirer (les
  cartons poussés reculent). Un ancien carton peut avoir **plusieurs tailles** (« + Multi-tailles »),
  modifiables ensuite en le sélectionnant. Anciens cartons affichés « Stock n » (cadre pointillé), gardés en rayon avant
  les nouveaux, onglet « Anciens cartons » dans la feuille de manutention.
- **Réassort de produits déjà rangés par l'outil** : carte « Réassort » — pour chaque produit,
  « Faire de la place au milieu » (décaler les cartons suivants) ou « Déplacer le groupe », avec
  le nombre de cartons à bouger ; liste ordonnée des déplacements, cartons en gris « déplacé »,
  bouton **Valider les déplacements** (met à jour les autres placements). Onglet « Déplacements
  (avant) » dans la feuille de manutention.
- **Pièges** : **Recalculer** efface les corrections manuelles. Cartons boutique / mélangés et
  cartons d'un autre format que la majorité : listés à part, à ranger à la main.

## Création produits Texas (`/texas-creation`)

- **Rôle** : produire les deux fichiers d'import produits de Texas Win (produits + descriptions)
  à partir de l'export Excel de la Google Sheet collection, sans fichier de correspondance.
- **Source** : la sheet déposée (lue dans le navigateur) + les référentiels Texas stockés en
  base (onglet « Référentiels Texas » : listes, trames, produits déjà créés, corrections).
- **Fonctionnalités** : déduction automatique des codes (famille, sous-famille, compta, NCEE,
  gamme/tailles, coloris, composition, fournisseur, origine, poids), statut par case
  (blanc / orange / rouge), fenêtre de correction mémorisée, génération des deux `.xlsx`.
- **Impacts** : aucun sur les autres écrans ; n'écrit rien dans Texas (l'import reste manuel).
- **Pièges** : voir [`08`](08-fonctionnalites.md#création-produits-texas-texas-creation-menu-fichiers--exports--gestlog-22)
  (guillemets des descriptions, apprentissage limité à S27, compositions à créer dans Texas).

## Fichier d'intégration CC (`/integration-cc`)
- **Rôle** : transformer un export **EAN / BL** (format Texas, ~77 colonnes) en **fichier
  d'intégration client** (14 colonnes) — **un fichier par n° de document** (plusieurs → zip).
- **Source** : fichier `.xlsx` uploadé. Logique pure `src/lib/integration-cc.ts` (testée) ;
  colonnes repérées **par NOM** (l'ordre de l'export peut varier). Lignes à quantité ≤ 0 ignorées.
- ⚠️ **Un export Texas empile parfois PLUSIEURS BL** dans le même fichier (cas réel : *ean
  roubaix bl 140272* contenait le doc **143161** en lignes 2→73 et le **140272** en 74→207, avec
  **deux clients différents**). L'écran liste donc chaque document avec une **case à cocher**
  (toutes cochées par défaut) et un avertissement dès qu'il y en a plus d'un → on ne génère que
  les documents choisis. Ce n'est **pas** un reliquat de l'import précédent : l'état est
  entièrement réinitialisé à chaque dépôt de fichier.
- **Marque** : **toutes les marques sont reprises** (Country Classic **et** MCS) ; la colonne
  `fournisseur` porte le libellé de marque de **chaque ligne**.
  ⚠️ Un filtrage sur la seule marque MCS a été essayé puis **abandonné** : il amputait le
  fichier de l'essentiel (sur l'export *romans 143161/143162* : **413 pièces au lieu de 2653**,
  Country Classic pesant 2240 des 2653). `buildIntegrationDocuments(lines, brands)` sait encore
  filtrer (paramètre `brands`, vide = tout), mais l'écran ne filtre plus.
- **Équivalences** : `fournisseur`←*Libellé marque* · `Code Article`←*Code Produit Fini* ·
  `Désignation`←*Libellé 1 Produit Fini* · `taille`←*Taille* · `coloris`←*Libellé Coloris* ·
  `EAN`←*Code Barre* · **`prix de revient HT`←*Prix du Document*** (repli *Prix Unitaire* —
  ⚠️ **aucun prix recalculé**, mais **arrondi à 2 décimales** via `round2`, et la cellule Excel
  est formatée `0.00`) · `Prix de vente TTC`= vide · `secteur`=**PAP** (constante) ·
  `saison`←*Saison Document* · `code modele`= vide · `famille d'article`←*Libellé famille
  statistique* · `matiere`←*Composition* · `Quantité`←*Qté*.
- **Nom du fichier** : `Fichier intégration {VILLE} {N° Document} {JJ-MM-AA}.xlsx` — la **ville
  de livraison** vient de `Client.deliveryCity` (synchronisée depuis TIO `lng_shop.city`),
  résolue par le **Code Client** du fichier ; la date est la **date d'import du fichier
  d'origine**, figée au moment du dépôt (pas à la génération, pour qu'un même import donne
  toujours le même nom). Ville inconnue → nom sans ville + alerte à l'écran.

## Lancement de commande (`/lancement-commande`)
- **Rôle** : transformer l'export TIO **« commandes à la couleur »** (CSV) en **tableaux de
  lancement** pour le service achat : **un onglet par catégorie**, produits **triés par
  quantité décroissante**, couleurs détaillées dessous, avec les colonnes de travail.
- **Source** : fichier `.csv` déposé. Logique pure `src/lib/lancement-commande.ts` (parsing +
  structure) et `src/lib/lancement-commande-xlsx.ts` (classeur), toutes deux **testées**.
- ⚠️ **`T0..T11` sont des POSITIONS, pas des noms de tailles** : `T0` = **1ʳᵉ taille de la
  grille du PRODUIT** (`Product.sizeScale`, via `POST /api/lancement-commande`).
  **Ne PAS utiliser `SizeType`** : ses positions en base ne suivent pas l'ordre d'habillage
  (`HAU` y commence par **M**, pas par S), et une déclinaison peut avoir une grille **plus
  courte** que son type (`THSPT5P_201` = `29…44` alors que `PAN` = `28…44`) — le décalage
  ferait glisser toutes les tailles d'un cran. Une référence introuvable au référentiel est
  **signalée** et ses tailles restent nommées `T0, T1…` (aucune pièce perdue).
- 🔴 **…mais l'ORDRE de `Product.sizeScale` n'est pas fiable non plus** — audit du
  24/07/2026 : **893 produits sur 8 887 (10 %)** ont une grille abîmée, dont **846
  désordonnées** (`M,L,XL,S,2XL…` — le S en 4ᵉ position, l'ordre du `SizeType` ; ou
  `42,30,31,…,28,44,29`) et **47 avec doublons** (`TU,TU`, et jusqu'à
  `S,S,S,S,S,S,M,M,…` sur **42 entrées**). Sans garde-fou, cela produisait un onglet Jersey
  à **42 colonnes** (« S » répété 6 fois) et un « S » rangé après « XL » dans Chemise.
  → `sortSizeScale()` **dédoublonne et remet chaque grille dans l'ordre d'habillage
  canonique** (`sizeRank` : taille unique < lettres < numériques, `XXL`≡`2XL`), à la fois
  côté API (choix de la grille la plus complète **après** nettoyage) et côté construction
  des onglets. Testé sur les grilles réellement corrompues.
  ⚠️ **La cause est en amont (synchro TIO) et n'est pas corrigée** : d'autres écrans lisant
  `sizeScale` peuvent être affectés (notamment la **règle des trous de taille** en
  répartition, qui dépend de l'ordre de la grille).
- **Colonnes générées** (identiques au modèle du service achat) : `Étiquettes de lignes` ·
  *tailles* + `Somme de Quantity` · `site …` + total · `% réa …` · `rea …` + total ·
  `total …` + total.
- **Formules** (sur les lignes **couleur** uniquement — c'est là que le travail se fait) :
  `% réa` = taille ÷ total commandé · `rea` = `ARRONDI.SUP((total × 10 %) × % réa ; 0,5)` ·
  `total` = commandé + site + réa · les `Somme` sont des `SOMME()`.
- **Couleurs** : en-têtes **bleu** `4472C4` (commandé, % réa, réa), **jaune** `FFFF00` (site,
  à remplir à la main → cellules laissées **vides**), **orange** `FFC000` (total),
  **vert** `92D050` (total général) ; cellules `% réa` en **cyan** `00B0F0`.
- **Écrit avec `exceljs`** (et non `xlsx`) : c'est la seule des deux à écrire **couleurs ET
  formules**. Chargée en **import dynamique** pour ne pas alourdir le reste de l'app.
- 🔴 **Colonne « Sans taille » — le total du lancement doit égaler celui du fichier.**
  L'export TIO porte des lignes dont la **« Quantité à la couleur » est renseignée alors que
  toutes les positions `T0..T12` sont à 0**. *Relevé du 04/09/2026 : **79 lignes, 449 pièces**
  (1 % du volume), portées par deux commandes (Les Jules Tahiti, BRANDS CORNER), sur
  34 références.* Elles étaient **purement ignorées** — `SMCHML_C025` sortait à **56 pièces**
  là où le fichier en comptait **59**. Ces pièces sont désormais placées dans une colonne
  **`Sans taille`**, toujours en **dernière position** (ce n'est pas une taille de la grille,
  elle ne doit pas s'intercaler dans la courbe) et **créée seulement si nécessaire**. La
  quantité qui fait foi est **la quantité à la couleur**, comme dans l'écran Recoupement —
  les deux écrans donnent maintenant le même total sur le même fichier (**43 423** pièces).
  L'écran affiche « Pièces dans le fichier » à côté de « Pièces commandées » : **tout écart
  passe en rouge**.
- 🔴 **Statut des commandes : l'export mélange `validated` et `created`.** Un `created` est un
  panier **en cours de saisie** : il change encore, ligne par ligne. *Cas réel :
  `PO-754287027085` (MCS Saint-Germain-des-Prés) était `created` le 03/09/2026 avec
  **1 099 pièces sur 79 lignes** ; **validée** le 04/09, elle en porte **925 sur 68 lignes** —
  16 lignes retirées, 5 ajoutées, dont les **14 pièces de `SMCHML_C025`**. Un lancement bâti
  la veille sur tous les statuts annonçait **73** pièces sur cette référence, contre **59** en
  ne gardant que les validées : le chiffre définitif, connu 24 h à l'avance.* Rien n'est exclu
  d'office (lancer sur les paniers en cours est un choix légitime, et ils pèsent **4 547 pièces
  sur 43 423**), mais l'écran affiche le **poids de chaque statut** et propose **« Ne garder que
  les commandes validées »** — le filtre se rejoue sans recharger le fichier.
- **Traçabilité** : le classeur porte une dernière feuille **`Source`** (fichier d'origine,
  date et heure de génération, pièces du fichier / du lancement / sans taille, filtre de
  statut appliqué), et le nom du fichier est **horodaté à la minute** (`fileStamp`). Deux
  lancements bâtis sur le même CSV ne se recouvrent plus. La feuille `Source` ne porte pas de
  colonne de quantité : la relecture par l'écran Recoupement l'**ignore d'elle-même**.

## À vendre (`/a-vendre`)
- **Rôle** : repérer le **stock à écouler en priorité** — quels produits-couleurs sont
  disponibles, en quelles tailles, ce qu'ils représentent en valeur, et simuler une remise.
- **Source** : **`StockEntry`** (stock physique entrepôt, synchronisé depuis TIO) + `Product`
  pour la grille, les catégories et les prix. Logique pure `src/lib/a-vendre.ts` (testée).
  ⚠️ Jusqu'ici `StockEntry` n'était **exploité par aucun écran**.
- 🔴 **« Disponible » ici ≠ « disponible » de la Répartition.** Ici c'est le **stock physique
  en entrepôt** ; là-bas c'est `reçu − échantillons − déjà réparti`, qui répond à « que
  puis-je encore distribuer aux boutiques ? ». Les deux chiffres n'ont pas à coïncider.
- **Critères** : trous de tailles autorisés (**toggle Oui/Non**, « Non » par défaut →
  `maxGaps=0` ; « Oui » → `maxGaps=-1`, aucune limite) · quantité min. **à la couleur** ·
  **collections** · catégories · sous-catégories · recherche libre · **% de remise**.
  *L'API accepte toujours un `maxGaps` numérique (0, 1, 2…) si un besoin plus fin réapparaît.*
- **Collections (PE/AH uniquement)** — `src/lib/a-vendre-season.ts`, testé.
  - 🔴 **Cet écran ne connaît AUCUNE saison sentinelle.** « Réassort » et « Hors-saison »
    n'apparaissent ni dans le filtre, ni comme rattachement : un stock à écouler appartient
    toujours à une collection. *Avant : **1 087 produits sur 1 570** s'affichaient à la fois
    sous leur vraie collection ET sous une sentinelle.*
  - Le lien produit→saison n'existant pas en base, il est reconstitué par une **cascade**,
    la règle la plus sûre d'abord :
    1. **commandes clients** du produit (saisons PE/AH seulement) → la **plus ANCIENNE**
       fait foi : c'est la collection de **lancement**, un produit recommandé plus tard ne
       change pas de collection ;
    2. **référence sœur** : un autre coloris de la même référence — une référence
       appartient à une collection, ses coloris ne se dispersent pas ;
    3. **lettre de la référence** (`SEASON_LETTERS`) ;
    4. sinon **indéterminée** — affichée « — », jamais rangée d'office quelque part.
  - Le **filtre** porte sur *toutes* les collections du produit (commandes + rattachement) :
    un produit lancé en PE25 et recommandé en AH26 ressort sur les deux. La **colonne
    Collection** montre, elle, la seule collection de lancement.
  - ⚠️ **Une collection déduite est signalée** : pastille ambre + « ? » à l'écran, suffixe
    `(déduit)` dans l'export. Sans ça une hypothèse se lirait comme un fait.
  - ⚠️ **`SEASON_LETTERS` est limité à K→S** (K=PE23 … S=PE27) et ne doit pas être étendu
    sans re-vérification : sur ces neuf lettres la règle retrouve la saison de lancement
    quasi parfaitement (P 153/153, Q 136/136, R 123/123, S 139/139, O 148/149), mais
    au-delà elle est **fausse** — `AM`, `CC`, `CM`, `TH`, `DM`, `ZZ`… désignent des **lignes
    de produits**, pas des saisons (`AM` prédirait PE18 pour des accessoires lancés en AH26).
  - **Résultat mesuré en production** : 1 570 produits en stock → 1 442 constatés sur
    commandes, 26 déduits par référence sœur, 66 par préfixe, **36 indéterminés**
    (974 pièces, dont **7 produits `DEMO_` totalisant 562 pièces**) = **97,7 % rattachés**.
  - ⚠️ **Rien n'est écrit en base** : c'est un calcul de lecture propre à cet écran. Les
    commandes et la synchro TIO gardent leurs saisons sentinelles, indispensables ailleurs
    (écran Commandes client, rapprochement BL/FAC).
- ⚠️ **Définition d'un « trou »** : une taille à **0 encadrée par des tailles en stock**.
  Les tailles absentes **en bout de gamme ne comptent pas** (`S:5 M:13 L:17 XL:14 3XL:0` = 0
  trou : la gamme s'arrête, elle n'est pas trouée ; `S:15 M:0 L:7` = 1 trou). C'est ce qui
  distingue un assortiment vendable d'un fond de série dépareillé.
  *Sur le stock actuel : 1 038 produits sans trou sur 1 560.*
- ⚠️ **Le lien produit → saison n'existe pas en base** (`Product` n'a pas de saison) : il est
  reconstitué via les **commandes clients** (1 500 des 1 560 produits en stock y sont
  rattachables ; 60 ne le sont pas). **1 118 produits appartiennent à plusieurs saisons**
  (produits permanents) → le filtre saison est **facultatif et multi-saisons**, un même
  produit peut ressortir sur plusieurs.
- **Valorisation** : la **remise s'applique au PRIX DE GROS** (`costPrice`) — c'est le prix
  facturé aux boutiques, donc celui qu'on brade pour déstocker. Le **prix public**
  (`salePrice`) est affiché **au plein tarif**, comme repère de positionnement, et n'est
  jamais remisé. Les pièces sans prix de gros ne sont pas valorisées et sont **signalées**
  (aujourd'hui : **0** — les 1 560 produits en stock ont tous un prix de gros, alors que 7
  n'ont pas de prix public).
  *Valeur du stock actuel : **1 412 856 €** au gros (4 209 138 € au public).*
- **Tri** : par **quantité décroissante** — ce qui encombre le plus l'entrepôt d'abord.
  Départage : valeur au prix de gros, puis référence.
- **Export Excel** : toute la liste filtrée (l'écran n'affiche que les 300 premières lignes),
  avec une **ligne TOTAL** pour retrouver les chiffres de l'écran.

## Vente en conditionnelle (`/conditionnelle`)
- **Création d'une opération** : le client se choisit dans un **champ de recherche à
  suggestions** (`<datalist>`, libellé « Nom (CODE) ») — il y a ~390 clients, un menu
  déroulant était impraticable. Tant qu'aucune suggestion n'est retenue, le champ reste
  neutre et un message le rappelle : seul un client **choisi dans la liste** est valide.
- **Rôle** : suivre un **dépôt-vente** — on livre du stock chez un client, il déclare ses
  ventes au fil des mois, puis nous **rend le reliquat**. À tout instant :
  **`solde = LIVRAISON − VENTE − RETOUR`**, par produit **et taille**.
- **Modèle** : `ConditionalDeal` (client + **libellé libre**, `@@unique([clientId, label])`,
  statut EN_COURS/CLOTUREE) → `ConditionalMovement` (un **par import** : LIVRAISON / VENTE /
  RETOUR, avec `fileName`, `importedBy`, `movementDate`) → `ConditionalMovementLine`.
  Logique pure `src/lib/conditional.ts` (**testée**, 13 tests).
- **Un import = un mouvement** → l'historique est **auditable** et chaque import est
  **annulable** à l'unité (le solde se recalcule seul). Aucun stock n'est stocké « en dur ».
- **Plusieurs livraisons possibles** : on peut recompléter le dépôt en cours de route ; les
  imports LIVRAISON **s'additionnent** (ils ne remplacent pas).
- **Résolution produit : EAN d'abord**, repli sur référence + couleur + taille (les fichiers
  clients sont hétérogènes). L'EAN fait autorité — il porte à lui seul les trois. Les clés
  sont normalisées comme ailleurs dans le projet : réf **tiret→underscore**, couleur = **code
  avant le tiret**, taille en majuscules.
  ⚠️ Une ligne **non résolue est CONSERVÉE** (`productId = null`) : on ne perd aucune
  quantité, mais elle est signalée et non valorisée.
- **Lecture des fichiers** : colonnes repérées **par nom** (EAN / Code barre / Gencod ·
  Référence / Code Produit Fini · Code couleur / Code Coloris · Taille · Quantité / Qté /
  Qty), en-tête cherché sur les **30 premières lignes**, `.xlsx` comme `.csv`. Lignes à
  quantité ≤ 0 et lignes `TOTAL` ignorées.
  ✅ **Format de livraison réel validé** : l'export **« EAN13CodesBarres_Livraison_… »**
  (Texas — mêmes en-têtes que l'export EAN/BL) passe **sans adaptation**. Vérifié sur le
  fichier du document *142426* : **270 lignes / 442 pièces** lues (= la somme du fichier),
  **270/270 EAN** et **42/42 couples référence+couleur** résolus au référentiel. Une fixture
  reprend ces en-têtes exacts dans les tests.
- **Alertes** (à l'import **et** en permanence sur l'écran) :
  1. **Produits jamais livrés** — présents en VENTE/RETOUR mais absents des LIVRAISON ;
  2. **Sur-déclaration** — plus vendu/rendu que livré (solde **négatif**) ;
  3. **Clôture non soldée** — reste ≠ 0 au moment de clôturer (confirmation demandée).
  Les lignes fautives sont **surlignées** dans le tableau et badgées.
- **Exports** : **« Ventes (EAN) »** = le fichier de facturation (EAN, réf, couleur, taille,
  quantité vendue, prix de gros, montant + ligne TOTAL) · **« Rapport d'écarts »** = tout ce
  qui n'est pas soldé, avec le motif de l'anomalie.
- **Montant à facturer** = ventes déclarées × **`Product.costPrice`** (prix de gros du
  référentiel). Les pièces sans prix sont comptées et **signalées**.

## BtoC (`/btoc`)
- **Rôle** : piloter la boutique en ligne (stats, exports, clients, VIP Brevo).
- **Source** : tables `Btoc*` (sync WooCommerce), `HistOrder` (historique autre Woo),
  référentiel `Product` pour catégories/couleurs. Marketing VIP via **Brevo**. Détails :
  [`07-btoc-brevo.md`](07-btoc-brevo.md).
- **Onglet Segmentation** : profil de la clientèle sur une période — nb de clients,
  commandes/client, panier moyen, **fréquence d'achat** (1/2/3/4/5+ achats), **achats en
  promo** (deux lectures : fenêtres commerciales *et* remise réellement appliquée — ⚠️ ne
  pas confondre), répartition des paniers, tailles commandées. Export Excel 5 onglets.
  ⚠️ Le **client = e-mail**, pas compte (moitié des commandes sont passées sans compte).
  **Export ciblé** : croiser montant dépensé / nb de commandes / promo / tailles (3 modes :
  au moins une, uniquement celles-ci, toutes) → fiche complète des clients retenus.
  **Drill-down** : chaque ligne chiffrée est cliquable → liste des clients du segment avec
  recherche e-mail/nom et export. ⚠️ Les blocs promo/panier comptent des **commandes**, le
  détail liste des **clients** : les totaux diffèrent légitimement.
- **Note** : hors périmètre du **menu Exports** (`/export`) qui regroupe les exports **B2B**.

## Recherche EAN (`/recherche-ean`)
- **Rôle** : retrouver un produit à partir d'un code-barres, **et l'inverse** — les EAN
  d'une référence, taille par taille. Pensé pour le comptoir et l'entrepôt (champ focalisé
  au chargement, une douchette tape le code puis valide).
- **Source** : `ProductSizeEan` jointe à `Product` (+ `StockEntry` pour le stock indicatif).
  Logique pure et testée dans `lib/ean-search.ts` ; API `GET /api/recherche-ean?q=`.
- **Trois saisies, une seule réponse** (`classifyQuery`) : EAN-13 complet, **fragment** de
  code-barres (≥ 4 chiffres), ou **texte** (référence, désignation, nom ou code couleur).
  Quel que soit le point d'entrée, la réponse a la même forme : des groupes
  (référence × coloris) avec **toutes** leurs tailles. Scanner un code montre donc aussi
  les tailles voisines — c'est ce qu'on veut en entrepôt.
- 🔴 **TROIS CHIFFRES NE SONT PAS UN DÉBUT D'EAN.** Les codes couleur MCS font exactement
  trois chiffres (`752`, `213`, `999`) : les traiter comme un fragment de code-barres
  renverrait des milliers de lignes. En dessous de quatre chiffres, on cherche du texte,
  et le code couleur est comparé **à l'identique** (un `LIKE %752%` ressortirait sur tout
  EAN contenant ces chiffres).
- 🔴 **La clé de contrôle EAN-13 est vérifiée** : un code à 13 chiffres dont le dernier ne
  correspond pas aux douze autres est signalé comme **mal recopié**, au lieu de n'afficher
  qu'un « aucun résultat » incompréhensible. La recherche est quand même lancée.
- **Un coloris SANS aucun EAN reste affiché**, avec un bandeau : c'est précisément le trou
  qu'on cherche quand un scan ne donne rien. *1 262 coloris sont dans ce cas au
  03/11/2026.*
- **Tailles ordonnées par `Product.sizeScale`** (`sortSizesByScale`, testé) : sans cela TIO
  les rend dans un ordre arbitraire (« M, L, XL, S »). Une taille absente de la grille
  passe à la fin plutôt que de disparaître.
- ⚠️ **Plafond de 500 coloris** sur la recherche texte, 60 affichés. *Le code couleur
  « 752 » à lui seul dépasse 500 coloris* : l'écran annonce « plus de 500 » plutôt que de
  faire passer le plafond pour un compte exact.
- ⚠️ À ne pas confondre avec l'onglet **EAN** d'`Infos produits`, qui sert à **importer et
  maintenir** la table ; celui-ci ne fait que **chercher**.

## Renommage photos (`/photos-etiquettes`, menu Marchandise)
- **Rôle** : renommer une série de photos produit d'après une **étiquette manuscrite**
  photographiée **avant** les photos du vêtement (ligne 1 : référence, ligne 2 : code et
  nom de couleur). Chaque étiquette nomme les photos qui la suivent, jusqu'à la suivante :
  `REFERENCE-CODECOULEUR-N.ext` (ex. `THTMANT_901-209-1.jpg`). Le nom de couleur n'entre
  pas dans le nom de fichier.
- **Lecture** : chaque photo est **réduite dans le navigateur** (1600 px, JPEG) puis envoyée
  à `POST /api/photos-etiquettes`, qui demande à Claude (`claude-opus-5-5`, effort `low`,
  sortie structurée) si c'est une étiquette et ce qu'elle dit. 3 photos en parallèle.
  Coût de l'ordre du centime par photo. Clé : `ANTHROPIC_API_KEY` (cf. `02`) ; absente →
  503 et l'écran s'arrête avec un message clair.
- **Renommage et ZIP dans le navigateur** (`jszip`) : les fichiers **d'origine**, en pleine
  résolution, sont mis dans le ZIP ; ils ne sont jamais envoyés en entier au serveur.
- **Ordre** = tri naturel du nom de fichier (`IMG_2` avant `IMG_10`), soit l'ordre de prise
  de vue des appareils photo et téléphones.
- **Contrôle humain avant téléchargement** : référence et code éditables sur chaque
  étiquette, bouton Étiquette / Vêtement pour corriger un classement. Alertes : photo sans
  étiquette avant elle (garde son nom d'origine), étiquette illisible, photo non lue
  (HEIC non décodable hors Safari → exporter en JPEG).
- Même étiquette rencontrée deux fois → la numérotation continue (pas d'écrasement).
  Option « Inclure les photos d'étiquette » → `REF-CODE-ETIQUETTE.jpg`.
- Logique pure et testée : `lib/photo-labels.ts` (`planNames`).

## Exports (`/export`)
- **Rôle** : hub des exports **hors BtoC**. Direct : **Réceptions CSV EAN/quantité**
  (`[saison 3c][n° commande 11c][EAN 13c][quantité]`, agrégé par commande/EAN, quantités 0
  exclues ; **saison lue dans le fichier commande fournisseur** = `SupplierOrder.tioSeason`) +
  **Comparaison** xlsx. Sélecteur de réceptions (recherche fournisseur). Liens vers les exports
  contextuels (répartition, comparaison saisons, livraisons).
- **Récap fournisseurs — commandes clients Texas** (`components/export/recap-fournisseurs-card.tsx`,
  API `/api/repartition`, autorisée aussi pour l'écran `/export` dans `src/lib/screens.ts`) :
  on dépose l'export Texas **StatGen** → téléchargement d'un **.zip** avec **1 fichier par
  fournisseur** mis en page (ville colorée par magasin), nommé comme le modèle fait à la main :
  **`Aretex repart mag W26.xlsx`** (code fournisseur en casse titre + `repart mag` + saison ;
  `repartFileName`, testé). L'export Texas ne porte pas la saison → champ **Saison** sur la
  carte, prérempli depuis la saison choisie en haut de la page (`texasSeasonCode` : AH 2026 →
  `W26`, PE 2027 → `S27`), modifiable. API : `POST /api/repartition` avec `format=zip` + `season`.
  - **Tri des boutiques** : au dépôt du fichier, la carte appelle `POST /api/repartition`
    `mode=clients` (+ `seasonId`) → liste des boutiques du fichier (code, ville, pièces) à
    cocher. **Country Classic** = boutique ayant une commande sur un catalogue dont le nom
    contient « country » **pour la saison choisie** (toutes saisons si aucune) ; elles sont
    cochées d'office (toutes les boutiques s'il n'y en a aucune). Boutons Country Classic /
    Toutes / Aucune. L'export envoie `clients` (JSON des codes) → `filterByClients`.
  - 🔴 On trie par **boutique**, jamais par préfixe de référence : une boutique Country
    Classic commande aussi des produits partagés avec MCS (ex. `PMECHA_W002` dans le récap
    Aretex W26), qu'un filtre « réf CC* » ferait disparaître.
  Même moteur que l'écran **Répartition magasin** (voir plus bas), qui reste disponible.
- **Quantités commandées — un onglet par fournisseur** (case à cocher ; `bySupplier=1`) :
  même tableau, éclaté en un onglet par fournisseur, du plus gros volume au plus petit.
  - **Chaque onglet recalcule SES colonnes de tailles.** Une grille commune rendrait chaque
    onglet aux trois quarts vide : sur AH26, ENTEKS sort en `29→44`, KESSLY en `TU/S-M/L-XL`,
    DARINDA en `39-42/43-46`. Un fournisseur multi-familles (KATA) porte légitimement
    27 colonnes.
  - 🔴 **Le fournisseur vient de DEUX sources cumulées** (`src/lib/product-supplier.ts`,
    testé) : les **correspondances importées** (`SupplierProductRef`) d'abord, puis les
    **commandes fournisseurs** (`SupplierOrderLine`). *Ni l'une ni l'autre ne suffit : au
    24/09/2026, sur 2 017 références commandées, les commandes fournisseurs n'en couvrent
    que 250 — dont 245 sur la seule AH26 — et les correspondances importées 207, toutes
    sur PE27.* Résultat réel : AH26 → 245/343 réfs (4 % des pièces sans fournisseur),
    PE27 → 222/376 dont **201 grâce aux correspondances importées** (22 % des pièces).
  - 🔴 **Onglet « Sans fournisseur », toujours produit et toujours en dernier.** Les
    références non couvertes ne sont **jamais écartées** : un classeur amputé aurait l'air
    complet. L'onglet est en fin de classeur parce que c'est une liste de travail, pas un
    fournisseur. Vérifié sur données réelles : feuille unique et classeur éclaté donnent
    le **même total** (AH26 : 69 925 ; PE27 : 82 926).
  - ⚠️ **Une référence à plusieurs fournisseurs n'est mise que dans UN onglet** (le premier
    par ordre alphabétique) et l'écart est écrit dans l'onglet `Critères`. La recopier des
    deux côtés doublerait ses quantités : un total faux est pire qu'un choix assumé.
  - Les **commandes fournisseurs** sont lues par un `DISTINCT` SQL (253 lignes) et non
    ligne à ligne (des milliers) ; la table des correspondances, minuscule, est lue en entier.
- **Commandes par fournisseur (export EAN)** (`/api/export/supplier-by-reference` — ne rend
  QUE la correspondance référence → fournisseur ; logique pure dans
  `lib/export-ean-suppliers.ts`, testée ; `components/export/ean-suppliers-card.tsx`) : on
  dépose l'export TIO **« commandes EAN »** (une ligne par commande × produit × coloris ×
  **taille**, avec son EAN) et on obtient un classeur **un onglet par fournisseur**,
  **une ligne par taille** — la ligne du fichier conservée telle quelle, EAN et SKU compris.
  - Le **fichier** donne les lignes, la **base** donne le fournisseur : mêmes deux sources
    cumulées que l'export Quantités (`SupplierProductRef` d'abord, puis
    `SupplierOrderLine`), et l'onglet « Sans fournisseur » est **toujours produit, toujours
    en dernier**. *Mesuré sur l'export du 28/09/2026 : 70 des 79 références couvertes →
    10 onglets fournisseurs (JUGROUP 43 réfs, ENTEKS 7, KESSLY 5, IMDER 4, ARETEX 3,
    LIZAY 3, TOPMONDAY 2, WENLOS 1, RASENTEKSTIL 1, KATA 1) + 9 références sans
    fournisseur.*
  - 🔴 **Les colonnes NOMINATIVES ne sont jamais reprises** : nom, prénom, genre et e-mail
    du client, les quatre colonnes du responsable commercial, l'adresse / le code postal /
    la ville de facturation. *Le fichier source les porte pourtant : 8 e-mails clients
    distincts et 12 adresses sur l'export du 28/09/2026.* Un onglet part chez un
    fournisseur — c'est un **choix explicite**, écrit dans l'onglet `Critères`, et un test
    (`n'emporte AUCUNE donnée personnelle`) échoue si une de ces valeurs réapparaît.
  - 🔴 **Le prix à la variation est HORS du classeur par défaut** (case *Inclure le prix*) :
    c'est le prix payé par la **boutique**, un fournisseur n'a pas à le connaître. 77 prix
    distincts dans l'export réel.
  - Le classeur garde en revanche la **boutique**, le n° de commande, le catalogue, le
    produit, la taille, le SKU, l'EAN et la quantité : un fournisseur qui prépare une
    expédition en a besoin.
  - ⚠️ **La colonne « Référence produit » apparaît DEUX FOIS** dans ce format (positions 19
    et 25). *Vérifié sur les 6 763 lignes : toujours identiques.* On lit la première.
  - ⚠️ **Une référence à plusieurs fournisseurs ne va que dans UN onglet** et l'écart est
    affiché à l'écran : la recopier doublerait ses quantités.
  - **Le fichier est lu dans le navigateur** ; seule la **liste des références distinctes**
    (79, pas 6 763 lignes) part au serveur. Envoyer 3 Mo pour n'en tirer qu'une liste de
    références serait du gaspillage — et ferait voyager les colonnes nominatives.
  - Lignes triées par **pièces décroissantes**, `Sans fournisseur` en dernier ;
    `safeSheetName` garantit des noms d'onglets uniques et valides ; filtre automatique et
    volet figé sur l'en-tête (un onglet de plusieurs milliers de lignes se lit en filtrant).
  - Les lignes **sans référence** ou à **quantité ≤ 0** sont écartées à la lecture.
  - *Validé sur l'export réel : 6 763 lignes / 31 855 pièces / 12 commandes / 2 004 EANs,
    total du classeur éclaté = total du fichier.*
- **Commandes clients + descriptif, pays et montant** (`/api/export/product-info-by-reference`
  — ne rend QUE référence → descriptif + pays ; logique pure dans
  `lib/export-tio-descriptions.ts`, testée ; `components/export/descriptions-card.tsx`) : on
  dépose **n'importe quel export TIO** (commandes EAN, commandes à la couleur…) et on le
  récupère **à l'identique** — toutes ses colonnes, dans leur ordre — avec **trois colonnes
  de plus** : `Description produit` (après « Nom produit »), `Pays d'origine` (après
  « Composition ») et `Montant` (après « Quantité »).
  - **Source** : `Product.description`, alimentée par la synchro produits depuis TIO
    (`lng_product.description_fr`). *Mesuré le 28/09/2026 : 3 235 des 3 262 produits
    publiés ont un descriptif (99 %), 349 caractères en moyenne, 1 260 au maximum.*
  - 🔴 **Le descriptif TIO contient du HTML** (`<br />`, `<strong>`, listes) : **2 650 des
    3 235** en portent. Il est stocké **brut** (la base garde la source, un autre rendu
    reste possible) et **aplati à l'export** par `flattenDescription`, testée.
  - 🔴 **TIO écrit `<br />` SUIVI d'un vrai saut de ligne.** Traiter les deux séparément
    donnait une **ligne vide après chaque ligne** du descriptif. On absorbe donc le saut
    qui suit la balise — et deux `<br />` d'affilée gardent leur ligne vide voulue
    (cas réel `THSPULL_906`).
  - La colonne s'insère **juste après « Nom produit »** (à défaut, en fin de ligne) : le
    descriptif se lit à côté du nom. Les colonnes sont repérées **par nom** partout, l'ordre
    ne casse donc aucune relecture. Un test vérifie qu'en retirant la colonne ajoutée on
    retrouve **exactement** le fichier d'origine, ligne par ligne.
  - ⚠️ **La colonne « Référence produit » apparaît DEUX FOIS** dans l'export EAN : on retient
    la **première** occurrence.
  - ⚠️ Une référence **sans descriptif** laisse la cellule **vide** ; la ligne n'est jamais
    retirée. L'écran liste ces références.
  - **Le fichier ne quitte pas le navigateur** : seules les **références distinctes** partent
    au serveur. Ce fichier-là porte le nom, l'e-mail et l'adresse des clients — le faire
    voyager pour n'en tirer qu'une colonne de descriptifs n'aurait aucune raison d'être.
  - **`Pays d'origine`** vient de `Product.originCountry` (TIO `lng_product.country`),
    **code ISO-2 traduit en français** à la lecture (`TR` → *Turquie*) via
    `Intl.DisplayNames` — pas de table de 250 pays à maintenir, et un repli sur le code brut
    si l'ICU de l'environnement est réduit. *Renseigné sur les 3 262 produits publiés :
    TR 1 836, IN 320, CN 261, IT 186, TN 177, FR 65, MA 61, PT 43…*
  - 🔴 **TIO écrit « 000 » quand le pays n'est PAS renseigné** — **280 produits publiés** au
    28/09/2026. Recopié tel quel, il ressemblerait à un code pays sur un document qui sert à
    l'**étiquetage et au dédouanement**. Il est donc traité comme une **absence** : cellule
    vide, référence comptée et listée à l'écran. Un code **inconnu** du système, lui, est
    rendu **tel quel** (perdre l'information serait pire que l'afficher brute).
  - ⚠️ Le référentiel porte aussi un `AQ` (**Antarctique**) sur une référence : la donnée est
    rendue telle qu'elle est en base, c'est à TIO d'être corrigé.
  - **`Montant` = `Prix à la variation` × `Quantité`**, une ligne = une taille. La cellule
    est un **NOMBRE** (format `#,##0.00 €`), pas du texte : Excel doit pouvoir sommer la
    colonne, filtrer dessus, faire un TCD. *Validé sur l'export du 28/09/2026 :
    6 763 lignes, 31 855 pièces, **565 766,61 €**, et la somme de la colonne est égale au
    total affiché.*
  - 🔴 **Arrondi À LA LIGNE, pas seulement au total** : `0,1 × 3` vaut
    `0.30000000000000004` en flottant. Chaque montant est arrondi au centime, et le total
    est la somme des montants arrondis — sinon le total du classeur et celui de l'écran
    finissent par différer d'un centime sans que personne ne sache lequel croire.
  - 🔴 **La `Réduction à la variation` n'est PAS déduite — et c'est juste.** *Elle vaut 0 sur
    l'export du 28/09/2026, mais 40 sur celui du 29/09 ; vérifié sur ses 16 références : le
    prix du fichier vaut `Product.costPrice × 0,6`, donc **la remise y est déjà appliquée**.*
    La déduire une seconde fois amputerait le montant de 40 %. L'écran compte et signale
    quand même ces lignes, en disant que le prix la contient déjà.
  - ⚠️ Les lignes **avec quantité mais sans prix** sont comptées et signalées : leur montant
    vaut 0, donc le total est **sous-estimé**.
  - ⚠️ **Sans « Prix à la variation » ET « Quantité », la colonne n'est PAS créée** : une
    colonne de zéros aurait l'air d'un chiffre d'affaires nul.
  - Les nombres sont lus à la **française comme à l'anglaise** (`10,40` et `10.40`, espaces
    insécables et `€` tolérés) : l'export du 28/09 est en point décimal, mais un `10,40` lu
    `10` passerait inaperçu.
  - Dans le classeur : filtre automatique, volet figé, colonne du descriptif **large**.
    ⚠️ Pas de retour à la ligne automatique : `xlsx` (build communautaire) **n'écrit pas les
    styles de cellule** — le poser serait du code mort. Excel affiche le descriptif entier
    dès qu'on coche « Renvoyer à la ligne ».
- **Recoupement modèle × couleurs** (`/api` : aucun — `src/lib/recoupement.ts`, testé ;
  `components/export/recoupement-card.tsx`) : produit un **tableau croisé** — une ligne par
  modèle, une colonne par couleur, un total par modèle (`Total Modèle`) et par couleur
  (`Total Couleurs`).
  - **Deux formats d'entrée**, reconnus à l'extension :
    1. l'export CSV **« commandes à la couleur »** (une ligne = commande × produit × coloris) ;
    2. le classeur **« Lancement de commande »** (xlsx) : **un onglet par catégorie**, chacun
       portant un tableau hiérarchique — total de catégorie, puis pour chaque produit une
       ligne de sous-total suivie de ses coloris. Le **nom d'onglet fait la catégorie** ; une
       ligne produit est reconnue à sa référence (`SMPTCH_C001 …`), tout ce qui la suit est
       un coloris jusqu'au produit suivant.
  - 🔴 **Quelle colonne de quantité ?** Le classeur porte **quatre blocs** :
    `Somme de Quantity` (commandé), `site Somme de Quantity`, `rea Somme de Quantity` et
    **`total Somme de Quantity`** — ce dernier étant le cumul des trois, donc la commande
    finale. C'est lui qui est lu (repli sur le commandé si le bloc manque), et l'écran
    **affiche la colonne retenue**. *Lire le commandé donnait 5 601 pièces sur Pantalons
    au lieu de 6 836, et 2 847 sur Bermudas au lieu de 3 513.*
  - 🔴 **Repli AUSSI quand le bloc `total` est présent mais VIDE.** Dans le classeur produit
    par l'écran **Lancement de commande**, ce bloc est une **formule Excel** : tant que le
    fichier n'a pas été ouvert puis enregistré par Excel, **aucune valeur n'est mise en
    cache**. Le lire donnait alors un tableau **entièrement vide, sans un mot**. On teste
    donc que la colonne porte au moins une valeur avant de la retenir.
  - ⚠️ Le **contrôle de cohérence** porte, lui, sur le bloc **commandé** : c'est le seul où
    les lignes produit portent un sous-total (les autres blocs n'existent que sur les
    coloris). Contrôler sur le total ferait apparaître un écart sur *chaque* produit.
  - ⚠️ Ce second format **ne porte pas la sous-catégorie** : le filtre correspondant reste
    donc vide (la carte le masque automatiquement).
  - ⚠️ **Le classeur peut se contredire lui-même.** Seules les lignes COULEUR alimentent le
    tableau ; le sous-total produit sert de **contrôle**. *Cas réel « Lancement de commande
    S27 DO » : `SMPT5P_C001` annonce **341** alors que ses coloris totalisent **410** — une
    ligne « 752 Bleu marine 69 » y figure sans lui appartenir, et le CSV de la même commande
    confirme 341 sur trois coloris. La colonne `total` du fichier l'exclut d'ailleurs déjà :
    elle vaut 70 (le site seul) et non 139.* L'écart est **remonté à l'écran**, jamais
    corrigé en silence : c'est au métier de trancher.
  - ⚠️ **Les deux sources ne donnent pas exactement les mêmes quantités** (43 217 pièces pour
    le classeur contre 43 597 pour le CSV, mêmes 186 produits) : elles sont extraites à des
    moments différents. Choisir sa source, pas mélanger.
  - **100 % local** : le fichier est lu dans le navigateur, rien n'est envoyé au serveur ni
    écrit en base. La carte ne dépend donc d'aucune saison.
  - **Cumul de plusieurs fichiers** : on peut en déposer autant qu'on veut (les deux
    formats sont mélangeables), le tableau est construit sur leurs lignes **réunies** et
    une même (référence, couleur) s'additionne. Chaque fichier est listé avec sa
    contribution et peut être retiré isolément ; l'onglet « Critères » de l'export nomme
    les sources.
  - 🔴 **Le cumul ADDITIONNE — deux fichiers décrivant la même commande doublent tout.**
    `findOverlap` détecte les références présentes dans plusieurs fichiers et l'écran
    affiche un bandeau **rouge** chiffré. *Cas réel : cumuler les deux exports fournis en
    exemple donne **93 312 pièces** (43 597 + 49 715) avec **184 références communes** —
    l'un est dérivé de l'autre.* On ne bloque pas (cumuler deux lots distincts est
    légitime) : c'est le seul moyen de distinguer un cumul voulu d'un doublon.
    *Contrôle sur deux lots disjoints (Pantalons + Bermudas) : aucun avertissement,
    5 576 + 2 884 = 8 460.*
  - ⚠️ Les deux formats n'ont pas la **même sémantique de quantité** (le CSV porte le
    commandé, le classeur le total commandé + site + réa) : les cumuler mélange deux
    natures de chiffre. L'écran affiche la colonne retenue pour chaque fichier.
  - Filtres : **catégories**, **sous-catégories** (elles suivent les catégories cochées) et
    **recherche produit** (référence ou désignation).
  - ⚠️ **La quantité retenue est « Quantité à la couleur », PAS la somme des colonnes de
    tailles T0..T12.** Sur l'export réel, **79 lignes** portent une quantité couleur non
    nulle alors que toutes leurs tailles sont à 0 (`MMCHML_L009`) : sommer les tailles
    ferait disparaître ces pièces en silence.
  - Colonnes CSV repérées **par nom** (l'ordre change d'un export à l'autre) ; découpage
    respectant les guillemets (un `split(";")` naïf casserait toute valeur contenant le
    séparateur) ; BOM toléré ; séparateur `;`/`,`/tabulation détecté sur l'en-tête.
  - Lignes et colonnes triées par **volume décroissant**, départage par référence / code
    couleur pour qu'un même fichier ressorte toujours à l'identique.
  - **Disposition du fichier** (reprise du modèle métier) : titre, sous-titre (le
    périmètre), **ligne vide**, en-tête, les modèles, **ligne vide**, `Total Couleurs`.
    Colonnes : `Reference Produit description` · **`MARQUES`** · une par couleur ·
    `Total Modèle` · **`Commentaires`** laissée vide pour l'annotation métier.
    La marque vient de `lib/brand` (TH → TDH, CC → Country Classic, sinon MCS), la même
    règle que l'historique des répartitions. Volet figé après la marque et sous l'en-tête.
  - ⚠️ Toutes les lignes sont **complétées à la largeur de l'en-tête** : une ligne plus
    courte décale la lecture dans Excel.
  - ⚠️ **Une cellule sans quantité reste VIDE, pas « 0 »** : un tableau de recoupement se lit
    à l'œil, une grille de zéros masquerait les couleurs réellement commandées.
  - *Validé sur l'export réel : 6 069 lignes / 43 597 pièces ; filtré Pantalons + Bermudas
    → 17 modèles × 14 couleurs / 8 460 pièces, somme des lignes = somme des colonnes.*
- **Quantités commandées — Excel** (`/api/export/quantites`,
  `components/export/quantites-card.tsx`, logique pure dans `lib/export-quantites.ts`) :
  tableau croisé des quantités commandées par les boutiques, **tailles en colonnes**.
  - Colonnes fixes : `Référence`, **`Libellé 1`** (= `Product.label`, la désignation
    produit), **`Catégorie`**, `Coloris`, `Libellé coloris` [, `Boutique`], puis les tailles
    et `Total`. Si une ligne a un libellé ou une catégorie vide, on reprend la première
    valeur connue du groupe.
  - ⚠️ La catégorie vient **toujours de `Product.category`**, jamais de
    `ClientOrderLine.category` : cette colonne existe dans le schéma mais n'est renseignée
    **sur aucune ligne** en base (0 sur 22 428 vérifiées) — s'en servir, même en repli,
    laisserait la colonne vide. *`Product.category` couvre 8 364/8 364 lignes AH26 et
    14 064/14 064 lignes Réassort ; le libellé couvre 709/709 et 1 740/1 740 produits.*
  - Filtres : saison, **catalogue**, **période** (dates de commande), **SKU/référence**
    (plusieurs, séparés par des virgules ; préfixe de référence ou `RÉF_COLORIS`),
    **boutiques** en deux modes exclusifs — *Aucune sauf…* (inclusion) / *Toutes sauf…*
    (exclusion).
  - Case **« Avec le détail boutique »** : décochée, une ligne par (référence, coloris) ;
    cochée, une ligne par boutique **regroupée par (référence, coloris)** avec un
    **sous-total par groupe**. Référence et coloris sont **répétés sur chaque ligne** (et
    non laissés vides sous un en-tête de groupe) : c'est ce qui rend le fichier filtrable
    et pivotable dans Excel.
  - Trois totaux : **somme par taille** (dernière ligne), **somme par coloris** (colonne
    `Total`), **somme totale**. ⚠️ En mode détail, la ligne TOTAL ne compte **pas** les
    sous-totaux (vérifié par test), sinon tout serait doublé.
  - 2e onglet **« Critères »** rappelant les filtres, la source et le périmètre.
  - ⚠️ **Source** : `resolveOrderSource` (TEXAS si la saison a des commandes Texas, sinon
    TIO). Sans ce filtre, AH26 — qui a **282 commandes TEXAS et 331 TIO** — sortirait des
    quantités **doublées**. *AH26 : 69 925 pièces en TEXAS contre 88 646 en TIO.*
  - ⚠️ **Commandes sans date** : les **282 commandes TEXAS d'AH26 ont `orderDate` NULL**.
    Un filtre de période les écarterait TOUTES en silence → l'API renvoie
    `meta.undatedOrders` et l'écran affiche un avertissement ambre.
  - Périmètre : `orderType = COMMANDE` (hors VSS) et quantités **commandées** — les pièces
    soldées (`cancelledBySize`) ne sont **pas** déduites. Écrit dans l'onglet Critères.
  - Contrôles sur données réelles : *inclusion + exclusion = total* (465 + 69 460 = 69 925
    sur AH26) ; Réassort = 14 064 lignes, 1 740 couples réf×coloris, 175 boutiques,
    76 108 pièces, somme par coloris égale au total général.
- **Commandes clients + infos produits et EAN** — *tout en bas de la page*
  (`/api/export/commandes-produits` ; logique pure dans `lib/export-commandes-produits.ts`,
  25 tests ; `components/export/commandes-produits-card.tsx`) : **généré par GestLog depuis
  la base**, rien à déposer. Un onglet de **14 colonnes** — `EAN`, `Référence produit`,
  `Nom produit`, `Libellé couleur`, `Code couleur`, `Taille`, `Quantité commandée`,
  `Catégorie`, `Sous-catégorie`, `Prix wholesale`, `Prix de vente conseillé`,
  `Numéro de commande client`, `Code client`, `Enseigne client` — plus un onglet `Critères`.
  - **Une ligne par commande × produit × coloris × TAILLE.** 🔴 Les quantités sont stockées
    en JSON (`ClientOrderLine.quantitiesBySize` = `{"S":1,"M":2}`) : une ligne de base vaut
    plusieurs lignes d'export, éclatées en SQL par `jsonb_each`. Les tailles à **quantité
    nulle** sont écartées — une taille à 0 n'a pas été commandée. *Mesuré le 05/11/2026 :
    94 219 lignes de commande → **383 891 lignes taille**, 831 704 pièces.*
  - **Le classeur est construit CÔTÉ SERVEUR** et renvoyé en pièce jointe. Une saison fait
    35 000 à 40 000 lignes : les renvoyer en JSON pour que le navigateur fabrique le fichier
    ferait passer une dizaine de Mo pour rien. *Mesuré : PE27 → 39 102 lignes, xlsx de
    5,97 Mo en 791 ms ; la requête SQL en 482 ms.*
  - **`?count=1`** rend les compteurs seuls (84–126 ms) : l'écran annonce « 39 102 lignes,
    80 727 pièces » **avant** le téléchargement, et prévient si le plafond de
    150 000 lignes serait atteint (fichier tronqué, en-tête `X-Capped`).
  - 🔴 **LE PRIX DE LA COMMANDE EST REFUSÉ SUR TEXAS.** Il n'existe aucun prix unitaire en
    base : `ClientOrderLine.amount` est le CA **net de la ligne**, et le prix est donc
    reconstruit par `amount / totalQuantity`. *Vérifié sur les commandes de plus de deux
    lignes : côté **TIO**, 8,91 prix unitaires distincts par commande en moyenne (3 235 des
    3 349 commandes en ont plusieurs) et la médiane du rapport au `costPrice` vaut
    exactement **1,000** sur neuf saisons — le prix est bien celui de la ligne. Côté
    **TEXAS**, **225 des 269 commandes n'ont qu'UN SEUL prix unitaire pour toutes leurs
    lignes** : l'import répartit le total au prorata des pièces, si bien qu'un blouson cuir
    à 109,06 € de tarif et un pull à 24,97 € ressortent tous deux à 37,75 €.* Sur une saison
    TEXAS, ce « prix » est donc la **moyenne de la commande**, pas celui du produit : le
    bouton est **désactivé**, l'export se rabat sur `Product.costPrice`, et le dit
    (`X-Wholesale-Forced`, bandeau à l'écran, ligne dans `Critères`). `prixCommandeExploitable()`
    et `RAISON_PRIX_TEXAS` portent cette règle, testées.
  - **Deux origines pour le prix wholesale** : *prix de la commande* (reconstruit, défaut sur
    TIO) ou *tarif de gros du catalogue* (`Product.costPrice`, hors remise). L'onglet
    `Critères` écrit lequel a servi.
  - **`Prix de vente conseillé`** = `Product.salePrice` (TIO, catalogue 209). ⚠️ **Manquant
    hors catalogue 209** : *6 262 lignes sur 39 102 en PE27 (57 réfs), 3 584 sur 34 689 en
    AH26 (68 réfs), toutes les `CCPE27_*`.* Cellule vide, compté et signalé.
  - **`EAN`** = `ProductSizeEan` (référence × couleur × taille). *Couverture mesurée :
    383 891 lignes taille, **383 891 avec EAN — zéro manquant**, et les écritures de taille
    du JSON et de la table coïncident exactement.* Une taille sans EAN laisserait la cellule
    **vide** (jamais un code inventé) et serait comptée.
  - 🔴 **L'EAN reste du TEXTE.** Converti en nombre, un code à 13 chiffres s'affiche
    `3,66525E+12` et perd ses zéros de tête. Un test relit le xlsx produit pour vérifier que
    la colonne ressort bien en chaîne après l'aller-retour Excel. Quantité et prix sont des
    **NOMBRES** (`#,##0` et `#,##0.00 €`).
  - 🔴 **Les tailles sont remises dans l'ordre de la GRILLE du produit**
    (`Product.sizeScale`), coloris par coloris. Triées alphabétiquement, `{S,M,L,XL,2XL}`
    ressortirait « 2XL, L, M, S, XL » sur un document qui sert à préparer une commande. Une
    taille **hors grille** va à la fin plutôt que d'être perdue. *Vérifié sur AH26 :
    `S → M → L → XL → 2XL → 4XL`.*
  - ⚠️ **Source des commandes** : `resolveOrderSource` (TEXAS dès qu'il existe des commandes
    Texas sur la saison, sinon TIO). Sans ce filtre, **AH26 — 282 commandes TEXAS et
    337 TIO — sortirait en double**. La source retenue est affichée et écrite dans `Critères`.
  - ⚠️ **Quantités COMMANDÉES** : les pièces soldées (`cancelledBySize`) ne sont **pas**
    déduites, et le périmètre est `orderType = COMMANDE` (hors VSS), comme sur les autres
    écrans B2B.
  - **Filtres** : catalogue, boutiques (inclure / exclure), **numéros de commande**,
    références (`REF` ou `REF_COLORIS`, préfixe accepté). Aucune valeur d'utilisateur
    n'entre dans le texte SQL : tout passe en paramètres numérotés.
  - **Filtre par commande, deux chemins qui se cumulent** : on **coche** dans la liste des
    commandes du périmètre (`?list=orders`, restreinte par le catalogue et les boutiques —
    *211 commandes pour PE27 en 66 ms, 3 après sélection de deux boutiques*), **ou** on
    **tape** un ou plusieurs numéros. Les deux ensembles sont réunis, dédoublonnés.
    - 🔴 **Le périmètre de la LISTE exclut les numéros choisis.** Sinon cocher la première
      commande ferait disparaître toutes les autres du sélecteur.
    - 🔴 **Le préfixe est facultatif.** Un numéro est recopié d'un e-mail ou d'un BL : la
      correspondance est tentée à l'identique sur `orderNumber` **et** `tioOrderNumber`
      (casse ignorée), puis en « contient ». *Vérifié : `754287027085` retrouve
      `PO-754287027085` — 350 lignes, 871 pièces, comme le numéro complet.*
    - 🔴 **Un numéro sans correspondance est DIT, pas ignoré.** Il est renvoyé
      (`numerosInconnus`, en-tête `X-Unknown-Orders`, ligne dans `Critères`, bandeau ambre)
      et, s'il ne reste aucune ligne, le message d'erreur le nomme. Une faute de frappe
      donnerait sinon un fichier vide sans explication.
    - Une commande cochée qui **sort** du périmètre (changement de boutique) est décochée :
      filtrer sur une commande absente de la liste n'aurait aucun sens.
  - 🔴 **« J'ai plusieurs commandes pour cette boutique et je n'en vois qu'une. »** L'export
    est **par saison**, et une saison mixte ne sort qu'en TEXAS. Le cas réel : *`LE KO09701`
    (LE KORNER - Cap Sacré Cœur) a 7 commandes, réparties sur 4 saisons — 1 en PE27, 1 en
    PE26, **3 en Réassort**, et 2 en AH26 qui sont la MÊME commande vue par les deux sources
    (`110810` côté TEXAS, `PO-144421162013` côté TIO, même `tioOrderNumber`).* Un export PE27
    n'en contient donc qu'une, à juste titre. Pour que l'écran ne mente pas par omission :
    - la **saison exportée est rappelée dans la carte** (elle se choisit en haut de la page,
      hors du champ de vision une fois en bas) ;
    - dès que des boutiques sont **explicitement incluses**, un bandeau bleu compte les
      commandes **hors périmètre**, saison par saison, en distinguant celles de la **même
      saison écartées par la source**. *Vérifié : export PE27 → « 3 en Réassort, 1 en AH26 /
      TEXAS, 1 en AH26 / TIO, 1 en PE26 » ; export AH26 → « 1 en AH26 / TIO (même saison,
      source écartée) ».* Il n'est **pas** calculé sans sélection de boutique : « 2 287
      commandes en Réassort » ne renseignerait sur rien.
    - un **numéro saisi introuvable est cherché ailleurs** : l'écran dit où il se trouve
      plutôt que d'envoyer chercher une faute de frappe inexistante. *Vérifié :
      `IS-056516282101` → « existe en Réassort (TIO) ».* Écrit aussi dans `Critères` et dans
      le message d'erreur quand il ne reste aucune ligne.
  - ⚠️ **Deux boutiques d'une même enseigne sont deux `Client` distincts** : *`LE KORNER`
    existe en « Cap Sacré Cœur », « Saint-Leu » et « Saint-Paul ».* Cocher l'une ne prend pas
    les autres — rien n'est fusionné automatiquement.
  - **Export MULTI-SAISONS** (`?seasonIds=a,b,c` ; `seasonId` reste accepté) : un sélecteur
    *La saison de la page / Plusieurs saisons* dans la carte, avec une pastille par saison,
    *Toutes* et *Réinitialiser*. C'est la réponse au cas ci-dessus : *vérifié sur
    `LE KO09701` et les 11 saisons → **670 lignes, 1 013 pièces, 6 commandes, 4 saisons**
    (AH26 245 pièces, PE26 187, PE27 297, Réassort 284), somme par saison égale au total.*
    - 🔴 **La source est résolue SAISON PAR SAISON.** Appliquer une source unique à
      plusieurs saisons écarterait, sur chaque saison sans Texas, **toutes** ses commandes.
      Le filtre SQL porte donc sur le **couple** `(saison, source)`, monté par
      `unnest($ids, $sources)`. *Vérifié sur les 11 saisons : AH26 ne sort qu'en TEXAS
      (282 commandes), les dix autres en TIO ; total **341 875 lignes** contre 383 891 sans
      dédoublonnage — les 41 996 de différence sont les commandes TIO d'AH26.*
    - 🔴 **Une 15ᵉ colonne `Saison` apparaît — seulement en multi-saisons.** Sur une seule
      saison elle serait constante ; sur plusieurs, son absence rendrait le fichier ambigu
      (le même produit, coloris, taille et EAN se recommande d'une saison à l'autre, à des
      prix différents). Elle est **ajoutée en fin de ligne** pour que les 14 colonnes
      gardent exactement leur position. Deux tests verrouillent les deux formes.
    - 🔴 **La saison entre dans la clé de groupe des tailles.** Sans elle, deux saisons
      portant le même numéro de commande verraient leurs tailles réordonnées ensemble et
      leurs lignes entrelacées.
    - 🔴 **Le prix de la commande exige que TOUTES les saisons soient TIO**
      (`prixCommandeExploitableSur`, testée) : une seule saison TEXAS dans le lot rend la
      colonne incomparable d'une ligne à l'autre. Repli sur le tarif catalogue, annoncé.
    - ⚠️ **Le filtre catalogue disparaît en multi-saisons** : un `Catalog` appartient à une
      saison, proposer ceux d'une seule d'entre elles induirait en erreur.
  - 🔴 **Plafond de 150 000 lignes, et ce n'est pas arbitraire.** *Mesuré sur un classeur de
    15 colonnes : 50 000 lignes → 1,1 s / 6,5 Mo / **476 Mo de RSS** ; 150 000 → 4,3 s /
    19,4 Mo / **1,0 Go** ; 400 000 → 11,6 s / 51,8 Mo / **2,5 Go**.* Le VPS a 7,7 Go et
    héberge **aussi l'API caisse** : un pic de 2,5 Go la mettrait en danger. Toutes les
    saisons sans filtre (341 875 lignes) sont donc **tronquées**, et l'écran le dit **avant**
    le clic grâce au comptage `?count=1`. Filtrer par boutique ramène le cas réel à
    670 lignes.
  - *Validé sur la base de production : PE27 → 39 102 lignes / 80 727 pièces / 322 réfs /
    211 commandes / 165 boutiques / 1 985 185,87 € ; AH26 → 34 689 lignes / **69 925
    pièces** (le total AH26 documenté plus haut) / 343 réfs / 282 commandes / 191 boutiques.*

## Utilisateurs (`/users`, ADMIN) & Mon compte (`/account`)
- **Utilisateurs** : `User` (nom, code ≥4 chiffres, rôle, `isActive`, `screenAccess` JSON).
  Permissions **par écran** pour les USER ; un **ADMIN a toujours tout** (`screenAccess=null`).
  Sécurité réelle = l'API (403), double garde côté client.
- **Mon compte** : nom, code (4 chiffres), déconnexion. Auth : [`05-authentification.md`](05-authentification.md).

- 🔴 **Dialogues illisibles sur téléphone (corrigé).** `DialogContent` (et
  `AlertDialogContent`) n'avaient **ni hauteur maximale ni défilement** : centrés en
  `top-1/2 -translate-y-1/2`, ils débordaient en haut **et** en bas dès que leur contenu
  dépassait l'écran, sans pouvoir défiler — le bas devenait inatteignable. C'est ce qui
  rendait les **accès aux écrans** inutilisables sur mobile (23 cases réparties en groupes).
  - Correctif dans les **composants de base**, donc valable pour tous les dialogues :
    `max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain`.
  - ⚠️ `dvh` et non `vh` : sur mobile la barre d'adresse mange une partie du `vh`, et le
    bas du dialogue restait coupé.
  - Les boutons **Créer le compte** / **Enregistrer** sont **collés en bas**
    (`sticky bottom-0`) : sans cela il fallait dérouler toute la liste des écrans pour
    valider. Les deux dialogues passent aussi en `sm:max-w-lg`, la grille d'écrans à deux
    colonnes étouffant dans la largeur par défaut.
  - Sans effet de bord sur les menus : `Select` et `Popover` s'affichent dans un **portail**,
    ils ne sont donc pas rognés par le nouveau `overflow`. La table des utilisateurs, elle,
    défile déjà horizontalement (le composant `Table` embarque son propre conteneur).

## Centre d'aide (`/aide`)
- **Rôle** : documentation **utilisateur** in-app (recherche + thématiques + sous-thèmes),
  accessible à **tous** les connectés (comme `/account`, hors permissions d'écran). Contenu
  dérivé de ce guide, en version grand public. Fichier `src/app/(app)/aide/page.tsx`.
- **Source unique du contenu** : `src/app/(app)/aide/content.ts` (`HELP_THEMES`). Une fiche
  (`HelpArticle`) porte un `screen` = le href de l'écran concerné, **jamais** un libellé
  recopié : déplacer une entrée de menu met l'aide à jour toute seule (`menuPath`).
  - `sections` disent *à quoi ça sert* et *ce qu'il faut savoir* ; `etapes` (optionnel) dit
    *quoi cliquer*, dans l'ordre, et s'affiche numéroté avant les sections. ⚠️ Ne pas
    remplir `etapes` en reformulant les sections — une liste numérotée qui paraphrase
    n'apporte rien.
- **Rendu partagé** : `src/components/aide/article-body.tsx` (`CorpsFiche`, `Etapes`,
  `RichLine`, `whereLabel`). Le centre d'aide, le tutoriel et la bulle « ? » s'en servent
  tous les trois — une fiche corrigée l'est partout.
- 🔴 **Recherche par PHRASE** (07/12/2026, Quentin : « je me perds, impossible de m'y
  retrouver sans toi »). Avant, **chaque mot tapé devait figurer tel quel** (accents compris) :
  « où je vois les chemises fabriquées » ne trouvait rien. Moteur pur et testé
  `src/lib/aide-recherche.ts`, index des fiches `src/lib/aide-recherche-fiches.ts` :
  accents/majuscules ignorés → **petits mots écartés** (je, où, les, comment, voir…) →
  **racine** de chaque mot (fabriquées → fabriqu) → **synonymes métier** (fabriqué ≈
  production ≈ usine ≈ fournisseur ; boutique ≈ client ≈ magasin…) → **classement** (titre 6,
  menu 5, mots-clés 3, texte 1 ; mot exact ×1,5 ; une fiche doit contenir au moins la moitié
  des mots utiles). La 1re réponse s'ouvre d'office ; chaque fiche a un bouton **« Ouvrir
  l'écran »** (seulement si la personne y a accès). `/aide?q=…` arrive recherche remplie.
  - **Enrichir quand une recherche réelle échoue** : ajouter le mot à une famille de
    `SYNONYMS` (ou aux `keywords` de la fiche), et la phrase au test « des phrases trouvent
    le bon écran » de `aide-recherche.test.ts`.

## Tutoriel (`/aide/tutoriel`)
- **Rôle** : le **parcours** complet, en une page qui se lit de haut en bas — de la saison
  qui commence au fichier envoyé à l'usine. Le centre d'aide répond à « une question sur cet
  écran » ; le tutoriel répond à « je découvre l'outil, par où je commence ».
- **Source** : le thème `tutoriel` de `content.ts`, lu via `fichesDuTutoriel()`. Chaque étape
  renvoie vers son écran (`screen`) pour la faire en vrai au fur et à mesure.
- Accessible à **tous** les connectés (préfixe `/aide`, hors permissions d'écran). Dans le
  centre d'aide, la tuile « Tutoriel » est un **lien** vers cette page, pas un accordéon.

## Bulle « ? » (sur tous les écrans)
- **Rôle** : ouvrir l'aide de l'écran **où l'on se trouve**, dans un panneau latéral, sans
  quitter son travail. Bouton rond en bas à droite, `src/components/aide/bulle-aide.tsx`.
- **Montée une seule fois** dans `src/app/(app)/layout.tsx` → présente sur tous les écrans,
  **y compris ceux qui n'existent pas encore**. Masquée sur `/aide` (on y est déjà).
- **Champ « Tu cherches autre chose ? »** en haut du panneau : la même recherche par phrase,
  5 réponses qui mènent **directement à l'écran** (ou au centre d'aide si l'écran n'est pas
  ouvert à la personne). Pour retrouver un écran depuis n'importe où.
- **Rattachement** : `fichesPourChemin()` (`src/lib/aide-ecran.ts`, testé). 🔴 Seul le
  rattachement **le plus spécifique** est retenu — sur `/import/receptions`, les fiches de la
  correction de réception gagnent contre celles de `/import`, sinon l'aide du parent noierait
  celle de l'écran affiché. Un écran peut avoir plusieurs fiches (la répartition en a neuf) :
  toutes sont affichées.
- ⚠️ **`aide-ecran.test.ts` verrouille la couverture** : le test échoue si un écran de
  `APP_SCREENS` n'a aucune fiche. Ajouter un écran sans fiche casse donc le build — c'est
  voulu, une bulle muette est pire que pas de bulle.
- **L'ouverture est dérivée du chemin**, pas un booléen : le composant mémorise l'écran pour
  lequel le panneau a été ouvert (`ouvertPour === pathname`). Changer d'écran le referme donc
  tout seul — la disposition de l'application n'étant pas remontée d'une page à l'autre, un
  panneau resté ouvert parlerait de l'écran précédent.
