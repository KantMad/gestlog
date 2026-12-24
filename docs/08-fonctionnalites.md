# 08 — Tour des fonctionnalités (écrans)

Toutes les pages sont sous `src/app/(app)/<nom>/page.tsx`, leurs API sous
`src/app/api/<nom>/`. La plupart filtrent par **saison active** (sélecteur topbar). Les accès
sont gérés par écran (cf. [`05-authentification.md`](05-authentification.md)).

| Écran (href) | Rôle métier | API principales |
|---|---|---|
| **`/dashboard`** | Tableau de bord : KPIs et vue d'ensemble. | `/api/statistics/*` |
| **`/import`** | Import **manuel** de fichiers : commandes clients **Texas**, commandes fournisseurs, réceptions, stock. (L'import manuel des commandes clients **TIO** a été retiré — TIO arrive par la synchro n8n.) | `/api/import/{texas-orders,supplier-orders,receptions,stock}` |
| **`/product-info`** | Référentiel produit : EANs, types de tailles, références fournisseurs. | `/api/product-info/{eans,size-types,supplier-refs}` |
| **`/comparison`** | Comparaison (commandé/livré/stock selon contexte). | `/api/comparison` |
| **`/reassort`** | **Commandes client** (réassort) : lignes, annulation. Saison **Réassort** dédiée. | `/api/reassort`, `/api/reassort/{lines,cancel}` |
| **`/samples`** | **Échantillons** : pièces prélevées sur une réception pour le contrôle qualité (retirées du disponible à la répartition). | `/api/samples` |
| **`/allocation`** | **Répartition** : sessions de simulation → validation (qui reçoit quoi). Base **Réception** (habituelle) ou **Production prévue** (fichier des quantités produites → répartition « Prévisionnel », reprise ensuite sur la réception avec les écarts en plus / en moins, cf. [`10`](10-guide-ecrans.md)). Détail d'une session : `/allocation/sessions/[sessionId]`. | `/api/allocation/{simulate,validate,sessions,production}` |
| **`/deliveries`** | **Préparation** des livraisons : génération, résolution EAN, déclenche l'envoi caisse à l'expédition. | `/api/deliveries`, `/api/deliveries/[id]`, `/api/deliveries/generate` |
| **`/depot`** | **Vue dépôt** : BL/Factures importés (FTP), récap des livraisons. | `/api/depot/deliveries` |
| **`/shipments`** | **Livraisons** : groupes d'expédition, lignes, génération **PDF**. | `/api/shipments`, `/api/shipments/{lines,pdf}`, `/api/shipment-groups` |
| **`/recap`** | **Récap clients** (vue globale + détail par client `/recap/[clientId]`). | `/api/recap` |
| **`/configuration`** | Paramétrage : clients, saisons clients, réglages. | `/api/{clients,client-seasons,seasons,suppliers,catalogs}` |
| **`/statistics`** | Statistiques détaillées (graphes, par saison). | `/api/statistics/{charts,season}` |
| **`/season-comparison`** | Comparaison **saisons / catalogues**. | `/api/statistics/season-comparison` |
| **`/client-comparison`** | Comparaison **clients**. | `/api/statistics/client-comparison` |
| **`/repartition`** | **Répartition magasin** : export du split d'une commande client **Texas (StatGen) ou TIO** en **1 onglet xlsx par fournisseur**, mis en forme (ville colorée par magasin) (grille via `Product.sizeScale`, ville via `Client.deliveryCity`). Aussi dans **Exports** (carte « Récap fournisseurs — commandes clients Texas ») : **zip d'un fichier par fournisseur** nommé « Aretex repart mag W26.xlsx », avec **tri des boutiques** (Country Classic cochées d'office). | `/api/repartition` |
| **`/texas-creation`** | **Création produits Texas** : génère les trames d'import Texas Win (produits PFTarif + descriptions ComplémentsPF) depuis l'export de la Google Sheet collection ; codes Texas déduits des produits déjà créés. | `/api/texas-creation/{contexte,referentiels,regles}` |
| **`/btoc`** | Module **BtoC** (WooCommerce + VIP). Voir [`07`](07-btoc-brevo.md). | `/api/btoc/*` |
| **`/users`** | **(ADMIN)** Gestion des utilisateurs et de leurs accès écran. | `/api/users`, `/api/users/[userId]` |
| **`/account`** | **Mon compte** : changer nom/code, se déconnecter. Accessible à tous. | `/api/account` |

## Notions transverses

- **Répartition magasin — dispositions d'export** : l'export Texas « StatGen » a la même
  disposition que le format « court » TIO, sans colonne Ville. L'export TIO existe en
  format **« court »** (réf en col 1 « Fiche produit fini », ~38 col) et **« long »** (mêmes
  en-têtes + bloc répété en fin de ligne, réf aussi en col 41, ~45 col). `src/lib/repartition.ts`
  résout les colonnes **par NOM d'en-tête** (`resolveColumns`, repli sur positions par défaut)
  → les deux marchent. Les colonnes de quantité sont `Q. 1`…`Q. 16` (s'arrêtent à `Total CA`).
  Si « Aucune ligne détectée » : vérifier que les en-têtes attendus sont présents.
- **Répartition (`/allocation`) — filtre fournisseur** : sélectionner un/des fournisseur(s)
  restreint le **disponible** (réceptions de ce fournisseur) **ET la demande** (produits
  qu'il a commandés ou livrés). Le périmètre fournisseur→produits vient de `SupplierOrderLine`
  + `ReceptionLine` ; il faut donc que la **commande fournisseur (et/ou la réception) soit
  importée dans la même saison** que les commandes clients. Sinon : 0 produit pour ce
  fournisseur. (`src/app/api/allocation/simulate/route.ts`, `supplierProductFilter`.)
- **Répartition — règle « à rang égal, on égalise le % de coupe »** : sous pénurie, la
  répartition se fait **pièce par pièce** (`engine.ts`, Step 1) : à chaque tour on sert la
  boutique la **plus coupée en relatif** (déficit = 1 − servi/commandé sur ce produit+couleur),
  départage par **rang** puis **rotation**, dans la taille où il lui manque le plus. Deux
  boutiques de même rang convergent vers le **même pourcentage** de coupe, quelle que soit la
  taille de leur commande. Remplace l'ancien **pro-rata par taille + rattrapage d'arrondis**,
  qui donnait des % très inégaux selon le mix de tailles (-6 % à -17 % observés).
- **Répartition — le raccourci « stock suffisant » se juge PAR TAILLE** : ⚠️ bug historique —
  `engine.ts` comparait les **totaux** (`totalAvailable >= totalDemand`) pour servir tout le
  monde en plein. Un **surplus sur une taille masquait le manque d'une autre** : cas réel
  CCAH26_PU02/811, reçu **144** ≥ demandé **142**, mais **M à 31 pour 32 demandés** → on
  allouait une 32ᵉ pièce de M **inexistante**, et le `-1` n'apparaissait sur aucune boutique
  (toutes à « — », alloué = commandé). La condition est désormais **`enoughEverySize`** :
  chaque taille demandée doit être couverte, sinon on passe par la répartition pièce par
  pièce (qui respecte le disponible **par taille**). Testé.
- **Répartition — on ne transforme JAMAIS une taille en une autre** : ⚠️ bug historique —
  pour supprimer un **trou de taille** (règle 1), `enforceNoSizeGaps` déplaçait 1 pièce d'une
  **taille extrême** de la boutique vers la taille manquante. Le **total** de la boutique était
  conservé, mais la pièce **changeait de taille** : on promettait un M qui n'existait pas
  physiquement. *Cas réel AH26 `CCAH26_PU19/205` : **1 seul M reçu, 2 alloués**.* Le comblage
  n'est désormais autorisé que si la taille manquante a du **stock libre**. **Trou incomblable**
  (aucune pièce de cette taille n'existe) → on retire le **plus petit des deux blocs** qui
  l'entourent : l'allocation redevient contiguë et les pièces retirées **retournent au stock
  libre**. La fonction renvoie ses `moves` et ses `released`, que le moteur répercute sur
  `remainingBySize`. Testé (jamais plus que le reçu **par taille**, aucun trou résiduel, aucune
  pièce inventée).
  - **Mesuré sur AH26** (moteur réel, 8 364 demandes) : alloué **7 541 → 7 494**, **trous de
    taille fautifs 46 → 0**, dépassements 0. Les ~47 pièces libérées ne sont **pas perdues** :
    elles rejoignent le reliquat de la **même** simulation (1 727 → 1 774) et deviennent
    **plaçables à la main** via « Répartir surplus » (part distribuable **7 → 57**).
  - ⚠️ **Définir un trou « fautif »** : uniquement quand la boutique **avait commandé** la
    taille. Une **commande** qui saute des tailles (ex. `{M:1, XL:1}` sans L) n'est pas un trou
    créé par le moteur — l'ignorer fait surcompter (57 « trous » au lieu de 46 sur AH26).
- **Répartition — invariant « alloué ≤ commande »** : ⚠️ bug historique — le pro-rata
  n'était pas plafonné à la quantité commandée. Dès qu'une **taille** était sur-livrée alors
  que le produit était globalement en manque, les boutiques étaient servies **au-dessus de leur
  commande**, sans action utilisateur (cas réel CCAH26_PU02/005 : XL 53 demandé / 56 reçu,
  3XL 10/11 → +4 pièces distribuées d'office). Le moteur ne dépasse plus jamais la commande ;
  le reliquat d'une taille excédentaire reste **non alloué** → « Répartir surplus ». Testé.
- **Répartition — invariant « alloué ≤ reçu »** : sous pénurie, les **caps de réduction**
  (`maxReductionLine`) ne peuvent restaurer des pièces que dans le **disponible restant** de la
  taille (`remainingBySize` dans `engine.ts`). Sinon le moteur allouait des pièces *fantômes*
  pour tenir le plafond même sans réception (ex. 0 reçu → 50 % alloué). Corrigé + testé
  (`src/lib/allocation/engine.test.ts`).
- **Répartition — recalcul après correction d'une réception** : la simulation lit les
  réceptions **en direct** (`receivedByProduct` construit depuis `SupplierReception.lines`).
  Corriger une réception (cf. éditeur) puis **Relancer** la simulation recompute la
  répartition à partir des nouvelles quantités reçues. ⚠️ Une session déjà **validée** est un
  instantané : il faut re-simuler puis re-valider pour la mettre à jour.
- **Échantillons « shipment sample » (`/samples`)** : pièces mises de côté pour le contrôle
  qualité du siège. **Jamais livrées** → **retirées du DISPONIBLE** à la répartition
  (`simulate` soustrait `sampledByProduct` de `available`, par produit ET par taille).
  - **La réception n'est JAMAIS modifiée** : elle reste le fait physique (ce que le
    fournisseur a livré) → la Comparaison commande/réception et « Reçu fourn. » ne sont pas
    faussés. L'écran de répartition affiche « dont N éch. » sous le reçu pour expliquer
    l'écart entre reçu et allouable.
  - **Rattachés à une réception précise** (traçabilité + cascade si la réception est
    supprimée/réimportée). On ne peut prélever **que du réellement reçu** : l'API refuse une
    quantité > reçu sur cette taille, et l'écran ne propose que les tailles reçues.
  - **Deux points d'entrée** : choisir une **réception** (on prélève sur une livraison
    physique → point de départ naturel) affiche **tous ses produits** ; taper une **référence**
    affiche ses coloris **toutes réceptions confondues**. Les deux se combinent (référence =
    filtre à l'intérieur d'une réception).
  - **Saisie EN GRILLE** (`POST /api/samples/bulk`) : on tape une **référence** → toutes ses
    **couleurs × tailles reçues** s'affichent en tableau, une case par taille (avec la quantité
    reçue en dessous comme plafond), et **un seul enregistrement** pour toute la grille. Le
    formulaire ligne à ligne d'origine était inutilisable : plusieurs **dizaines** de pièces à
    prélever = autant d'allers-retours dans 3 listes déroulantes. *Cas réel* `AMPOML_C012` :
    7 coloris × 7 tailles = **49 cases** en une saisie. Seules les cellules **modifiées** sont
    envoyées (delta) ; chaque item reste validé contre le reçu côté serveur.
  - **Où prélever ?** Chaque case affiche `/reçu` (plafond sur CETTE réception) puis **deux
    excédents**, calculés par produit+taille sur TOUTE la saison : **vs commandes boutiques**
    (`reçu total − demande clients` — le vrai « libre », en vert si positif) et **vs commande
    fournisseur** (sur-livraison, en gris). Un excédent client positif = prélèvement sans
    pénaliser personne.
  - **Voir qui détient déjà les pièces** (`GET /api/samples/allocations?seasonId=&productId=`) :
    chaque ligne de la grille se **déplie** sur le détail par **boutique × taille** de la
    dernière répartition validée — pour choisir où prélever **avant** de saisir, sans attendre
    l'alerte de conflit. Chargé **à la demande** (une requête par produit déplié, mise en cache
    côté écran) : le renvoyer pour toute la saison serait inutilement lourd.
  - **Repérer les AJOUTS** : dans le détail, une case dont l'alloué **dépasse la commande** de
    la boutique (surplus réparti) est **surlignée en vert avec `+N`**, la boutique porte un badge
    du total de ses ajouts, et un résumé annonce le total pour le produit. Ce sont les pièces
    que la boutique n'avait **pas demandées** → les prélever là est le moins pénalisant.
    *Mesuré sur AH26* : **399 pièces** au-delà des commandes réparties chez **43 boutiques**.
  - **Mettre de côté une pièce déjà attribuée = UN SEUL mouvement** (`POST /api/samples/pull`,
    atomique) : dans le détail déplié, on saisit sous une quantité combien **reprendre à cette
    boutique sur cette taille**, puis « Mettre de côté (échantillon) ». Ce geste, indissociable :
    1. **réduit l'allocation** de la boutique (`reducedBySize` / `status` recalculés, avec le
       **seuil min de livraison** : 0 → `ANNULE`, sous le seuil → `EN_ATTENTE`) ;
    2. **crée/incrémente le ShipmentSample** correspondant → la pièce apparaît dans la liste
       « Pièces mises de côté » **et** est retirée du **disponible** fournisseur (cf. `simulate`).
    - Rattaché à la **réception du détail affiché** (`row.receptionId`) ; plafonné au **reçu de
      cette réception** sur la taille. Validation **tout-ou-rien** : un pick invalide annule le
      lot entier (jamais d'allocation réduite sans échantillon créé, ni l'inverse).
    - La **réception physique** (`ReceptionLine`) n'est **pas** modifiée (fait fournisseur) ;
      une **trace** est ajoutée aux notes de la/les session(s) touchée(s).
  - **Impact sur une répartition DÉJÀ VALIDÉE** (`POST /api/samples/impact` avant
    l'enregistrement) : si `prélèvements + alloué > reçu` pour un produit+taille, les pièces
    manquantes doivent être **reprises aux boutiques**. L'écran liste alors les boutiques
    concernées avec leurs quantités et **l'utilisateur choisit chez qui reprendre** (pré-rempli
    en commençant par les mieux servies) ; **rien n'est enregistré tant qu'il n'a pas
    confirmé**, et le total repris doit correspondre exactement au besoin.
    - ⚠️ **Session retenue = la plus récente CONTENANT CE PRODUIT**, et non « la dernière de
      la saison ». Les sessions couvrent des **périmètres différents** (une par lot/fournisseur) :
      *cas réel AH26* — les sessions du 18/07 couvrent 45 produits `THR*`, celles du 17/07 les
      61 `CCAH26_*`. En ne regardant que la dernière, les `CCAH26_*` étaient annoncés « aucune
      répartition » **et leurs conflits n'étaient pas détectés** (on prélevait des pièces déjà
      attribuées, sans alerte). Vaut pour `/impact` **et** `/allocations`.
    - `/bulk` applique les retraits : `allocatedBySize` mis à jour, `reducedBySize`,
      `reductionReason` et `status` **recalculés**, et une **trace** est ajoutée aux `notes` de
      la session (un instantané validé ne doit jamais être modifié silencieusement).
    - ⚠️ Si des **livraisons ont déjà été générées** depuis cette session, elles ne sont **pas**
      mises à jour — reprendre des pièces après préparation désynchronise l'aval (caisse).
  - Un prélèvement retiré rend les pièces **immédiatement disponibles** (il faut relancer la
    simulation). `quantity: 0` = suppression (dans `/bulk` comme en POST simple).
  - **Accès** : écran `/samples`, mais l'API accepte aussi le droit `/allocation` (celui qui
    répartit doit voir ce qui est retiré du disponible).
- **Répartition — ordre d'affichage** : **boutiques ET produits par ordre ALPHABÉTIQUE**, dans
  les deux vues (groupes *et* lignes à l'intérieur d'un groupe), ainsi que dans le **détail d'une
  session validée**. Remplace l'ancien tri « par impact » (% de coupe décroissant) des groupes
  boutique : on retrouve une boutique là où on l'attend plutôt qu'à une place qui change à chaque
  simulation. Comparaison `localeCompare("fr", { sensitivity: "base", numeric: true })` →
  insensible casse/accents et « 10 » après « 9 ».
- **Répartition — vue « par produit »** : l'en-tête de chaque produit affiche **Cmd. clients**
  (demande), **Reçu fourn.** (réceptions), **Écart** (= **Reçu − Commande** : négatif = manque,
  positif = surplus) et **Alloué**. Les lignes boutique affichent l'écart **avec %**.
  `receivedByProduct` vient de la réponse `simulate`.
- **Répartition — sessions validées et leur détail** : « Valider » crée une `AllocationSession`
  (`status=VALIDATED`) + une `AllocationLine` par ligne (boutique × produit) avec les quantités
  commandées / allouées / retirées. C'est **persisté en base** (à ne pas confondre avec la
  simulation, qui vit en `sessionStorage`). Le bouton **Historique** liste les sessions de la
  saison **avec le(s) fournisseur(s) concerné(s)** (déduits des produits répartis via les
  commandes fournisseur de la saison — une requête unique pour toutes les sessions) ; chaque
  carte ouvre **`/allocation/sessions/[sessionId]`** (totaux, recherche
  boutique/référence/couleur, bascule **par boutique / par produit** avec sous-totaux par
  groupe — même logique que l'écran Répartition —, détail taille par taille, ajustements
  manuels marqués).
  - **Accès** : les sessions sont rattachées à la **saison**, pas à l'utilisateur — tout le monde
    voit celles de tout le monde. Le middleware mappe `/allocation/*` **et** `/api/allocation/*`
    sur l'écran **Répartition** (`screenForPath` matche par préfixe → la sous-route est protégée
    sans rien déclarer).
  - **Export EAN — mêmes règles en simulation et sur une session validée** : mêmes colonnes
    (boutique, code, référence, couleur, taille, EAN, quantité), lignes `ANNULE` et quantités
    ≤ 0 exclues, EAN absent → `MANQUANT_<réf>_<couleur>_<taille>`, et **même périmètre
    d'export** : **fournisseur** + **boutique** (multi-sélection, vide = tout).
    - Sur l'écran de simulation, ce périmètre est un bloc **distinct** de celui de la
      *validation* (fournisseurs + catalogues) : les deux actions ne se filtrent pas pareil,
      les mélanger ferait valider un périmètre qu'on croyait n'exporter que. ⚠️ Ne **jamais** utiliser
    les filtres de la *simulation* pour restreindre un export : la route `simulate` filtre la
    **demande** (`clientId in [...]`) → simuler sur 3 boutiques répartit le stock entre 3
    boutiques seulement et fausse les quantités. Sur une session **validée** (instantané figé),
    filtrer à l'export est sans risque. `GET /api/allocation/sessions/[sessionId]` renvoie donc
    aussi `eansByProduct`, `supplierIdsByProduct` et `suppliers`.
  - **Reprendre une session validée pour la modifier** (bouton « Reprendre pour modifier »
    sur la page de détail) : dépose `{seasonId, rows}` en `sessionStorage`
    (`gestlog:allocation:reopen`) et renvoie sur `/allocation`, qui **bascule sur la saison
    de la session** puis **rejoue l'alloué** via le même chemin que l'import de fichier
    (`applyImportedAllocation`, aucun recalcul). L'utilisateur réajuste puis **revalide** →
    la session **d'origine est MISE À JOUR EN PLACE** (lignes remplacées, `sessionDate`
    rafraîchie), **pas de doublon**. Le handoff porte `sessionId`, transmis à `validate` comme
    `sourceSessionId` ; une simulation lancée à la main / un fichier importé (sans
    `sourceSessionId`) créent, eux, une **nouvelle** session. ⚠️ Ne pas reprendre une
    répartition dont des **livraisons ont déjà été générées** : l'aval (Préparation → caisse)
    serait désynchronisé.
  - La session validée alimente ensuite la **Préparation** (`generateDeliveries` part de
    l'`allocationSessionId`), le récap client, les stats et le détail d'une commande.
- **Répartition — persistance de la simulation** : les résultats + filtres sont conservés en
  `sessionStorage` (`gestlog:allocation:sim:v1`) → en changeant de page puis en revenant, la
  simulation (y compris ajustements manuels) est **restaurée** sans relancer. Vidée à la
  validation et au **changement de saison** (données d'une autre saison).
- **Répartition — reprise d'un fichier EAN** (bouton « Importer une répartition ») : rejoue une
  répartition à partir de son **fichier EAN exporté** (colonnes `Code boutique`, `Référence`,
  `Couleur`, `Taille`, `Quantité` — repérées **par nom**, ordre libre). Sert de filet quand la
  simulation a été perdue (rafraîchissement, session expirée) alors que le fichier avait été
  exporté. **Le fichier fait autorité : aucun recalcul** (`applyImportedAllocation`, pur +
  testé). L'alloué vient du fichier ; le **commandé** est relu en base pour recomputer écarts /
  statuts / totaux → la réponse a la **même forme** qu'une simulation (l'écran ne fait aucune
  différence). Boutique résolue par **code**, produit par **référence + couleur** (avec repli
  couleur zéro-paddée `0`→`000` et équivalences). ⚠️ Les **filtres de l'écran ne sont pas
  appliqués** en mode import (ils écarteraient des lignes du fichier). Lignes du fichier sans
  commande correspondante → **ignorées + averties** (jamais inventées). Passe par
  `/api/allocation/simulate` avec `importedAllocation` (borné à 50 000 lignes).
  - ⚠️ **Le résultat ne contient QUE les (boutique, produit) du fichier** : `restrictDemandsToImported`
    filtre les demandes de la saison aux couples présents dans le fichier et agrège les commandes
    multiples d'une même boutique pour un même produit. Sans ce filtre, **toutes** les commandes
    de la saison ressortaient (cas réel AH26 : **8353 lignes** affichées au lieu des **262** du
    fichier, les produits hors fichier apparaissant à 0 alloué avec un écart complet). Pur + testé
    (`imported.test.ts`).
  - La reprise **reproduit exactement** la répartition sauvegardée (mêmes boutiques, mêmes
    produits) — elle ne réintroduit **pas** d'autres produits de la saison/du fournisseur, même
    reçus depuis. Les `importWarnings` (boutiques/produits inconnus du fichier) sont **renvoyés**
    dans `warnings`.
  - **Ajouter un produit reçu (explicite)** : un produit **reçu après** la répartition (ex. ligne
    **ajoutée en corrigeant une réception**) ne réapparaît **pas** tout seul — l'utilisateur le
    **cherche** dans un **champ de recherche à suggestions** (datalist « + Ajouter un produit
    reçu », affiché en reprise). Le moteur
    renvoie `addableProducts` (produits **reçus + demandés + même(s) fournisseur(s)** que la
    répartition, absents du fichier) ; le choix est passé en `addProductIds` → simulate rejoue le
    fichier **et** répartit normalement ces produits, fusionnés au résultat (résumé/impacts
    recalculés en cohérence). À la validation ils sont enregistrés dans la session. ⚠️ L'ajout
    **relance** la répartition (les ajustements manuels faits depuis la reprise sont perdus →
    confirmation demandée si `manualEdits > 0`).
- **Répartition — la demande affichée est le RESTE À LIVRER** : la commande d'une boutique est
  diminuée de ce qui lui a **déjà été livré** dans les répartitions validées
  (`AllocationLine` par **boutique + produit + taille**, session `VALIDATED`). Une ligne
  entièrement livrée **disparaît** de la répartition.
  *Exemple : 3 polos L commandés · 1 livré sur la 1ʳᵉ réception → il en reste **2** à répartir,
  à faire correspondre aux 2 pièces de la 2ᵉ réception → commande complète.* Sans cette
  déduction, la boutique réapparaissait avec sa commande **entière** (3) face au stock restant
  (2) : écart faux et boutique « coupée » à tort alors qu'elle est servie.
  - Le « pot » du déjà-livré est **consommé au fil des lignes** : une boutique ayant plusieurs
    commandes du même produit voit le déjà-livré s'imputer sur ses lignes dans l'ordre.
  - Symétrique de la déduction côté **stock** (ci-dessous) : on retire les pièces **des deux
    côtés** — de l'offre ET de la demande — sans quoi les deux ne se correspondent plus.
  - *Mesuré sur AH26 : commande brute **69 925 → reste à livrer 56 509** (13 416 déjà livrées),
    **854 lignes soldées** retirées ; 762 lignes servies en plein.*
- **Répartition — le stock déjà VALIDÉ n'est plus redistribuable** : le disponible vaut
  `reçu − échantillons − déjà réparti dans les sessions VALIDATED de la saison`
  (`AllocationLine.allocatedBySize`, agrégé par produit/taille, jamais négatif). Motif : à
  l'import d'une **2ᵉ réception** d'un fournisseur, les pièces de la 1ʳᵉ **déjà réparties et
  validées** étaient de nouveau proposées. En **reprise**, la session rejouée est **exclue**
  (`excludeSessionId`) — sans quoi elle se déduirait elle-même et son propre stock paraîtrait
  consommé. `simulate` renvoie `availableByProduct` **et** `allocatedElsewhereByProduct` :
  l'écran plafonne dessus les **ajustements manuels** et le **surplus** (les plafonner sur le
  reçu permettrait de réattribuer des pièces engagées).
- **Répartition — périmètre de validation** (fournisseurs **et** catalogues, multi-sélection) :
  la simulation est **toujours calculée sur toute la demande** (la restreindre fausserait les
  coupes : le stock reçu serait réparti sur un sous-ensemble de boutiques), mais on ne **valide**
  que les fournisseurs / catalogues choisis — utile quand une réception fournisseur couvre
  plusieurs catalogues. Vide = tout.
  - Données nécessaires renvoyées par `simulate` : `supplierIdsByProduct` (un produit peut venir
    de **plusieurs** fournisseurs → tableau) et `catalogIdByOrder` (`null` hors catalogue).
  - Filtre appliqué **côté écran** (`linesToValidate`) : `/api/allocation/validate` reçoit
    simplement la liste de lignes à enregistrer — l'endpoint est inchangé.
  - Une commande **sans catalogue** (réassort, ou jumelle TIO introuvable — cf. section
    double-source) est **exclue dès qu'un catalogue est filtré**.
  - **Validation partielle** : les lignes non validées **restent à l'écran** (et le périmètre est
    réinitialisé) pour enchaîner sur un autre fournisseur / catalogue. Si tout a été validé,
    la simulation est vidée comme avant.
- **Répartition — filtre réception** : bouton 3 états *Tout / Réceptionné / Non réceptionné*
  (comme Comparaison) filtrant les produits selon `reçu > 0`, dans les deux vues (par produit /
  par boutique).
- **Répartition — bouton « Répartir surplus »** : logique **pure et testée** dans
  `src/lib/allocation/surplus.ts` (`distributeSurplus`) + `surplus.test.ts` ; la page ne fait
  que brancher l'état. Objectif : **minimiser l'écart entre les pourcentages d'écart** des
  boutiques. L'écart se mesure **au niveau de la ligne** (produit+couleur, en pièces totales) —
  c'est ce qu'affiche la colonne « Écart ». Deux phases :
  1. **Combler les écarts** : pièce par pièce, à la boutique **la plus coupée en relatif**
     (rang pour départager), jusqu'à ramener chacune à sa commande → les % convergent.
  2. **Au-delà des commandes** — **UNIQUEMENT si plus aucune boutique n'a d'écart**.
     Sinon le reliquat **reste en stock** (servir une commande déjà complète pendant qu'une
     autre est à -11 % n'a pas de sens). **Même logique que la phase 1** : pièce par pièce, à
     la boutique au **taux de service le plus bas** (alloué/commandé), rang pour départager.
     - ⚠️ **Ne pas revenir à un prorata par taille** : il ne distribuait en réalité **jamais
       rien**. La part était arrondie à l'entier **inférieur**, or le surplus d'une taille
       (1 à 3 pièces) est toujours minuscule devant le total commandé sur cette taille
       (13 à 31) → `floor(3 × 2/13) = 0`, **toutes** les parts tombaient à 0. 100 % du surplus
       basculait donc dans le départage, qui servait **dans l'ordre du rang** : avec 3 pièces
       et 5 boutiques, seules les 3 premières étaient atteintes — **les mêmes à chaque taille**,
       donc ça s'empilait. *Cas réel CCAH26_CH07/752* (109 commandées / 117 reçues) :
       **+22 % / +9 % / +6 % / 0 % / 0 %**, la **plus petite** commande raflant le plus de
       pièces — l'inverse exact de l'objectif. Après correction : +11 % / +6 % / +6 % / +10 %
       / +6 %, les 9 pièces toujours toutes placées. Couvert par `surplus.test.ts`.
  - **Exceptions de taille par boutique** (`Client.surplusExcludedSizes`, CSV — réglage
    **GLOBAL**, pas par saison ; colonne « Tailles hors surplus » de l'écran Configuration,
    `PATCH /api/clients/[id]`) : une boutique peut être exclue du surplus sur certaines tailles
    (« Roubaix ne prend jamais de 4XL en trop »). Deux garde-fous **indispensables** :
    - l'exception ne bloque que le surplus **au-delà de la quantité commandée** : si la boutique
      a commandé 2 × 4XL et n'en a reçu qu'1, la phase 1 lui rend bien le 2e — on ne prive jamais
      une boutique de ce qu'elle a commandé ;
    - l'exception est **levée si aucune AUTRE boutique n'a commandé cette taille** — sinon les
      pièces resteraient bloquées en stock alors qu'un magasin peut les vendre.

    Le calcul se fait **côté écran** → `simulate` renvoie `excludedSizesByClient`.
  - ⚠️ **Contrainte exacte** : une pièce ne peut aller que sur une taille que la boutique a
    **commandée** (`original[size] > 0`) — mais elle **peut dépasser la quantité commandée sur
    cette taille**. C'est indispensable : *cas réel CCAH26_PU02/005*, le manque est sur M/L et
    le surplus sur XL/3XL, or toutes les boutiques ont déjà leur XL complet. Exiger
    `alloc[size] < original[size]` bloquait tout (« tailles déjà complètes ») alors qu'un XL de
    plus fait bien passer une boutique coupée de **-11 % à -6 %**.
  - Jamais plus que le reçu d'une taille. Action **client-side** (lignes marquées ajustées),
    incluse à la validation.
- **Répartition — ajout manuel du surplus** : la saisie d'une cellule n'est plus plafonnée à la
  commande mais à **quantité actuelle + reliquat reçu non alloué** sur cette taille
  (`remainingByProduct`, recalculé à chaque changement des lignes). On peut donc **ajouter** du
  surplus à la main comme on retire — sans jamais allouer plus que le reçu.
- **Répartition — lecture des écarts (vue par produit)** : pied de tableau avec, **par taille**,
  `Cmd. clients` / `Reçu fourn.` / `Écart` (rouge = manque, vert = sur-livré) → identifie
  immédiatement la taille en cause. Les **ajouts** (alloué > commandé) s'affichent en **vert avec
  un `+`** et la commande rappelée en dessous (avant, seules les réductions étaient marquées).
- **Répartition — export « EAN / quantité »** : bouton *Export EAN* → xlsx avec colonnes
  Boutique, Code boutique, Référence, Couleur, Libellé couleur, Taille, **EAN**, Quantité (une
  ligne par boutique × produit/couleur × taille allouée, quantités hand-éditées incluses).
  Les EAN viennent de `ProductSizeEan` (`eansByProduct` dans la réponse `simulate`) ; une taille
  sans EAN sort en `MANQUANT_…` avec un avertissement. L'export xlsx classique reste dispo.
- **Répartition — « Export par boutique »** (18/12/2026) : sur l'écran de simulation
  (ajustements manuels compris) et sur le détail d'une répartition enregistrée (Historique), xlsx avec un onglet **Récapitulatif** (boutique, code, nb
  références × couleurs, pièces, total) puis **un onglet par boutique** : une ligne par
  référence × couleur, **tailles en colonnes** (celles réparties à la boutique, ordre
  d'habillage via `sizeRank`), colonne Total et ligne TOTAL. Pas d'EAN (c'est le rôle de
  l'Export EAN). Écrit en `aoa_to_sheet` : avec des objets, les clés numériques (« 38 »)
  passeraient devant Référence. Lignes ANNULE et à zéro exclues ; périmètre d'export appliqué. Calcul côté écran
  sur les lignes de la session : `src/lib/allocation/by-store.ts` (+ tests), noms d'onglet via
  `safeSheetName`.
- **Répartition — export « Pièces non réparties »** (18/12/2026) : bouton *Pièces non réparties*
  → xlsx de ce qui reste chez le fournisseur = **disponible** (`availableByProduct` : reçu −
  échantillons − déjà réparti ailleurs ; en base production : le prévu prod) **− réparti** dans
  la simulation en cours (ajustements manuels compris). Onglets « Synthèse par produit » (tailles
  en colonnes) et « Détail par taille » (Fournisseur, Référence, Couleur, Libellé, Taille, EAN,
  Disponible/Prévu prod, Réparti, Non réparti). Filtre **fournisseurs** du périmètre d'export
  appliqué (pas le filtre boutiques). Inclut les produits reçus que **personne n'a commandés** :
  `simulate` renvoie `productInfoById` (fiche de tout produit disponible) et leurs EAN.
  Logique : `src/lib/allocation/leftover.ts` (+ tests), onglets communs (`leftoverSheets`).
  **Aussi sur une répartition enregistrée** (détail depuis l'Historique, statut Validé ou
  Prévisionnel) : `GET /api/allocation/sessions/[id]/leftover`. Validée → produits de la
  répartition, disponible = reçu saison − échantillons − **autres** répartitions validées (donc
  « ce qui reste chez le fournisseur aujourd'hui ») ; prévisionnel (prod) → tous les produits du
  fichier de prod, disponible = prévu. Filtre fournisseurs de l'export appliqué.
- **Saison Réassort (sentinelle)** : les commandes de réassort sont routées vers une saison
  dédiée par `/api/sync/orders` (cf. [`04`](04-sources-et-n8n.md)).
- **Lien BL/FAC ↔ commande TIO** : via le **nom de fichier** (`IS-xxx`) →
  `WarehouseDocument.tioOrderNumber`.
- **Réconciliation commandé vs livré** : `src/lib/reconciliation.ts` (testé) — alimente les
  écrans de comparaison/récap.
- **Répartition magasin** : `src/lib/repartition.ts` (testé) — génère la grille tailles +
  légende et un classeur xlsx multi-onglets.
- **Logique d'allocation** : `src/lib/allocation/`. **Préparation/livraison** :
  `src/lib/delivery/`. **Imports** : `src/lib/import/`.

### Import — saison cible explicite

L'écran `/import` a un **sélecteur de saison cible** (en haut, encadré) : chaque import
(commandes clients, commandes fournisseurs, réceptions, stock) est rattaché à **une seule
saison choisie explicitement** — par défaut la saison active, mais modifiable. Le `seasonId`
envoyé aux routes `/api/import/*` est celui-ci (plus la saison active globale). Le bouton
d'import affiche la cible (« Importer N lignes dans **AH26** ») et changer de saison
réinitialise le formulaire (`key` sur la saison). But : éviter d'importer par erreur dans la
mauvaise saison (cf. incident PE27/AH26 du 24/06/2026).

### Suppression d'un import (annuler un import raté)

Chaque import est **tagué** : les entités créées portent `importLogId` (colonne nullable sur
`SupplierOrder`, `SupplierReception`, `ClientOrder`, `StockEntry`). Les routes `/api/import/*`
**créent d'abord le `ImportLog`** (rowCount 0), passent son id aux mappers (qui taguent les
entités), puis mettent à jour les compteurs. Sur upsert (ré-import), `importLogId` est
**réécrit** → l'import le plus récent « possède » l'entité.

- **Écran `/import`** : bloc « Imports récents (supprimables) » (liste `ImportLog` de la saison,
  via `GET /api/import/logs?seasonId=`). Chaque ligne affiche le nombre d'entités encore en base
  (`liveCount`) et un bouton **Supprimer** (confirmation en 2 temps).
- **`DELETE /api/import/logs/[id]`** supprime les entités taguées puis le log :
  - `RECEPTION` → supprime la/les réception(s) (cascade lignes) + **recalcule le statut** de la
    commande fournisseur (`PARTIEL`/`EN_ATTENTE`).
  - `SUPPLIER_ORDER` → supprime la/les commande(s) (cascade lignes **et réceptions** rattachées).
  - `CLIENT_ORDER` → supprime la/les commande(s) client (cascade lignes).
  - `STOCK` → supprime les entrées de stock de l'import.
- **Limite** : les entités importées **avant** ce suivi ont `importLogId` nul → non retrouvées
  (affichées « non supprimable »). Suppression manuelle ponctuelle en base si besoin (avec
  sauvegarde préalable dans `/var/backups/gestlog/`).

### Correction d'une réception (éditeur)

Une réception importée peut être **corrigée manuellement** (ex. 2 couleurs échangées) sans
tout réimporter.
- **Écran** : `/import/receptions` (liste des réceptions de la **saison active**) →
  `/import/receptions/[id]` (éditeur). Accessible depuis l'**entrée « Correction réception » de
  la barre latérale** (sous « Import »), depuis **Comparaison** (bouton « Corriger une
  réception ») et le bloc « Imports récents » de `/import`. **Droits = ceux de l'écran Import**
  (routes sous `/import` et `/api/import`, gardées par le mapping `/api/import → /import` ; l'item
  de sidebar `/import/receptions` est filtré par `canAccessScreen` via son préfixe `/import`).
  ⚠️ Ne concerne QUE les produits **réceptionnés par import** : l'éditeur ne propose que les
  références présentes dans les lignes de la réception (`colorsByReference`), pas tout le
  référentiel.
- **API** : `GET /api/import/receptions?seasonId=` (liste), `GET /api/import/receptions/[id]`
  (détail : lignes + `colorsByReference` pour permuter la couleur), `PATCH .../[id]` (remplace
  les lignes : résout chaque `réf + code couleur` vers un produit, refuse les inconnus et les
  **doublons de produit**, recalcule les totaux). Journalise `lastEditedBy`/`lastEditedAt`
  (colonnes ajoutées sur `SupplierReception`) via la session (`uid → User.name`).
- **Échanger 2 couleurs** : sur chaque ligne, changer la couleur via le menu (les quantités
  restent), puis enregistrer. La comparaison et le stock disponible se recalculent (lecture live
  des `ReceptionLine`).

### Comparaison commande / réception — tri, recherche, filtre réception

- Fournisseurs **toujours triés par ordre alphabétique** (nom, insensible casse/accents), tri
  fait dans `computeComparison` → s'applique à l'écran ET à l'export Excel.
- **Recherche fournisseur** (nom ou code) + **filtre réception** à 3 états : *Tout* /
  *Réceptionné* (lignes `totalReceived > 0`) / *Non réceptionné* (`totalReceived === 0`).
  Filtrage **client-side** sur les lignes ; les compteurs (fournisseurs, références, anomalies)
  et badges par fournisseur sont recalculés sur les lignes affichées.

### Cloisonnement par saison (commandes & réceptions fournisseur)

**Invariant : une commande fournisseur et une réception appartiennent à UNE seule saison.**
- `SupplierOrder.seasonId` (season-scoped) ; `SupplierReception` n'a pas de `seasonId` mais
  est liée à **une** `SupplierOrder` → hérite de sa saison. Toutes les requêtes
  (`statistics/charts`, `statistics/season`, `comparison/engine`, `allocation/simulate`)
  filtrent par `seasonId` (ou via l'`include` de la commande) — **vérifié, pas de fuite
  inter-saison**.
- **Garde-fou import** : importer une commande (fournisseur **ou client**) dont le n° existe
  déjà dans une AUTRE saison est **refusé** (message « déjà présente en saison X »). Présent
  dans les 4 mappers d'import (`mcs-mapper` × 2, `supplier-order-mapper`, `client-order-mapper`).
  Évite les doublons inter-saison comme IMDER 100739 (AH26 + PE27) ou StatGen 4 (PE27/AH26) —
  nettoyés le 30/06/2026, backups `pe27-*-misplaced-*.json`. Même principe pour les commandes
  **clients**.

### Double-source commandes clients : TIO (archive) vs Texas (ERP, vérité)

Les commandes B2B ont un champ **`ClientOrder.source`** (`TIO` par défaut | `TEXAS`).
- **TIO** : prise de commande — **uniquement** via la synchro n8n `/api/sync/orders` (l'import
  StatGen manuel a été retiré de l'UI ; la route `client-orders` subsiste en repli) → tagués
  `TIO`. Deviennent l'**archive**.
- **TEXAS** : import ERP (`/api/import/texas-orders`, onglet « Commandes clients (Texas) ») → tagués
  `TEXAS`. **Source de vérité**. Parseur `parseTexasClientOrders` : StatGen client avec colonne
  Saison, client par **code** (« Code client(Commande client) », nom existant non écrasé),
  décodage `Q.N` **absolu par gamme**, montant net réparti au prorata des quantités.
- **Lecture** : `resolveOrderSource(seasonId)` (`src/lib/order-source.ts`) → **TEXAS si la saison a
  des commandes Texas, sinon TIO** (repli). Appliqué à TOUS les écrans B2B agrégés (répartition,
  `statistics/*`, comparaisons saison/client, recap, deliveries, reassort). Les comparaisons
  2-saisons filtrent **par commande** via une sous-requête corrélée (correct aussi en dimension
  catalogue). Les endpoints par n° de commande (shipments, orders/[id], reassort/lines|cancel) ne
  sont pas filtrés (Texas a des n° différents → pas de collision avec les BL/FAC dépôt).
- **Transition douce** : tant qu'une saison n'a pas de Texas, elle affiche TIO. Dès l'import Texas,
  elle bascule. Suppression possible via « Imports récents » (type `CLIENT_ORDER_TEXAS`).
- **Clé unique** `(orderNumber, seasonId)` conservée (Texas utilise des n° différents de TIO).
- **Lien TIO ↔ Texas** : les n° de commande des deux sources sont **totalement disjoints**
  (mesuré : **0 recoupement sur 282 commandes AH26**, y compris toutes saisons confondues et
  après normalisation — les plages se ressemblent pourtant, 110387+ côté TIO et 110328→111140
  côté Texas : piège classique). Le **seul** lien est la colonne Texas **« Référence commande
  client(Commande client) »**, qui porte le **n° de commande TIO** : `PO-…` pour une commande de
  catalogue, `IS-…` pour un réassort. Elle est stockée dans `ClientOrder.tioOrderNumber` à
  l'import Texas.
- **Catalogue de vente** : il n'existe **que côté TIO** (renseigné par le sync n8n ; l'export
  Texas n'a **aucune** colonne catalogue — sa colonne `Saison` ne vaut que `W26`/`TDH`, trop
  grossière : elle isole Territoire d'homme mais ne sépare pas *MCS Homme W26* de *MCS Country
  classic W26*). À l'import Texas, le `catalogId` est donc **repris de la commande TIO jumelle**
  (même saison, `orderNumber` = la référence lue). Résultat mesuré sur AH26 : **266/282 (94 %)**
  rattachées — 175 *MCS Homme W26*, 78 *Territoire d'homme W26*, 13 *MCS Country classic W26* ;
  les 15 restantes sont des **réassorts** (réf `IS-…`, sans jumelle TIO) et restent sans
  catalogue, ce qui est correct. Le filtre catalogue de la répartition (et tout écran lisant
  `catalogId`) fonctionne dès lors sur la source Texas, **sans code spécifique**.
  Au **ré-import**, un catalogue déjà rattaché n'est **jamais effacé** si la jumelle TIO est
  introuvable (synchro TIO en retard) — le champ n'est écrit que si la jumelle existe.

### Tendances : précommandes vs commandes finales (`/tendances`, menu Analyse)

Ticket Hub GESTLOG-12. Code : `src/lib/trends.ts` (pur, testé), `src/lib/trends-db.ts`,
`/api/tendances`, `src/components/tendances/trends.tsx`.
- **Précommande** = commandes **TIO** de la saison ; **commande finale** = la **même commande dans
  Texas**, reliée par `ClientOrder.tioOrderNumber` (seul lien, cf. ci-dessus). Commande TIO sans
  jumelle Texas = **perdue en entier** ; avec jumelle = écart ligne à ligne. Commandes Texas sans
  jumelle TIO (réassorts `IS-…`) : **hors comparaison**, comptées à part (`unpaired`).
- Périmètre : `orderType = COMMANDE`, statut ≠ ANNULEE, **PLV exclue**, pièces soldées
  (`cancelledBySize`) déduites côté Texas. CA Texas des lignes au prorata des pièces retenues.
- **Marque** (`brandOfCatalog`) : **TDH** = catalogue « Territoire d'homme… », **MCS** = le reste
  (côté Texas, catalogue de la jumelle TIO). Verdict d'une ligne (`verdictOf`) : face au taux de
  perte moyen **de sa marque**, ±5 points, au-delà de 50 pièces précommandées.
- **Évolution** (`categoryEvolution`) : précommandes TIO par catégorie, part dans la marque,
  saisons du **même type** (AH ou PE) ; tendance = écart de part première → dernière saison (±2 pts).
- ⚠️ **Seule AH26 a un export Texas** au 24/11/2026 : les autres saisons n'affichent que les
  précommandes. Pour PE26 (les « 2,2 M€ → 1,8 M€ » de la réunion), importer l'export Texas.
- ⚠️ **Commandes TIO incomplètes** écartées (`INCOMPLETE_TIO` : sans catalogue, NI date, NI
  montant) : 14 commandes AH26, ≈ 10 000 pièces, créées le 23/06/2026 hors synchro n8n, sans
  jumelle Texas. Elles gonflaient la perte MCS de 24 % à ~13 % réels. Comptées à l'écran (`incomplete`).
- Mesure AH26 (24/11/2026, hors incomplètes) : MCS 66 400 pcs précommandées dans des commandes
  passées dans Texas + 2 800 pcs de commandes perdues en entier → 60 200 pcs finales ; TDH 8 500 → 8 300.

### Précommande / Réassort (`/precommande-reassort`, menu Analyse)

Ticket Hub GESTLOG-27. Code : `src/lib/preorder-restock.ts` (pur, testé),
`src/lib/preorder-restock-db.ts`, `/api/precommande-reassort`,
`src/components/precommande-reassort/preorder-restock.tsx`.
- **Source = TIO uniquement** (demande métier), même quand la saison a un export Texas.
- **Précommande** = commandes de la saison **hors `IS-…`** (les commandes d'avant 2024 n'ont pas de
  préfixe `PO-`), avec un catalogue (écarte les 14 doublons AH26, GESTLOG-17).
- **Réassort** = commandes `IS-…` de la saison sentinelle Réassort, dont la **date de commande** tombe
  dans la période : **AH = 1er août → 31 janvier**, **PE = 1er février → 31 juillet** (`restockPeriod`).
- **Offres / promotions sur stock** = `IS-…` des autres catalogues (Offre, Remises, BHV week…) :
  comptées seulement si la case est cochée.
- **PLV et pseudo-articles `ZZZ…` exclus** : sacs et emballages pèsent environ un tiers du réassort.
- **Filtre catalogue** : un réassort ne porte pas le catalogue d'origine. On compte donc **tout** le
  réassort des produits précommandés dans les catalogues choisis. *Conséquence : ne pas additionner
  les réassorts de deux catalogues, un produit commun y serait compté deux fois ; et un tout petit
  catalogue peut dépasser 100 % (« Homme W24 » : 613 %).*
- Par défaut, seuls les produits précommandés sont comparés ; le réassort des autres (anciennes
  saisons) est annoncé à l'écran et s'ajoute avec une case.
- **Dépliage** (`pr-table.tsx`) : catégorie → sous-catégorie → produit → couleur → clients, calculé
  dans le navigateur (`itemsOfRow` + `buildPrRows`). Les **parts** des lignes dépliées restent
  rapportées au tableau entier (paramètre `base`), pas à la ligne parente.
- **Tri** (`sortPr`) : au clic sur un titre de colonne, avant la pagination, à **tous les niveaux
  dépliés** et dans l'export. Une liste de clients suit ce tri tant qu'on ne l'a pas triée
  elle-même. Valeurs absentes toujours en bas. Par défaut : précommande décroissante.
- **Clients** : nombre de clients différents par ligne (total, en précommande, en réassort), puis
  liste avec les pièces (`prClients`). Un client présent des deux côtés compte **une fois** dans le
  total. Pas de clients au niveau taille. L'API renvoie les clients une seule fois, et les produits
  les désignent par leur rang.
- **Ratio** = réassort ÷ précommande ; **écart** = (réassort − précommande) ÷ précommande ; vide si
  rien en précommande. **Parts** = poids de la ligne dans chaque total affiché.
- Saisons listées : période commencée ET réassorts connus (premier réassort TIO : mars 2024, donc
  PE24 est signalée comme partielle et rien avant).
- Mesure du 23/12/2026 (tous catalogues) : AH25 71 863 → 6 626 (9,2 %), PE26 86 762 → 7 481 (8,6 %),
  AH26 en cours 74 279 → 6 355 (8,6 %).

#### Onglet « Comparer les saisons »

Ticket Hub GESTLOG-28. Code : `src/lib/season-compare.ts` (pur, testé), `src/lib/season-compare-db.ts`,
`/api/precommande-reassort/saisons?type=AH|PE`, `season-compare.tsx`, `season-charts.tsx`, `season-table.tsx`.
- Mêmes définitions (précommande, réassort, exclusions) que l'onglet « Une saison », avec les **montants**
  nets (`ClientOrderLine.amount`). Au niveau taille, le montant de la ligne est réparti selon les pièces.
- Compare des saisons **de même type**, 4 au plus (les plus récentes). L'API envoie toutes les lignes ;
  filtres, regroupements et évolutions se font dans le navigateur.
- **À date égale** (par défaut si une saison est en cours) : le réassort de toutes les saisons s'arrête
  **la veille**, au même jour de la période (`periodDay`, `untilDay`). La précommande reste entière. La
  courbe cumulée montre toujours la période complète.
- **Tout le réassort est compté par défaut**, même celui de produits non précommandés dans la saison
  (contrairement à l'onglet « Une saison ») : le but est de suivre le chiffre. Une case le retire.
- **Catalogues** rapprochés par famille (`catalogFamily`) : « Archive homme W24 », « MCS Homme W25 » →
  « Homme ». Avec un filtre, seul le réassort des produits précommandés dans la famille compte.
- ⚠️ **Périmètre** : une famille absente d'une saison est signalée. TDH n'existe qu'en AH26 ; PE24 n'a que
  le catalogue Homme dans TIO.
- ⚠️ Peu de références se retrouvent d'une saison à l'autre (85 communes entre AH25 et AH26 sur 364) : l'évolution se lit surtout
  par catégorie, sous-catégorie et client.
- Mesure du 24/12/2026, à date égale (23/12) : AH24 2 848 434 €, AH25 2 552 189 €, AH26 2 657 092 €.
- **Prix moyen** (`ScUnit` = `price`) : montant net ÷ pièces, à tous les niveaux, pour le total, la précommande
  ou le réassort. C'est le prix payé par les boutiques, pas le prix en magasin. Il varie aussi avec le choix
  des modèles, pas seulement avec les tarifs. Les graphiques de cumul restent en euros.

**Bouton « Document pour la direction »** : `season-report-button.tsx`, `/api/precommande-reassort/document`,
`src/lib/season-report-figures.ts` (chiffres) et `src/lib/season-report.ts` (page et phrases), testés.
- Ouvre une page A4 modifiable dans un nouvel onglet ; le PDF se fait par l'impression du navigateur. Rien n'est
  enregistré dans GestLog. Il suit les filtres catégorie, sous-catégorie, recherche et catalogues
  (`ReportScope`) ; période, saisons cochées et cases à cocher de l'écran n'ont pas d'effet. Le détail descend d'un cran
  sous le filtre (catégories → sous-catégories → produits). Une saison sans précommande dans le filtre n'est pas montrée.
- Contenu : 3 dernières saisons complètes de chaque type, précommande et réassort séparés, prix moyens par
  catégorie et sous-catégorie, prochaine saison à la même date, clients en baisse, décisions.
- Une conclusion n'est écrite que si les chiffres la justifient (écart de plus de 2 %) ; aucune cause n'est affirmée.
- **Enseignes** (`CHAINS` : BHV, Galeries Lafayette, reconnues au nom du client) : isolées si leur précommande a au
  moins doublé et pèse plus de 5 % ; commande groupée = 10 magasins ou plus le même jour. Marque à part : `SEPARATE_BRAND`.

### Suivi des collections (`/suivi-collections`, menu Analyse)

Ticket Hub GESTLOG-13. Code : `src/lib/collections.ts` (pur, testé), `src/lib/collections-db.ts`,
`/api/suivi-collections`, `/api/sync/catalog-snapshot`, `src/components/suivi-collections/`.
- **Source** : relevé n8n quotidien des catalogues TIO (voir [`04`](04-sources-et-n8n.md) et
  [`12`](12-schema-tio.md#catalogues-de-vente-lng_catalog-lng_catalog_product)). Diff
  (`diffCatalogSnapshot`) : coloris nouveau → créé (daté sauf au 1er relevé du catalogue),
  `fl_deleted = 1` ou coloris disparu de la liste → retiré ce jour, remis → retrait effacé.
- **Saison** du catalogue = code lu dans son nom (`parseSeasonFromCatalog`). Catalogues retenus
  par défaut : non supprimés, non vides, et hors `NON_COLLECTION` (stock, offre, proposition,
  demande, actua, remise, outlet, sélection, bazar, démo, test) ; modifiables à l'écran.
- **Comptes** (`familyCounts`) par famille = `Product.category` (ou sous-catégorie) via
  `externalId` : **présentés** (même retirés ensuite ; un coloris dans 2 catalogues compte 1 fois),
  **retirés** (de TOUS les catalogues retenus), **gardés**, **commandés clients** (≥ 1 pièce,
  source active Texas sinon TIO), **commandés usine** (dans une `SupplierOrderLine` de la saison),
  **Présenté → usine** = coloris usine ÷ coloris présentés.
- ⚠️ **Commandes fournisseurs** : seule **AH26** en a au 24/11/2026 → taux usine « — » ailleurs.
- ⚠️ Avant le 1er relevé, les retraits existent (`fl_deleted`) mais **sans date** ; les ajouts en
  cours de collection ne sont connus qu'à partir du relevé.

### Écran Exports (`/export`)

Hub regroupant les exports GestLog **hors BtoC** (gardé par l'écran `/export`, mapping
`/api/export → /export`) :
- **Téléchargement direct** (saison choisie) : **Réceptions CSV** (ci-dessous) et **Comparaison
  commande/réception** xlsx.
- **Liens** vers les exports contextuels : Répartition (simulation), Comparaison
  saisons/catalogues, Répartition magasin, Livraisons (EAN).

**Export Réceptions — CSV EAN/quantité** (`/api/export/receptions?seasonId=`) : une valeur par
ligne, **concaténée sans espace** :
`[saison 3c][n° commande 11c padded-0][EAN 13c][quantité]` — ex. `W2600000110023<ean13>12`.
- **Saison** = `SupplierOrder.tioSeason` = code **lu dans le fichier commande fournisseur**
  (colonne « Saison » : W26/S27…), **capté au parse** (`parseMcsStatgen`, champ `season`) et
  stocké à l'import. **≠ saison GestLog** (qui ne fait que cadrer la sélection). ⚠️ Les commandes
  importées **avant** cet ajout ont `tioSeason` nul → **réimporter la commande fournisseur** pour
  le peupler (upsert). Lignes sans saison/EAN écartées (comptées en en-têtes `X-Skipped-*`).
- Quantités **agrégées par (commande, EAN)**, sommées sur toutes les réceptions ; **toute
  quantité 0 est retirée**. N° commande padé à 11 (0 à gauche), EAN sur 13.
- **Découpage des fichiers** (sélecteur de l'écran Export) : par défaut **un seul CSV** ;
  avec **`&groupBy=supplier`**, **un CSV par fournisseur** livrés dans un **`.zip`**
  (`jszip`). Le zip est nécessaire : un navigateur **bloque les téléchargements en rafale**,
  on ne peut donc pas servir N fichiers d'affilée. Le **contenu total est identique** dans
  les deux modes — seul le nombre de fichiers change. Nom de fichier assaini (le code
  fournisseur vient de l'import) et dédoublonné. En-tête `X-Files` = nombre de fichiers.

### Équivalences de code couleur (fichiers ↔ référentiel TIO)

Certains codes couleur diffèrent entre les **fichiers** (Texas/commandes/réceptions) et le
**référentiel TIO**. Ex. : le coloris « sans couleur » est **`SSS`** dans Texas et **`000`**
dans TIO → produit « introuvable » à l'import.

- **Modèle** `ColorEquivalence { sourceCode, targetCode, label }` — `sourceCode` = code des
  fichiers (**celui qui sera affiché**, ex. `SSS`) ; `targetCode` = code du référentiel où
  trouver EAN + grille (ex. `000`). Écran : **Infos produits → Équivalences couleur**
  (`/api/product-info/color-equivalences`).
- **Résolution à l'import** (`src/lib/import/color-equivalence.ts`,
  `resolveProductWithEquivalence`) : 1) recherche directe (tolérance zéro initial) ; 2) sinon,
  recherche sous `targetCode` ; si trouvé → le produit est **RE-CLÉ** vers `sourceCode`
  (`Product.color`/`colorCode` + **`ProductSizeEan.color`**, `colorLabel` = `label` si fourni).
  Les lignes pointent l'**id produit** → EAN, grille et **historique** sont conservés, et tout
  s'affiche désormais sous le code des fichiers **sans toucher aux écrans**.
- **Portée volontairement prudente** : la bascule est **paresseuse**, référence par référence,
  déclenchée par un import réel. Les références jamais vues sous `sourceCode` ne bougent pas
  (important : 84 références ont `000` **et** de vrais coloris).
- **Appliqué à** : import **Texas** (`importTexasClientOrders`), **commandes fournisseurs** et
  **réceptions** (via `findProduct`).
- ⚠️ **Synchro TIO** (`/api/sync/products`) : elle renvoie toujours `000`. Elle **remappe** vers
  `sourceCode` pour les références **déjà basculées** (préchargement `converted`), sinon elle
  recréerait un `000` en doublon à côté du `SSS` (produit **et** EAN).
- Supprimer une équivalence **n'annule pas** les bascules déjà faites (créer l'équivalence
  inverse pour revenir en arrière).

### Formats d'import MCS (auto-détectés)

Les fichiers réels MCS ne sont pas des tableaux plats → l'import les **auto-détecte**
(`src/lib/import/mcs-format.ts`) et les parse sans mapping manuel (`mcs-mapper.ts`) :
- **« StatGen » (commande fournisseur)** — depuis déc. 2026, export **Texas** (Générateur de
  statistiques, Cde négoce, statistiques par taille ; marche à suivre dans l'aide de l'onglet) : détecté par `Fiche produit fini` + une mention
  **fournisseur**, et **pas** `Fiche client`. Repérage **par nom** (ordre des colonnes
  indifférent) : n° de commande = colonne contenant `Commande` (`N° commande PF fournisseur`),
  **fournisseur** = `Fiche fournisseur` (ancien export) **ou** `Code fournisseur` (nouvel
  export — attention à ne pas confondre avec « N° commande PF **fournisseur** »).
  Les colonnes `Q.N` sont des **positions ABSOLUES** dans la **gamme** (barème de tailles).
  La grille est reconstruite depuis le fichier : la **légende** en tête (lignes réf. vide, code
  gamme dans la colonne `Total Q`, tailles dans les `Q.N`) + `Clé Langue+Gamme` (code gamme,
  préfixe `FRA`) + `Taille début`/`Taille fin` (sous-plage du coloris). `sizeScale =
  légende[gamme][début-1 … fin]`, et chaque `Q.p` alimente la taille `légende[gamme][p-1]` —
  **correct même quand un coloris démarre à une taille > 1** (ex. blazer VES commençant à la
  position 3). Couleur = **code avant le `-`** (`208-Cognac` → `208`). **N° de commande et
  fournisseur obligatoires** (lus dans le fichier). Un fichier peut regrouper **plusieurs
  commandes / fournisseurs** → **une commande par n° de commande**.
  **Produits absents créés** : si un couple (référence, code couleur) n'existe pas au
  référentiel, le produit est **créé** depuis la commande (référence, couleur, `colorLabel`,
  `sizeScale` déduit de la gamme). La synchro TIO (`ON CONFLICT (reference,color)`) l'enrichit
  ensuite (catégorie, prix, EAN…). La réponse d'import remonte le nombre de produits créés.
  **Export sans colonnes de gamme** (ex. « SS27 COMMANDES FOURNISSEURS » de déc. 2026 : pas de
  `Clé Langue+Gamme` ni `Taille début/fin`) : les produits connus sont lus avec leur propre
  grille (`Q.1` = 1re taille) ; un **nouveau coloris** reprend la grille la plus fréquente des
  **autres coloris de la même référence** (`pickSiblingSizeScale`). Refusé (erreur « grille de
  tailles inconnue ») si aucun coloris n'est connu ou si des quantités dépassent cette grille.
- **« Packing List » (réception)** : format **tolérant** — colonne référence reconnue par
  plusieurs libellés (`FULL MCS PRODUCT REF`, `REFERENCE …`, `REF`, `CODE PRODUIT FINI`…),
  couleur par `COLOR CODE`/`COLOR`/`COULEUR`/`COLORIS`. La référence accepte aussi le libellé
  **français** `REFERENCE produit fini` (tout en-tête commençant par `REFERENCE`/`RÉFÉRENCE`,
  avec ou sans suffixe) — *template IMDER* : titre + ligne `COMMANDE FOURNISSEUR` au-dessus,
  **le vrai en-tête est celui qui porte les tailles** `S,M,L,XL,2XL,3XL,4XL`, et une colonne
  `Coloris produit fini` distincte du `COLOR CODE` (le libellé couleur est repris comme nom).
  **Deux dispositions** reconnues :
  - **large** : **une colonne par taille**, repérée par son nom (`S,M,L,XL,2XL…` OU numériques
    `36,38,40…` OU **groupées** `S/M`, `L/XL`, `TU` — template KESSLY, accessoires ; **ordre
    indifférent**). ⚠️ Les tailles groupées ne sont acceptées que si **chaque part** est une
    taille lettre connue (pas `60/40`, qui est une dimension). La taille est **conservée telle
    quelle** (`S/M`) — le référentiel produit doit porter la même grille ;
  - **longue** : **une ligne par taille** — la taille et la quantité sont des *valeurs*, dans
    les colonnes `Taille` et `Quantité`/`Qté`/`Qty` (cas `FW26 TDH ARETEX PL`).

  **Fichiers à DEUX blocs (template CLUB JU)** : détail par colis (précédé de `CDE FOURNISSEUR`
  / `Box number` / `Client`) **puis un RÉCAPITULATIF** dont l'en-tête est **décalé d'une
  colonne**. Le parseur s'arrête au 2ᵉ en-tête en le cherchant sur **toute la ligne** (et non
  dans la seule colonne référence) — sinon le récap était relu comme du détail et les quantités
  **doublaient** (cas réel *FW26 COUNTRY CLUB JU LOT 2* : **3130 pièces au lieu de 1748**, avec
  des lignes fantômes dont la « référence » était un code couleur).
  En-tête pas forcément en ligne 0 (un titre peut être au-dessus). Réf **tiret→underscore**
  (`EPOMC-C001` → `EPOMC_C001`), **somme des lignes de colis** (hors `TOTAL`/récap), quantités
  ≤ 0 ignorées. Ancien format MCS
  (tailles en lettres sur la ligne **au-dessus** de l'en-tête) toujours supporté.
  **En-têtes « maison » (template LVIE)** : la colonne référence peut s'appeler `REF PRODEUIT`
  (faute de frappe de « PRODUIT ») — `isRefHeader` accepte tout en-tête **commençant par `REF`
  et mentionnant un produit** (`PRODUIT`/`PRODEUIT`/`PRODUCT`/`PF`). Le libellé couleur est
  aussi reconnu quand la colonne s'appelle simplement `COLOR` (hors colonne code/DESCR).
  ⚠️ **Récapitulatif par catégorie en fin de fichier** : certains fichiers listent en bas des
  totaux par « catégorie » dont la colonne référence porte des libellés comme `CH 02` ou
  `CH 10 12 13 …` (avec **espaces**), et des nombres dans des colonnes décalées. Comme un vrai
  code produit **ne contient jamais d'espace**, toute « référence » contenant un espace est
  **ignorée** → sinon ces lignes étaient comptées (*cas réel LVIE : 3061 pièces au lieu de
  920*). *Note : le total importé (**par taille**) peut différer d'1-2 pièces du total
  **déclaré** par le fournisseur quand une ligne du fichier est elle-même incohérente (LVIE :
  une ligne annonce 20 mais ses tailles font 19) — GestLog importe le détail des tailles, qui
  fait foi.*
  Les libellés de tailles sont cherchés **sur l'en-tête ET sur la ligne au-dessus** — le
  template CITIME porte sa seule taille (`TU`) dans l'en-tête, l'ancien format MCS les porte
  au-dessus.
  **Fichiers à double grille (template RASEN)** : les **mêmes colonnes** sont libellées en
  lettres (ligne du dessus) **et** en numérique (en-tête) — la colonne vaut `L` pour une
  maille et `31` pour un jean. Le fichier seul ne tranche pas : le parseur remonte les **deux
  lectures** (`sizes` + `sizesAlt`, la principale étant celle qui capte le plus de pièces) et
  `pickReceptionSizes` **choisit via la grille du produit au référentiel** (`Product.sizeScale`),
  produit par produit — un fichier mixant jeans et mailles est donc correctement lu.
  **Produits non résolus → erreur EXPLICITE** (jamais un silence) : l'import indique le
  nombre de **pièces non importées** et la **cause**, en distinguant deux cas —
  (a) la référence existe mais **pas dans cette couleur** (les couleurs connues sont listées
  → vérifier le code couleur, ou créer une **équivalence**) ; (b) la **référence est inconnue**,
  auquel cas on précise si elle **ne figure pas dans la commande fournisseur rattachée**
  (fournisseur ayant livré un produit non commandé, ou coquille du colisage). *Cas réel
  FW26 MCS TG LOT1* : `RMSWET_C012` livré mais absent de la commande 100760 → **251 pièces**
  disparaissaient sans explication lisible. ⚠️ Un produit n'est **jamais créé** depuis une
  réception (contrairement à la commande fournisseur) : c'est volontaire — on ne fabrique pas
  un produit fantôme à partir d'une faute de frappe fournisseur.
  **N° de commande fournisseur facultatif** : laissé vide → **rattachement automatique** à
  la commande fournisseur de la même saison qui contient le plus de produits reçus ; sinon
  le n° saisi force une commande précise. Quand le **fichier de réception ne porte pas le
  n° de commande**, le champ est une **liste cherchable** (`<datalist>`) : il propose les
  commandes fournisseur **déjà importées dans la saison** (n° + fournisseur + nb de réf.),
  alimentée par `GET /api/import/supplier-orders?seasonId=` — on choisit la bonne au lieu de
  la taper. Le champ reste libre (on peut saisir un n° absent de la liste) et vide reste
  possible (rattachement auto).
- **« StatGen » (commande client)** : détecté par `Fiche client` + `Fiche produit fini` (et
  PAS `Fiche fournisseur`). `N° commande client` + nom client (`Raison sociale`), couleur par
  code, `Q.N` décodé par produit. **Optimisé gros volume** (8000+ lignes / 200+ commandes) :
  produits préchargés en 1 requête, clients dédupliqués, écriture par commande
  (`deleteMany`+`createMany` en transaction), **annulations/soldes préservées au ré-import**.
  Erreurs « introuvable » **dédupliquées** (réf + code couleur absents du référentiel). ⚠️ Ce
  ne sont **pas** des lignes à ignorer : la ligne est **écartée de l'import**. Causes usuelles :
  **code couleur divergent** entre le fichier et le référentiel (→ créer une **équivalence
  couleur**, cf. section dédiée) ou **produit pas encore synchronisé** depuis TIO.
- Matching sur le **référentiel existant** (par réf + **code** couleur, tolérance zéro
  initial) — **pas de création de produit** (évite les doublons). Les lignes sans produit
  correspondant sont remontées en erreurs.
- Seul l'onglet **Stock** reste en **mapping manuel** de colonnes
  (`src/lib/import/parser.ts` + `*-mapper.ts`).

> Cette table est un index. Pour les détails d'un écran, lire la page + ses API + le module
> `lib/` associé. Si tu ajoutes/déplaces un écran, **mets à jour cette table** et
> [`05-authentification.md`](05-authentification.md).

## Répartition — deux défauts corrigés (04/09/2026)

Signalés par le métier : « Garches a zéro XL alors que d'autres en ont 2 ou 3 »,
« certains clients livrés à 100 % et d'autres à −28 % », « pas de 3XL à Dole ni Angers
alors que surplus de 4 pièces ».

**Cas reproduit** (`THRPOML_902/405`, AH26, 21 boutiques) : commandé 158, reçu 156, mais
**alloué 143** — 13 pièces bloquées dont **6 3XL**, pendant que Dole et Angers, qui en
avaient commandé, en recevaient zéro.

### 1. Le trou de taille se jugeait sur la grille du PRODUIT
`enforceNoSizeGaps` recevait `d.sizeScale` (la gamme complète du produit, S→4XL) au lieu
des tailles **réellement commandées** par la boutique. *Dole commande M, L, XL, 3XL — sans
2XL. Son allocation, pourtant conforme à sa commande, était vue comme « trouée » en 2XL, et
la règle lui retirait son 3XL.* La règle reçoit désormais
`d.sizeScale.filter((s) => d.requested[s] > 0)`.
⚠️ Un vrai trou reste détecté : une taille **commandée** et non servie au milieu de la
gamme (cas d'Angers, qui commande bien du 2XL) déclenche toujours la règle.

### 2. Les pièces relâchées n'étaient JAMAIS redistribuées
La règle des trous rend des pièces à `remainingBySize`, et la boucle équitable en laisse
d'autres — mais aucune passe ne les réattribuait. Elles attendaient un clic manuel sur
« Répartir surplus » alors que des boutiques étaient en manque. Une **étape 3bis** a été
ajoutée : elle redonne le stock libre à la boutique la plus coupée en relatif, **à
condition que la pièce ne crée pas de trou** chez elle (poser un 3XL isolé chez une
boutique servie jusqu'au XL rouvrirait le trou qu'on vient de fermer).

### 3. Emprunt plutôt que sacrifice d'un bloc
Avant de retirer un bloc entier faute de la taille manquante, on tente d'**emprunter
1 pièce à une boutique qui en a au moins 2** (elle passe de 2 à 1, donc aucun trou chez
elle) ; on prélève sur la **mieux servie**. ⚠️ **Jamais sur une boutique qui n'en a qu'une** :
on déplacerait le trou au lieu de le fermer. *Sur le cas réel, le taux de service minimum
passe de 71 % à 83 %.*

### Mesure sur toute la saison AH26 (339 produits-couleurs)
| | Avant | Après |
|---|---|---|
| Pièces allouées | 35 338 | **35 375** |
| Pièces bloquées alors qu'une boutique les avait commandées | 147 | **57** |
| Boutiques à 0 sur une taille commandée, stock restant | 62 | **8** |
| Trous de taille · sur-allocation · pièces fantômes | — | **0 · 0 · 0** |

Les 57 pièces encore bloquées le sont **légitimement** : les servir créerait un trou et
aucune boutique n'a 2 pièces de la taille manquante à prêter. Elles restent au « Répartir
surplus », qui est un arbitrage manuel assumé.

## Historique des ventes B2B (`/historique-ventes`)

Canal **Commandes clients (B2B)** de l'écran Analyse → Historique des ventes : la **même
méthode** que le canal Site (BtoC, voir [`07-btoc-brevo.md`](07-btoc-brevo.md#historique-des-ventes-saleshistoryline)) —
regroupement par code modèle / référence hors saison / nom, catégorie globale déduite du nom
(`Product.label`) et attribuée au modèle, grilles tailles × couleurs × périodes, % des tailles,
export Excel. Requête : `b2bAggregates` dans `src/lib/sales-history-db.ts`.

- **Une source par saison** : TEXAS dès qu'il en existe, sinon TIO (même sous-select corrélé
  que les comparaisons) → pas de double comptage TIO + TEXAS (AH26 a les deux).
- **Exclus** : PLV, commandes `ANNULEE`, pièces **soldées** (`cancelledBySize`, déduites taille
  par taille). CA = `ClientOrderLine.amount` au prorata des pièces retenues.
- **Tailles** = clés de `quantitiesBySize` (en majuscules). **Couleur** = libellé du code
  couleur partagé avec le BtoC (`colorLabels`), sinon `Product.colorLabel`.
- **Période** (`b2bPeriod`, testé) : saison PE/AH telle quelle (PE avant AH dans une année) ;
  saisons techniques **Réassort** / **Hors-saison** (année 0) rangées par **année de commande**
  (« Réassort 2025 », entre AH25 et PE26 ; « (sans date) » à la fin). Filtre *scope* :
  `all` / `collection` (PE/AH) / `reassort`.
- **Bornage par date** (`dateFrom` / `dateTo`, inclus, jour de Paris) sur la date de
  commande. ⚠️ Les commandes TEXAS n'ont **pas de date** (les 282 d'AH26) : on reprend celle
  de la commande TIO d'origine (`tioOrderNumber` = `orderNumber` ou `tioOrderNumber` TIO),
  sinon la 1re commande TIO du même client sur la même saison (`B2B_DAY` dans
  `sales-history-db.ts`). Au 24/11/2026 toutes les commandes retrouvent une date. Celles qui
  n'en auraient aucune sont écartées par le bornage et comptées dans `undatedPieces`
  (avertissement à l'écran). Cette même date sert à ranger Réassort / Hors-saison par année.
- Volume de contrôle au 24/11/2026 : ≈ 702 000 pièces toutes saisons (hors PLV).

## Création produits Texas (`/texas-creation`, menu Fichiers & exports) — GESTLOG-22

Génère les **deux fichiers d'import produits de Texas Win** depuis l'export Excel de la
**Google Sheet collection** (« Collection MCS HIVER 27 ») :
- **trame produits** = colonnes de l'export Texas **ExpPFTar** (feuille `PFTarif`, 71 colonnes) :
  **une ligne par référence ET par tarif** (le produit est répété, c'est ainsi que Texas importe
  plusieurs prix), « Libellé 2 » = code saison (`W27`), toutes les couleurs dans « Coloris spécifique » (`752-Bleu marine§§213-Chocolat§§`).
  « Tarif-Saison tarif » = `<code tarif>-<saison>` (`000-W27`) ; le prix (arrondi à 2 décimales)
  est recopié dans « Prix Nème taille » pour N = taille début … fin (N = position dans la gamme :
  un pantalon PAN 2→12 a ses prix en colonnes 2 à 12). Les tarifs se règlent à l'écran (carte
  « Tarifs », règle `TARIFS|config` : code tarif → colonne de la sheet). Liste des tarifs Texas
  dans `TARIF_LABELS` (`deduction.ts`) ; les 5 premiers (000 à 004) sont **numériques**, écrits
  en texte. Tarifs proposés tant que rien n'est enregistré (bouton « Reprendre les tarifs
  proposés ») :
  - `000` Wholesale ← « prix whosale détaillant » (vérifié : 36,33 € pour le chino = prix Texas) ;
  - `001` PVC ← « PVTTC détaillant » ; `002` Wholesale EU ← « PA HT whosale EU » ;
    `004` PVC EU ← « PVTTC conseillé EU » ;
  - `ACH` Achat ← « PA HT dollars FOB » **s'il est rempli, sinon** « PA HT € FOB/CIF/DDU »,
    **sinon** « PAHT RENDU » (règles du 02/12 et du 07/12/2026 ; colonnes de secours notées
    `a || b || c` dans la règle, listes « sinon » dans la carte Tarifs, 3 colonnes au plus).
    Un réglage enregistré qui a gardé une ancienne valeur proposée de ACH suit
    automatiquement la nouvelle (`tarifsOf`) ; `ACD` Achat dollars ← « PA HT dollars FOB » ;
  - `003` Prix de vente Monde = **toujours le `001`** (demande du 23/12/2026) : même colonne
    « PVTTC détaillant ». Un réglage enregistré sans 003 le reçoit d'office (`tarifsOf`) ; un
    001 saisi à la main vaut aussi pour le 003, sauf 003 saisi différemment.
  - **Prix par taille** (demande du 17/12/2026) : un même produit-couleur peut être sur
    **plusieurs lignes qui se suivent** de la sheet, chacune avec ses « TAILLES » et son prix
    (prix d'achat qui change selon les tailles : « S au XL » à 20 €, « 2XL au 4XL » à 23 €).
    `CollectionProduct.sizeRows` garde ces lignes (couleur barrée → ignorée) ; une ligne
    suivante ne compte que si elle a au moins un prix (les lignes de couleur recopient souvent
    les tailles avec des prix vides ou à 0). Un **seul produit** Texas : la gamme doit
    contenir les tailles de toutes les lignes, tailles début / fin = la plus petite et la
    plus grande ; chaque tarif reçoit son prix **taille par taille** (`PriceLine.bySize`,
    colonnes « Prix n-ième taille » de la trame). Même prix partout → prix unique comme
    d'habitude. La ligne suivante peut n'avoir **ni référence ni couleur**, seulement ses
    TAILLES et ses prix (« 3XL à 4XL » sous « S au 4XL ») : elle complète la référence du
    dessus (une ligne vide de référence, couleur **et** tailles reste un séparateur). Une
    ligne **plus étroite** qui suit est une **exception** : son prix l'emporte sur ses tailles.
    Deux lignes de même largeur (ou une plus large en dessous) qui donnent deux prix pour
    une même taille → **rouge** « Deux prix pour une même taille » ; taille sans prix → à
    relire. « 3XLà 4XL » (sans espace avant « à ») est compris. Sur la sheet MCS Hiver 27 :
    TMVEST_S001, TMVEST_C002, TMCUIR_P003 et TMCUIR_P006 (S au 2XL / 3XL au 4XL). Un prix saisi à la
    main dans la fenêtre du produit remplace celui de toutes les tailles.

  Sans prix → une seule ligne, sans tarif (orange) ;
- **trame descriptions** = colonnes de **ExpPFComplements** (feuille `ComplémentsPF`) :
  **deux lignes par produit** (ANG puis FRA), code produit **préfixé de la saison**
  (`W27TMPULL_W001`). Côté ANG, « Libelle langue » = 1re ligne de la description anglaise **sans ponctuation** et
  « Libelle langue2 » = la saison (c'est ce que Texas remplit).

**Architecture.** Toute la logique est pure et testée dans `src/lib/texas-creation/` :
`referentiels.ts` (reconnaissance des exports Texas **à leur en-tête**, pas à leur nom),
`collection.ts` (lecture de la sheet), `deduction.ts` (moteur), `trames.ts` (génération).
La déduction tourne **dans le navigateur** (une correction se répercute instantanément) ; le
serveur stocke les référentiels (`TexasRefItem`, `TexasTemplate`), l'apprentissage
(`TexasArticle`) et les corrections (`TexasRule`). Écran : `src/components/texas-creation/`.

**Pas de fichier de correspondance : on apprend.** Priorité : règle mémorisée → apprentissage
→ indices faibles. Statut par valeur : `ok` / `guess` (orange, à relire) / `missing` (rouge,
bloque la génération).
- **Champs non bloquants** (décision du 07/12/2026, `SOFT_FIELDS` dans `deduction.ts`) : **code
  douane (NCEE), composition, fournisseur, origine** (colonnes « NCEE », « Compo. » et
  « Fourn. → origine » de l'écran). Introuvables ou inconnus de Texas, ils restent en
  rouge mais la ligne n'est pas bloquée (elle passe « à relire ») ; la case sort **vide** dans la
  trame produits (jamais un code inconnu, que Texas refuserait), à compléter dans Texas. Tous
  les autres champs rouges (référence, libellé, familles, tailles, poids, couleurs) bloquent
  toujours, ainsi qu'une **description FR vide** (l'anglaise vide reste une simple information).
- **Une seule structure de sheet acceptée** (décision du 07/12/2026) : celle de « Collection MCS
  HIVER 27 ». Colonnes exigées, nom exact (accents, casse et espaces en double ignorés) :
  « Références MCS », « désignation TEXAS », « COULEURS MCS », « contexture », « TAILLES »,
  « poids en GR », « Fournisseurs », « Description produits FR », « Description produits ANG »
  et les prix « prix whosale détaillant », « PVTTC détaillant », « PAHT whosale EU »,
  « PVTTC conseillé EU », « PAHT dollars FOB », « PAHT € FOB/CIF/DDU », « PAHT RENDU ». L'ordre et les
  colonnes en plus sont libres. Feuille non conforme → refusée, avec la liste des colonnes
  manquantes (`checkCollectionSheet`). **Sheet TDH** (Territoire d'Homme) : même structure, avec
  « Références TDH » et « COULEURS TDH » ; la marque Texas est alors choisie toute seule
  (`collectionBrand`). **Saison TDH** (demande du 11/12/2026, calquée sur l'export Texas TDH) :
  code saison `TDH`, « Libellé 2 » = collection (W27), code marque = code de la collection
  (W27 « Hiver 27 » de la liste Marque, sinon 018), tarif `000-TDH`, code produit des
  descriptions `TDH<code>`. La collection vient du nom du fichier (« HIVER 27 » → W27), champ
  « Collection » modifiable à l'écran. MCS : saison = collection (W27), marque 000.
- **Type de la référence** = 4 caractères après le préfixe de 2 lettres (TM**PULL**_W001,
  SM**D201**_C001) ; TDH : préfixe de **3** lettres (THT**PTCH**_101, THR**CHML**_901,
  THT**IMP**_901). Il donne famille stat, sous-famille, famille compta, code NCEE, gamme de
  tailles et poids habituel (le plus fréquent du type ; `ok` si ≥ 80 % et ≥ 2 produits).
  Type jamais vu → premier mot de la désignation, puis libellés des listes Texas trouvés
  dans la désignation / la catégorie (colonne A), puis sous-famille → famille → compta.
- **Encadré « À corriger »** (au-dessus du tableau, `problems.ts` + `problems-card.tsx`) : les
  cases rouges regroupées par sorte (composition à créer dans Texas, composition absente de la
  sheet, couleur sans code, fournisseur absent, origine inconnue, code douane inconnu, tailles
  non comprises, référence incomplète / en double…), chacune avec « ce que ça veut dire » et
  « à faire », et les références concernées (un clic ouvre le produit). Les sortes liées aux
  champs non bloquants (composition, fournisseur, origine, NCEE) ont le niveau `soft` : rouge clair, marquées
  « non bloquant », rangées après les rouges bloquantes. Puis, en orange / bleu,
  sans bloquer : référence au format inhabituel, valeurs devinées à relire, description
  anglaise vide, prix de vente manquant (prix d'achat ACH/ACD vides non listés). Le classement
  se fait d'après les notes de la déduction : changer une note → vérifier `kindOf`.
  Bouton **« Exporter les anomalies (Excel) »** (`anomalySheets`), pour transmettre aux
  collègues : feuille « Par produit » (référence, libellé, fournisseur, ligne de la sheet,
  génération bloquée / possible, anomalies à la suite) et feuille « Détail » (une ligne par
  anomalie : gravité Bloquant / Non bloquant / À relire / Information, précision, ce que ça
  veut dire, à faire), avec filtres. Les « valeurs devinées, à relire » n'y figurent pas.
- **Travail gardé** (23/12/2026, `travail.ts`) : la sheet déposée, la saison, les corrections de
  la fenêtre produit, les cases cochées et les exports Texas du contrôle restent dans le
  navigateur (IndexedDB, une clé par utilisateur). On les retrouve après un changement d'écran,
  un rechargement ou une mise en ligne ; rien ne part au serveur, donc pas de reprise sur un
  autre ordinateur. La date de dépôt est affichée. Déposer une nouvelle sheet repart sans
  correction mais garde les exports Texas ; « Réinitialiser » efface tout.
- **Couleurs barrées** dans la sheet (police barrée sur la case couleur) = variantes
  abandonnées : **non importées**. Si toutes les couleurs d'une référence sont barrées, le
  **produit entier est supprimé** (liste affichée au-dessus du tableau). Lecture du style via
  le XML de la feuille (`strike.ts`) : le fichier est lu avec `cellStyles` + `bookFiles`.
- **Couleur** « Marine 752 » → code 752 vérifié dans CFamCol (famille `000FRA000`
  préférée, coloris bloqués écartés). Sans code → recherche par nom (orange).
- **Tailles** « S au 4XL », « 29 au 44 », « TU », « L et 3XL », « S/M-L/XL-2XL/3XL » →
  gamme + positions début/fin 1-based (XXL = 2XL). Gamme du type d'abord, sinon la gamme la
  plus utilisée qui contient les tailles.
- **Liste des fournisseurs** : code déjà vu sur un produit Texas, sinon liste **Fourniss** (23/12/2026) par
  code, par raison sociale, ou par début de raison sociale (« HESPY » → HEPSY, en orange). Seuls
  le code et la raison sociale sont lus : adresses, contacts et coordonnées bancaires du fichier
  ne quittent pas le navigateur. Le pays du fournisseur n'est pas repris comme origine du produit.
- **Composition** : clé indépendante de l'écriture (`98% coton 2% élasthanne` = `2% EA, 98% CO`)
  comparée aux libellés Composit. Absente → rouge non bloquant : **la créer dans Texas** puis
  redéposer Composit (ou la compléter dans Texas après l'import, la case sortant vide).
  Synonymes compris : AF = autres fibres, lyocell/lyocel = tencel, rayon = viscose, cot = coton,
  « recyclé » ignoré. Le tableau montre le code **et** le texte de la sheet.
  La liste Composit est **commune à toutes les saisons** (saison `000`, 230 compositions au
  30/11/2026). Sur l'hiver 27, 27 compositions n'y existent pas avec ces pourcentages :
  bouton **« Compositions à créer »** → Excel (composition + références concernées) à créer
  dans Texas, puis redéposer Composit.
- **Fournisseur** : code de la sheet (le 1er si « A/B » ; à une lettre près d'un code Texas
  connu → proposé) ; **origine** = origine habituelle du fournisseur dans Texas.
- **Libellé** : colonne **« désignation TEXAS »** de la sheet (seule colonne lue) ; capitalisée, **raccourcie à 40 caractères, espaces compris** (le maximum observé
  dans Texas) → orange. Un libellé saisi à la main de plus de 40 caractères (espaces compris) → rouge.
- Code **déjà présent dans Texas** (produits permanents `AM…`, `RM…` de la saison `000`,
  connus par ExpPFComplements) → **décoché** par défaut. Case en tête du tableau : **tout cocher / tout décocher**
  (lignes affichées par le filtre, hors lignes rouges).
- **Référence répétée plus bas** dans la sheet (lignes **non consécutives**, demande du
  17/12/2026) : ce n'est pas un 2e produit. Seule la **1re occurrence non supprimée** (toutes
  couleurs barrées = supprimée) est reprise, sinon la 1re ; les autres sont ignorées
  (`ignoredRows`) et signalées pour information « Référence répétée plus bas dans la sheet ».
- **Incohérences à vérifier** (demande du 20/12/2026, `coherence.ts`, carte sous « À
  corriger ») : chaque produit de la sheet est comparé aux **produits déjà dans Texas**
  (base `coherenceBase`, calculée par `/api/texas-creation/contexte` → champ `coherence`)
  et aux **autres produits de la sheet**. Rien n'est corrigé, rien ne bloque : on montre
  ce qui sort de l'habitude (erreur possible d'un chef de produit). Sujets :
  - **Catégorie** : un mot du titre presque toujours rangé ailleurs dans Texas (≥ 5
    produits, ≥ 70 %, ce rangement < 10 %) — ex. « pull » = KNI/PUL dans 90 % des cas —
    sauf si un autre mot du titre va avec le rangement (≥ 20 %). Même règle dans la sheet
    (≥ 3 produits, ≥ 75 %) ;
  - **Tailles** : par type de référence (PULL…), comparées en libellés (« S au 4XL ») aux
    saisons récentes de Texas (l'historique 000 si moins de 5 produits récents), puis à la
    majorité des produits du même type dans la sheet ;
  - **Poids** : plus de 2,5 fois au-dessus ou au-dessous du poids médian du type ;
  - **Matière** : le titre annonce laine/lambswool/mérinos, cachemire (sauf chemises et
    accessoires : motif), coton, lin, soie ou cuir, absent de la composition ;
  - **Prix** : coefficients 001/000, 004/002, 002/000 à plus de 15 % de la médiane de la
    sheet ; 000/ACH du simple au double ; achat ≥ wholesale.
  Export Excel « Incohérences ». Essai 20/12 : MCS Hiver 27 → 13 remarques (6 prix d'achat à
  0,50 €, parka S au 3XL, blouson S au 2XL, gants TU, 3 sacs « cuir » en 100 % coton) ;
  TDH → 1 (manteau en 48 au 60).
- **Contrôle après import** (demande du 20/12/2026, `controle.ts`, carte en bas de l'onglet
  Créer) : on dépose l'export Texas **de la saison** (ExpPFTar, avec les tarifs) et, si
  possible, l'export des descriptions (ExpPFComplements) — fichiers lus dans le navigateur,
  rien n'est stocké, la trame et l'apprentissage ne changent pas. GestLog compare à la sheet
  chargée (déduction + corrections faites à l'écran). Résultats :
  - **Produit absent** (séparé des infos absentes le 23/12/2026) : produit de la sheet
    introuvable dans l'export (un produit d'une autre saison = information) ; feuille Excel
    « Produits absents » ;
  - **Info absente** (le produit est dans Texas) : couleur de la sheet absente, tarif absent (regroupés par produit :
    « Prix manquants : 001, 003 », avec le nom et le montant attendu de chacun),
    seulement si ce tarif existe sur au moins un autre produit de l'export. Un tarif absent de
    TOUT l'export est annoncé une fois (« Prix non contrôlés ») : les exports ExpPFTar reçus
    ne contiennent que le 000, même quand la trame importée avait tous les tarifs (23/12/2026),
    description absente ;
  - **Différent** : marque, Libellé 2 (collection, TDH), libellé, familles, gamme et tailles,
    composition, NCEE, origine, poids, fournisseur, couleurs en trop, prix taille par taille
    (regroupés : « 19.37 au lieu de 23 (tailles 1 à 6) »), texte des descriptions. Une valeur
    GestLog devinée est signalée comme telle ; une valeur inconnue de GestLog mais remplie
    dans Texas n'est pas un écart (Texas fait foi) ;
  - **Vide dans Texas** : familles, gamme, composition, NCEE, origine, poids, fournisseur,
    libellé, couleurs, prix d'une taille (« 000 »/« 0 » = vide pour NCEE, origine, poids
    seulement : gamme 000 = mono taille) ;
  - **Incohérent** : code absent des listes Texas déposées, tailles hors gamme, libellé
    > 40 caractères, tarif d'une autre saison, achat ≥ gros ou gros ≥ public (1re taille) ;
  - **Information** : produit de la saison (TDH : de la collection) dans Texas mais pas dans
    la sheet.
  Les produits entièrement **barrés** dans la sheet sont **hors comparaison** (demande du
  22/12/2026), même s'ils existent dans Texas : seul leur nombre est affiché. Une couleur
  barrée d'un produit gardé reste signalée si elle est dans Texas (« couleur en trop »).
- **Texas → sheet** (demande du 23/12/2026, `vers-sheet.ts`, dans la carte du contrôle) : les
  produits de la saison présents dans Texas mais absents de la sheet sont réécrits au format
  de la sheet déposée (mêmes colonnes, même ordre ; une ligne par couleur, une ligne vide entre
  deux produits, une ligne « tailles + prix » si des tailles ont un autre prix). Bouton
  « Copier pour la sheet » (à coller en colonne A) ou fichier Excel ; cases pour choisir.
  - Les mots de la sheet sont repris quand le code Texas y est déjà utilisé (« Marine 752 »,
    fournisseur, composition, rayon) ; sinon le libellé Texas. « Saisie TEXAS » = ok.
  - Les colonnes que Texas ne connaît pas et les colonnes calculées restent vides.
  - Tarif ACH : Texas ne dit pas de quelle colonne il vient. Égal à ACD, il n'est écrit qu'en
    dollars ; sinon il va dans « PAHT € FOB/CIF/DDU », à vérifier.
  - Prix décimaux copiés sous la forme `=3633/100` : lus juste quelle que soit la langue du
    tableur. Le fichier Excel contient de vrais nombres.
  - Une couleur ajoutée dans Texas à un produit déjà dans la sheet n'est pas réécrite ici :
    elle reste signalée par le contrôle.
  Filtre par résultat, clic sur une référence = fenêtre du produit (avec, en haut, toutes les
  remarques du contrôle sur ce produit), **export Excel** (« Produits
  absents », « Par produit », « Détail »). Essai sur l'export TDH (206 produits) et la sheet TDH Hiver 27 :
  24 produits trouvés sur 46 ; l'export ne contient que le tarif 000 ;
  THRCHML_901–903 existent en collection W26 (libellé, tailles, poids, prix différents).

**Colonnes non déduites** : valeur prise par ≥ 90 % des lignes de l'export Texas déposé
(`Gestion du stock = 1`, `Code département CEE = 075`…), sinon « » (l'écriture Texas d'une
case vide). Tout est écrit **en texte** (zéros de tête des codes).

**Export de saison vs export d'historique.** Un ExpPFTar / ExpPFComplements dont **aucune**
ligne n'est dans une vraie saison (lettre + 2 chiffres : S27, W26) est un export d'**historique** :
saison `000` pour MCS (3 064 produits au 30/11/2026), saison `TDH` pour Territoire d'Homme
(206 produits au 07/12/2026, `isHistoryExport`). Il
nourrit l'apprentissage mais **ne remplace pas** une trame déjà tirée d'un export de saison :
ses constantes sont celles d'anciennes fiches (`Transfert … Net = 1` au lieu de 0, département
075 et type d'emballage non majoritaires). Déposer donc **aussi** un export de saison (S27…).
À l'apprentissage, « 000 » (et un poids 0) = **non renseigné** et n'est pas compté (805 fiches
historiques ont un NCEE « 000 ») — sauf la gamme `000` (mono taille).

**Corrections** (fenêtre d'une ligne) : classement → règle `TYPE` (fusionnée champ par champ),
tailles → `TAILLES` (clé `type|texte`), composition → `COMPOSITION` (clé de composition),
couleur → `COULEUR`, fournisseur → `FOURNISSEUR_CODE`, origine → `FOURNISSEUR`. Code produit,
libellé, **prix par tarif**, **descriptions FR/EN** et « Seulement pour ce produit » = saisies
locales non mémorisées. La fenêtre liste aussi, pour info, **toutes** les colonnes de prix de la
sheet (PA HT, gros, PVC, EU…) : seuls les tarifs réglés dans la carte « Tarifs » vont dans la trame. Les règles se
consultent / s'oublient dans l'onglet Référentiels.

**Correspondances saisies à la main** (`correspondance-dialog.tsx`, depuis le 07/12/2026) :
bouton « Ajouter une correspondance » de l'onglet Référentiels (carte Corrections mémorisées),
et boutons « Ajouter la correspondance : <clé> » de l'encadré « À corriger » (pré-remplis avec
le type, le fournisseur, la couleur ou la composition concernés). Mêmes règles que la fenêtre
d'une ligne : pays d'origine d'un fournisseur (`FOURNISSEUR`, clé `supplierKey`), classement
d'un type — familles, NCEE, gamme, poids (`TYPE`, fusionnée), code d'une couleur (`COULEUR`, clé
`norm`), d'une composition (`COMPOSITION`, clé `compositionKey`) ou d'un fournisseur
(`FOURNISSEUR_CODE`). Un code absent de la liste Texas (origines, coloris, compositions,
familles, gammes) est refusé.

⚠️ **À vérifier au premier import réel** :
- Texas exporte ses descriptions **entre guillemets** (`"Pantalon chino…"`, 5 304 / 5 304) ;
  on les réécrit de même. Si Texas les garde littéralement à l'import, retirer les guillemets
  dans `quoteDescription()` (`trames.ts`).
- Avec l'historique + S27 (3 275 fiches, 244 types), sur l'hiver 27 : familles sûres pour
  88/89 références, types d'hiver (PARK, MANT, GANT, BAGS…) trouvés ; reste surtout des
  **compositions absentes de Texas** (58) et des NCEE / poids à relire (ils varient dans un type).

