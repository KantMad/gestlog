# Placement des cartons au dépôt de Sorbiers (« le Tetris ») — spécification

> **Statut : moteur de calcul et écran `/placement-depot` développés** (voir
> `10-guide-ecrans.md`), en ligne depuis le 16/12/2026, avec le plan du dépôt relevé par l'équipe.
> Depuis le 16/12 aussi : **suivi des étagères occupées** et **contrôle du placement** (§12).
> Depuis le 17/12 : **règle du dépôt 2** (§5, règle 7), **anciens cartons** (règle 8) et
> **réassort au milieu du stock déjà rangé** (règle 9).
> Reste : le test de l'import Texas, les règles en attente de validation (❓). Issue de l'atelier Géraldine / Quentin du
> 16/12/2026, **complétée le même jour** par l'analyse d'un cas réel : la packing list
> *SS227 MCS LIZAY LOT 1 PL* et le plan papier de l'allée H fait à la main par l'équipe, avec sa
> feuille de manutention (§9). Les points marqués **❓** restent à faire valider par l'équipe de
> Sorbiers.

## 1. Le problème

À chaque réception, l'équipe de Sorbiers part de la **liste de colisage** (packing list) du
fournisseur et décide à la main, sur papier et en couleurs, **où ranger chaque carton** pour
laisser le moins de trous possible (le dépôt est saturé). Elle tient ensuite une seconde feuille
« n° de colis → casier », puis **ressaisit** les emplacements dans Texas Win.

L'outil GestLog doit :
1. importer la packing list ;
2. **calculer seul** le placement carton par carton ;
3. laisser l'équipe **corriger** (liste + vue étagères en glisser-déposer) ;
4. produire **deux exports** : la **feuille de manutention** et le **fichier d'import Texas**.

GestLog **ne gère pas** les emplacements définitifs : Texas Win reste la référence. GestLog garde
seulement l'**historique des imports** et des placements calculés/corrigés.

## 2. Le dépôt (modèle de données des emplacements)

**Confirmé par le plan papier de l'allée H :**

- Le dépôt est fait d'**allées** (rangées) nommées par une lettre, **simple ou doublée** :
  ordre de parcours **A, AA, B, BB, … H, HH, I, II, J, JJ, …** (« HH » = « H petit h »).
- Une allée est une suite de **colonnes**. Une colonne a **5 étagères superposées**.
- **Chaque étagère a son numéro**, et la numérotation est **continue, colonne après colonne,
  de bas en haut** :
  - colonne 1 : H01 (au sol) → H05 (en haut) ;
  - colonne 2 : H06 (au sol) → H10 (en haut) ;
  - colonne 3 : H11 → H15, etc.
  Donc pour un numéro *n* : **colonne = ⌈n / 5⌉**, **étage = ((n − 1) mod 5) + 1**
  (1 = sol, 5 = haut). C'est ce qui permet d'appliquer la règle de réserve en hauteur.
- Chaque étagère (1,20 m × 40 cm de haut × 60 cm de profondeur) a **3 positions** vues de face :
  **G** (gauche), **M** (milieu), **D** (droite).
- Une **colonne = 15 places** de cartons 60 × 40 × 40 (5 étagères × 3).

✅ **Plan du dépôt reçu (feuille manuscrite de l'équipe, 16/12/2026)** : chaque allée va de
**01 à 35** (ou **01 à 30** : A, F, FF, G, KK), allées **A, AA… Q, QQ** (34 allées). Ce sont des
**numéros d'étagère** : 35 = **7 colonnes** de 5 étagères = **105 cartons** de 40 cm par allée
(30 = 6 colonnes, 90 cartons). Le « 525 cartons pour la rangée H » de l'atelier était donc faux
(35 × 15 comptait 35 colonnes). Toutes les bornes sont des multiples de 5 : les poteaux retirent
des colonnes entières. ❓ Allée **K** : « 35 » écrit par-dessus un autre chiffre, à vérifier.
Conséquence pour Lizay lot 1 (162 cartons depuis H01) : l'allée H est pleine (105), la suite va
en **HH01 → HH19** ; prochain départ **HH20**.

**Table à créer** (alimentée par le fichier Excel du plan, §8) :

| Champ | Exemple | Rôle |
|---|---|---|
| `row` | `H`, `HH` | lettre(s) de l'allée |
| `start` / `end` | `1` / `35` | premier et dernier **numéro d'étagère** utilisable |
| `order` | calculé | ordre de parcours A, AA, B, BB… |
| `active` | oui | allée utilisable par l'algorithme |

Les colonnes amputées par des **poteaux** se traduisent par des bornes plus courtes (ou des numéros
manquants : ❓ à voir sur le plan). Les emplacements atypiques (« axe 25 », E18, E24…) **ne sont
pas dans la table** : l'équipe les gère à la main.

## 3. La packing list (format réel)

Exemple : *SS227 MCS LIZAY LOT 1 PL.xlsx*, onglet **« Packing list MODEL »** (il existe aussi un
onglet « Packing list WK » identique sans les lignes de sous-total).

- **En-tête** : fournisseur, `Cartons` (170), **`Carton dimension` (`60*40*40`)**, date…
- **Double ligne de titres** : une ligne porte les tailles lettres `S M L XL 2XL 3XL 4XL`, la
  ligne du dessous porte `Box number | Client | FULL MCS PRODUCT REF | COLOR CODE | DESCR COLOR`
  puis les **tailles chiffrées du col** (`29 30 31 32 33 34 36`), `Qty`, poids, **`Dimensions`**.
  → Il faut lire les **tailles lettres** de la ligne du dessus (c'est ce que l'équipe utilise).
- **Bas (jeans, pantalons, shorts)** — cas *27SS RASEN LOT 1 PL* : même trame, lettres
  `TU XS S … 4XL` au-dessus de `27 28 29 … 36`, puis `38 40 42 44 46` **sans lettre**. Pour un
  bas, ce sont les **chiffres** qui sont les vraies tailles. Choix **par référence**, et
  **c'est le catalogue GestLog qui décide** (depuis le 17/12/2026, l'équipe n'a plus de
  choix) : la grille `Product.sizeScale` de la référence (`/api/placement-depot/grilles`) est
  en chiffres → lecture en chiffres ; en lettres → en lettres. Une référence absente du
  catalogue retombe sur la règle automatique (une quantité dans une colonne sans lettre, 38,
  40… → chiffres) et l'écran la signale en orange. Le récapitulatif est lu avec la même grille.
  - Une taille lue hors de la grille du catalogue = **erreur** dans la carte Contrôle.
  - Un placement enregistré avec de mauvaises tailles est **corrigé à l'ouverture**
    (`alignSizesToCatalogue`, correspondance de la trame MCS TU=27, XS=28, S=29, M=30, L=31,
    XL=32, 2XL=33, 3XL=34, 4XL=36), puis réenregistré.
  - Pourquoi : le 17/12, l'équipe a enregistré Rasen avec les tailles en lettres (écran ouvert
    avant la correction du 16/12, ou sélecteur « Grille » laissé sur « lettres »). Le
    sélecteur a été supprimé.
  - Rasen : les 16 références en chiffres.
- **Une ligne par carton** (`Box number`), une référence-couleur par ligne ; des **lignes de
  sous-total** sans n° de carton entre chaque référence-couleur (à ignorer).
- **Cartons préparés pour un client** : colonne `Client` remplie (MAVIV, VICVEN…). Un même n° de
  carton se répète sur plusieurs lignes (plusieurs références dans le carton). **Ils ne sont pas
  rangés en stock** : 170 cartons − 8 cartons clients = **162**, le chiffre donné par Géraldine.
  → À **exclure** du placement (et à lister à part à l'écran).
- Le **format du carton** est donné par la packing list (`Carton dimension` et colonne
  `Dimensions` par carton) : pas besoin de le deviner.

Le lecteur « Packing List » existant (réceptions, `08-fonctionnalites.md`) reconnaît déjà
`FULL MCS PRODUCT REF` / `COLOR CODE` et les colonnes de tailles ; il **additionne** les quantités
par taille. Le placement a besoin de la vue **par carton** : nouvelle lecture qui garde
`Box number`, `Client`, `Dimensions`, et la liste des tailles présentes dans chaque carton.

## 4. Les cartons pris en charge (périmètre 80/20)

| Format | Hauteur | Cartons par étagère | Produits |
|---|---|---|---|
| 60 × 40 × 40 | 40 cm | **3** (1 par position G/M/D) | chemises, hauts |
| 60 × 40 × 20 | 20 cm | **6** (2 empilés par position) | pantalons, t-shirts |

**Hors périmètre** (placés à la main) : accessoires, grandes tailles (TG), pièces à manches en
cartons non standards, et les **cartons préparés pour un client**. À réexaminer si leur volume
s'avère important.

## 5. Règles de placement (algorithme)

Paramètres saisis à chaque calcul :
- **Emplacement de départ obligatoire** (ex. `H01`, `H56`, `MM01`) : l'équipe garde la main sur la
  zone (hauts d'un côté, bas de l'autre).
- **Option « regrouper les couleurs d'une même référence »** (oui/non) ❓. Sur le plan réel, les
  couleurs d'une même référence **ne sont pas** côte à côte (ex. C026 couleur 001 en colonne 1,
  couleur 714 en colonne 2) : le remplissage des colonnes passe avant. Défaut proposé : **non**.

Règles observées sur le plan réel (§9), par ordre de priorité :
1. **Une référence-couleur reste groupée** : tous ses cartons sont contigus, et **de préférence
   dans une seule colonne** (aucune référence-couleur ne déborde sur la colonne voisine sur le
   plan Lizay).
2. **Remplissage colonne par colonne, de bas en haut** (H01 → H05, puis H06…), et dans une
   étagère de gauche à droite (G, M, D). Une référence peut finir au milieu d'une étagère : la
   suivante commence à la position libre (ex. H13 : G et M = C034/213, D = C005/301).
3. **Pas de trous — le « Tetris »** : l'ordre de la packing list **n'est pas** respecté. On choisit
   les références-couleurs qui **remplissent exactement les 15 places** d'une colonne (8 + 7,
   8 + 6 + 1 trou, 3 + 6 + 6…). C'est un problème de **rangement en boîtes** (*bin packing*) :
   boîtes = colonnes de 15 places, objets = références-couleurs de *k* cartons.
4. **Dans une référence-couleur, la « suite » d'abord** : un carton par taille, **dans l'ordre de la
   grille** (`Product.sizeScale`, triée par `sortSizeScale`), du plus petit au plus grand ; un
   carton multitaille compte pour sa **plus petite taille** (ex. S/M avant M). Puis **les cartons
   en double** (deuxième L, deuxième XL…), regroupés à côté de la suite.
   *Ex. C006/6 (8 cartons) : H02 = S/M, M, L ; H03 = XL, 2XL, 3XL/4XL ; doubles L et XL en H01.*
5. **Réserve en hauteur** ❓ : Géraldine souhaite que les doubles aillent **de préférence sur
   l'étagère du haut (étage 5)**, à défaut celle du bas (étage 1), pour moins de manutention. Sur
   le plan Lizay, les doubles sont tantôt au sol (H01), tantôt juste après la suite (H13, H18) :
   la règle n'est **pas encore appliquée** à la main. À valider avant de la coder ; en attendant,
   les doubles vont **juste après la suite**.
6. **Débordement** : arrivé au bout d'une allée, on enchaîne sur l'allée suivante de la table
   (H → HH → I…), sans saisie manuelle.
7. **Dépôt 2** (règle donnée par Quentin le 17/12/2026) : **2 cartons maximum d'un même
   produit-couleur-taille en rayon**. Les cartons en plus vont au **dépôt 2** et ne prennent pas
   de case. *Ex. Rasen : 4 cartons du même jean en 32 → 2 en rayon, 2 au dépôt 2.*
   - Seuls les cartons **d'une seule taille** comptent ; un carton multitaille reste en rayon.
   - On garde en rayon les **plus petits numéros de colis** ; les suivants partent au dépôt 2.
   - Rasen lot 1 : 32 cartons sur 212 au dépôt 2 (456 pièces). Lizay lot 1 : aucun.
   - `splitDepot2` / `MAX_CARTONS_PER_SKU = 2` (option `maxPerSku` du calcul).
8. **Réassort : anciens cartons** (décidé le 17/12/2026). Personne ne sait ce qui reste au
   dépôt avant l'arrivage : l'équipe le compte et le saisit à l'écran, dans la grille **« Stock
   restant au dépôt »** (une ligne par référence-couleur de la packing list **en stock dans
   GestLog**, une case par taille **en stock**, avec les pièces en stock ; un carton entamé compte
   pour un carton). Le stock vient de `StockEntry` (synchro TIO), renvoyé par
   `/api/placement-depot/grilles` avec les grilles (`stock: { "REF|COULEUR": { taille: pièces } }`) ;
   stock injoignable → toutes les références sont proposées. Décidé le 17/12/2026 : « seulement
   ceux où il y a effectivement du stock ».
   - **RCP / stock prévendu** (21/12/2026) : `StockEntry` est le **dispo à la vente** de TIO,
     pas le stock réel. Pour un produit permanent tout prévendu, la taille est à 0 alors que des
     cartons sont au dépôt. D'où l'interrupteur **« Toutes les tailles (stock déjà prévendu) »**
     (grille entière, « 0 dispo ») et **« Ajouter une référence »** (recherche catalogue,
     `GET /api/placement-depot/produits?q=` → référence + couleur, grille entière, ligne « hors
     packing list »). Une référence hors packing list reste dans la grille tant qu'elle a des
     anciens cartons (ils sont enregistrés dans le lot). Un carton saisi sur une taille à 0 dispo
     est entouré en orange (rappel, pas une erreur). Le moteur range les anciens cartons d'une
     référence absente de l'arrivage comme un groupe normal (test dédié). Le stock d'avant l'outil
   est **déplacé** pour rejoindre l'arrivage : on ne saisit pas où il est, l'outil lui donne une
   case.
   - Un ancien carton = `Carton` avec `stock: true`, n° négatif (« Stock 1 »), une ou
     plusieurs tailles, 0 pièce (`stockCarton`, `nextStockBox`). Il entre dans le groupe de sa
     référence-couleur, à sa place dans l'ordre des tailles (**au milieu des nouveaux**).
   - **Dépôt 2** : les anciens sont gardés en rayon **en premier** (`boxOrder` : Stock 1, 2…
     puis les colis) ; ce sont les nouveaux cartons en trop qui partent au dépôt 2.
   - **Carton multi-tailles** (23/12/2026) : bouton « + Multi-tailles » au bout de chaque ligne de
     la grille, ou plusieurs tailles cochées dans « Carton en plus ». Les nombres de la grille ne
     comptent que les cartons d'une seule taille. Comme les colis mélangés de l'arrivage, il
     échappe à la règle des 2 cartons (jamais au dépôt 2). Les tailles d'un ancien carton posé se
     modifient en le sélectionnant dans la vue Étagères (`withStockSizes`), il garde sa case.
   - **Carton en plus** (glisser-déposer) : dans la vue Étagères, choisir référence-couleur et
     taille(s) (mêmes produits et tailles que la grille), puis glisser la puce sur une case (ou la
     toucher, puis toucher la case). Pour ajouter un seul carton sans tout recalculer.
     - case vide : il s'y pose ;
     - case prise par ce placement : il **s'insère** et les cartons suivants avancent d'une case
       chacun, dans l'ordre de rangement, jusqu'à la première case vide (cases des autres lots
       et cases manuelles sautées) — `insertWithShift`. Le carton inséré garde la liste des
       cartons poussés (`Placement.shifted`) ;
     - **retrait** : croix sur le carton en pointillé (vue Étagères), corbeille (vue Liste), ou
       baisse du nombre dans la grille. S'il avait été inséré, les cartons qu'il avait poussés
       reculent d'une case (`removeAndClose`) : le placement revient comme avant.
   - Le contrôle ne les compte ni dans les colis ni dans les pièces de la packing list ; un
     ancien carton sans casier est une erreur (« clique sur Recalculer, ou glisse-les »).
   - Feuille de manutention : onglet **« Anciens cartons »** (référence, couleur, taille, case
     ou DÉPÔT 2, `stockMoves`) ; l'onglet Manutention ne liste que les colis.
   - Les cartons **déjà rangés par l'outil** ne se saisissent pas dans la grille : voir règle 9.
9. **Réassort de produits déjà rangés par l'outil : faire de la place au milieu** (décidé le
   17/12/2026 : « il faut lui faire de la place au milieu »). `src/lib/placement-reassort.ts`.
   - Le stock existant = les cartons des **autres placements enregistrés** encore au dépôt
     (API occupation : référence, couleur, tailles, case exacte). Il compte pour le **dépôt 2**
     (`alreadyInShelf`, gardé en rayon en premier).
   - Pour chaque référence-couleur de l'arrivage déjà en rayon, deux solutions calculées sur le
     parcours complet du dépôt (`fullWalk`, de A01 à la fin) :
     - **décaler** (par défaut) : les nouveaux cartons prennent les cases juste après le groupe ;
       les cartons qui y étaient glissent d'autant, dans l'ordre, jusqu'à absorber des cases
       vides (comme des livres sur une étagère). Chaque référence reste d'un bloc ;
     - **déplacer** : le groupe entier (anciens + nouveaux) part vers la première suite de cases
       libres assez longue (à partir du groupe, sinon depuis le début du dépôt).
     L'écran affiche le nombre de cartons à bouger pour chacune ; l'équipe choisit (recalcul).
   - Les cases **marquées à la main** (contenu inconnu) et celles d'un carton d'un autre format
     ne bougent jamais : le décalage passe par-dessus.
   - Le reste de l'arrivage suit le « Tetris » habituel à partir du départ choisi
     (`computeWithReassort`).
   - **Déplacements** : liste ordonnée (on ne pose un carton que sur une case déjà vidée),
     onglet « Déplacements (avant) » en tête de la feuille de manutention. Tant qu'ils ne sont
     pas validés, l'écran montre ces cartons en gris « déplacé » à leur case d'arrivée. Bouton
     **Valider les déplacements** → `POST /api/placement-depot/deplacements` met à jour les
     cases dans les autres lots, tout ou rien (409 si un carton n'est plus à la case attendue).
   - Contrôle : un groupe réassorti n'est pas contrôlé comme un groupe neuf ; un avertissement
     dit où il est rangé et combien de cartons ont bougé.

Le calcul doit être **déterministe** (même import + mêmes paramètres = même résultat) et testé
comme logique pure (`src/lib/placement-sorbiers.ts` + tests), sur le modèle des autres libs. **Cas
de test de référence : le plan Lizay du §9** — l'algorithme doit faire au moins aussi bien
(nombre de trous) sur les mêmes cartons.

## 6. Écran GestLog

Écran prévu : **Placement dépôt** (menu Répartition & expédition ; il a remplacé l'ancien écran Emplacement stock, retiré le 17/12/2026),
accessible au compte entrepôt.

1. **Importer** une packing list (xlsx) → aperçu des cartons lus, cartons clients mis à part.
2. **Paramétrer** : emplacement de départ, regroupement des couleurs.
3. **Calculer** → deux vues synchronisées :
   - **Étagères à plat** (vue principale, comme le papier) : une colonne = 5 étagères empilées,
     numéro sous chaque étagère, 3 cases G / M / D (doublées pour les cartons de 20 cm). Dans
     chaque case : **n° de carton + taille(s)** ; couleur de fond par référence-couleur, avec la
     **légende** des références-couleurs en haut. **Glisser-déposer** un carton sur un autre
     **échange** leurs places (comme les applis sur un téléphone).
   - **Liste** : par carton, n° de colis, référence, couleur, taille(s), nombre de pièces,
     **casier modifiable** (champ texte, ex. `H12G`).
4. **Enregistrer** (sauvegarde en base, reprise possible sur un autre poste).
5. **Exports** (§7).
6. **Historique** des imports précédents (comme les « Lots enregistrés » de l'ancien écran Emplacement stock).

## 7. Les deux exports

### Feuille de manutention (impression, rangement physique)
- Reprend la feuille actuelle de l'équipe : **deux colonnes `N° Colis | Casier`**, une ligne par
  carton, **triée par n° de colis**, en deux blocs côte à côte sur la page (1-36, 37-72…).
- **Casier = allée + numéro d'étagère sur 2 chiffres + position** : `H03G`, `H01M`, `H02D`
  (écrit « H 03 G » à la main).
- Format Excel/PDF imprimable (grand format possible).
- Les cartons du **dépôt 2** y figurent avec le casier `DÉPÔT 2`, et un onglet « Dépôt 2 » les
  liste par produit-couleur-taille. Ils ne sont **pas** dans l'export Texas (EmpStk) : emplacement
  au dépôt 2 à définir.

### Import Texas Win
- **Une ligne par référence-couleur** (Texas ne descend pas à la taille), **sans** G / M / D.
- Quand une référence-couleur occupe plusieurs étagères, on écrit **le nom complet de chaque
  étagère séparé par `/`** : `H01/H02/H03` (et non la notation abrégée `H1/2/3` ou `EE22/23` que
  l'équipe utilise à la main). ❓ Avec ou sans le zéro (`H01` ou `H1`) dans Texas : regarder
  comment les emplacements actuels y sont écrits (l'exemple Texas connu est `AA16`).
- **Réutiliser l'export `EmpStk.csv` existant** (`src/lib/emplacement-stock.ts`, ancien écran
  Emplacement stock, retiré) : `Code dépôt;Saison+Code produit;Coloris;Emplacement`.
  - **Ligne d'en-tête** (21/12/2026) : l'import Texas commence à la ligne 2, le fichier commence
    donc par `Code Depot;Code Saison et Code Produitfini;Code Coloris;Emplacement`
    (`EMPSTK_HEADER`, sans accents car le fichier part en UTF-8).
  - **Saison : toujours `000`** dans EmpStk.csv (décision Quentin, 21/12/2026) — ex.
    `000;000SMD201_D140;220;H01`. Constante `EMPSTK_SEASON` ; il n'y a plus de champ Saison à
    l'écran. La saison devinée de la packing list (`guessSeason`) n'est gardée que sur le lot
    enregistré, pour information.
  - ⚠️ Aujourd'hui `cleanCode()` **supprime le `/`** et l'export écrit **une ligne par
    emplacement**. À trancher en testant Texas : (a) une seule ligne `…;H01/H02/H03` (il faudra
    garder le `/`), ou (b) plusieurs lignes pour la même référence-couleur — **vérifier que Texas
    ne garde pas seulement la dernière**.

## 8. Questions ouvertes et prérequis

| # | Question / prérequis | Qui | État |
|---|---|---|---|
| 1 | Numérotation des étagères | — | ✅ réglé par le plan papier (§2) |
| 2 | Exemple réel de packing list par carton | Géraldine | ✅ reçu (Lizay lot 1) |
| 3 | Format du carton | — | ✅ donné par la packing list |
| 4 | **Plan du dépôt** : par allée, premier et dernier numéro d'étagère | Équipe | ✅ reçu le 16/12 (§2), intégré comme plan par défaut ; allée K à vérifier |
| 5 | Les couleurs d'une même référence doivent-elles être côte à côte ? (le plan réel dit non) | Équipe Sorbiers | ⏳ |
| 6 | Les doubles d'une taille : en haut (étage 5), en bas, ou juste après la suite ? | Équipe Sorbiers | ⏳ |
| 7 | Les cartons préparés pour un client (MAVIV, VICVEN…) : bien exclus du rangement ? | Équipe Sorbiers | ⏳ |
| 8 | Texas : `H01/H02/H03` dans un seul champ, ou une ligne par étagère ? `H01` ou `H1` ? | Test Quentin | ⏳ |

## 9. Cas réel de référence : Lizay lot 1, allée H

Plan papier fait à la main par l'équipe (photo du 16/12/2026), confronté à la packing list :
**67 cartons placés sur les 162** (le plan était en cours). Chaque case : n° de carton → référence
couleur, taille(s) d'après la packing list.

| Étagère | G | M | D |
|---|---|---|---|
| H01 | 4 · C006/6 L | 2 · C006/6 XL | *(vide)* |
| H02 | 7 · C006/6 S/M | 5 · C006/6 M | 3 · C006/6 L |
| H03 | 1 · C006/6 XL | 6 · C006/6 2XL | 8 · C006/6 3XL/4XL |
| H04 | 76 · C026/1 S/2XL | 74 · C026/1 M | 73 · C026/1 L |
| H05 | 75 · C026/1 XL | 78 · C026/1 3XL/4XL | 77 · C026/1 L/XL |
| H06 | 43 · C034/507 S/XL | 45 · C034/507 M/2XL/4XL | 44 · C034/507 L/3XL |
| H07 | 69 · C026/714 S/M/XL | 67 · C026/714 M | 64 · C026/714 L |
| H08 | 66 · C026/714 XL | 68 · C026/714 2XL/3XL/4XL | 65 · C026/714 L |
| H09 | 118 · C018/700 S/2XL | 117 · C018/700 M | 116 · C018/700 L |
| H10 | 115 · C018/700 XL | 120 · C018/700 L/3XL | 119 · C018/700 M/XL/4XL |
| H11 | 14 · C034/213 S/3XL | 13 · C034/213 M | 12 · C034/213 L |
| H12 | 10 · C034/213 XL | 16 · C034/213 2XL | 15 · C034/213 M/4XL |
| H13 | 11 · C034/213 L | 9 · C034/213 XL | 21 · C005/301 XL |
| H14 | 26 · C005/301 S/L | 23 · C005/301 M | 22 · C005/301 L |
| H15 | 25 · C005/301 XL/4XL | 24 · C005/301 2XL | 27 · C005/301 M/3XL |
| H16 | 41 · C003/819 S/M | 40 · C003/819 M | 37 · C003/819 L |
| H17 | 35 · C003/819 XL | 39 · C003/819 2XL | 42 · C003/819 M/2XL/3XL/4XL |
| H18 | 38 · C003/819 L | 36 · C003/819 XL | 32 · C005/213 XL |
| H19 | 34 · C005/213 S/M/3XL | 33 · C005/213 L/4XL | 29 · C005/213 L |
| H20 | 28 · C005/213 XL | 31 · C005/213 2XL | 30 · C005/213 M |
| H21 | 99 · C039/752 S/XL/2XL/4XL | 96 · C039/752 M | 94 · C039/752 L |
| H22 | 92 · C039/752 XL | 97 · C039/752 2XL | 98 · C039/752 M/3XL |
| H23 | 95 · C039/752 L | 93 · C039/752 XL | *(vide)* |

(Toutes les références sont `SMCHML_…`.) Remplissage par colonne : colonne 1 = 8 + 6 (+ 1 trou),
colonne 2 = 3 + 6 + 6, colonne 3 = 8 + 7, colonne 4 = 8 + 7 : **un seul trou sur 60 places**.

La feuille de manutention correspondante porte par exemple : 1 → `H03G`, 2 → `H01M`, 3 → `H02D`,
43 → `H06G`, 64 → `H07D`, 65 → `H08D`.

Export Texas attendu pour ces références : C006/6 → `H01/H02/H03`, C026/1 → `H04/H05`,
C034/213 → `H11/H12/H13`, C005/301 → `H13/H14/H15`, etc.

⚠️ La packing list n'est **pas** versionnée dans le repo (elle contient des coordonnées de
personnes). Pour les tests, en tirer un jeu de données anonymisé (n° carton, référence, couleur,
tailles).

## 10. Le moteur de calcul (fait le 16/12/2026)

`src/lib/placement-sorbiers.ts` (logique pure) + `placement-sorbiers.test.ts` (64 tests) +
`placement-sorbiers.fixture.ts` (la packing list Lizay, en-tête société retiré, boutiques
anonymisées).

| Fonction | Rôle |
|---|---|
| `parsePackingListCartons(feuille, { grids })` | un carton par `Box number` ; cartons boutique / mélangés / vides dans `excluded` |
| `alignSizesToCatalogue(lot, grids)` | remet les tailles d'un placement enregistré dans la grille du catalogue |
| `columnsFrom(allées, départ, pile, occupées?)` | les colonnes de places à partir du départ, allée après allée, cases occupées sautées |
| `computePlacement(cartons, { start, rows, maxHolesPerColumn, occupied, maxPerSku })` | le placement : `placements`, `holes`, `otherFormat`, `unplaced`, `depot2`, `nextFree` |
| `stockCarton`, `nextStockBox`, `boxLabel`, `stockMoves` | anciens cartons (règle 8) |
| `planReassort`, `computeWithReassort`, `fullWalk` (`placement-reassort.ts`) | réassort de produits déjà rangés (règle 9) |
| `splitDepot2(cartons, max = 2)` | règle du dépôt 2 : `shelf` (en rayon) / `depot2` (3ᵉ carton et suivants d'une même taille) |
| `orderGroupCartons` | ordre dans une référence-couleur : la suite des tailles, puis les doubles |
| `moveCarton(placements, n°, "H12D")` | correction manuelle ; sur une place occupée, les deux cartons s'échangent |
| `handlingSheet(placements, depot2?)` / `texasLocations` | les deux exports (`H03G` ou `DÉPÔT 2` ; `H01/H02/H03`) |
| `checkPlacement({ cartons, excluded, control, placements, … })` | le contrôle du §12 : `issues` (erreurs / avertissements), compteurs |
| `firstFreeShelf`, `parseShelfRange`, `releasedAfterEdit` | occupation du dépôt (§12) |

**Comment il remplit** : colonne par colonne, il prend les références-couleurs dont la somme
remplit le mieux la place libre (calcul exact du meilleur sous-ensemble, en préférant l'ordre de la
packing list en cas d'égalité). S'il reste **2 places vides ou moins**, il les laisse
(`maxHolesPerColumn`) ; au-delà, il commence la référence suivante, qui continue dans la colonne
d'à côté. Le format (40 ou 20 cm) est celui de la majorité des cartons ; les autres vont dans
`otherFormat`. Les cartons de 20 cm s'empilent par deux (`H03G-bas`, `H03G-haut` ❓ écriture à
valider).

**Résultat sur Lizay lot 1** (départ H01) : **162 cartons placés, 0 trou**, chaque
référence-couleur dans une seule colonne. Avec une allée sans fin : H01 → H54. **Avec le vrai
plan** (H = 35 étagères) : H01 → H35 (105 cartons) puis HH01 → HH19 (57), prochain départ
**HH20G**. (Le plan papier laisse 1 trou sur les 60 premières places.)

**Pas encore fait** : l'option « regrouper les couleurs d'une même référence » (question 5 —
le plan réel ne les regroupe pas) et la règle de réserve en hauteur (question 6).

## 11. Découpage proposé

1. ✅ Table des emplacements + import du plan Excel.
2. ✅ Lecture d'une packing list **par carton** (format §3, cartons clients exclus).
3. ✅ Algorithme pur + tests sur le cas Lizay (règles 1 à 4 et 6) ; règle 5 une fois validée.
4. ✅ Écran étagères + liste, sauvegarde, historique, feuille de manutention (+ onglet Plan).
5. ✅ Export Texas, les deux formats (choix à l'écran en attendant le test de la question 8).
6. ✅ Glisser-déposer dans la vue étagères (et toucher-toucher sur téléphone).
7. ✅ Suivi des étagères occupées et contrôle du placement (§12).

## 12. Étagères occupées et contrôle (ajouté le 16/12/2026)

### Étagères occupées

L'unité est la **case** (`H03G` : allée + étagère + G/M/D ; pour les cartons de 20 cm, une case
prise en bas ou en haut compte comme prise). Une case est occupée si :

- un carton d'un **placement enregistré** y est rangé et n'est **pas sorti** du dépôt
  (`PlacementBatch.releasedBoxes`) ;
- ou elle a été **marquée à la main** (`WarehouseManualOccupancy`) : stock rangé avant l'outil.

Au calcul, les cases occupées sont **sautées** (`columnsFrom`), le lot à l'écran ne se bloque pas
lui-même. À l'écran : cases grises dans la vue Étagères, déplacement refusé vers une case prise,
départ conseillé = **première étagère entièrement libre** après le dernier placement.

Libérer : bouton **Sorti** d'un placement enregistré (tous ses cartons ; **Remettre** l'annule),
ou plage d'étagères « H01-H20 » / « H » → **Libérer** (cases saisies à la main + cartons des lots
rangés là). Un carton sorti puis **déplacé** à l'écran reprend une case (`releasedAfterEdit`).
API : `GET/POST /api/placement-depot/occupation`.

### Contrôle du placement (carte « Contrôle »)

Recalculé à chaque correction. **À corriger** (rouge) / **À savoir** (orange, avec la raison).

1. **Colis** : nombre de cartons annoncé en tête (« Cartons 170 ») = cartons lus ; numéros
   manquants dans la suite 1…N ; cartons sans casier (plan épuisé) ; autre format ; carton rangé
   deux fois ou absent de la packing list.
2. **Pièces** : colonne `Qty` de chaque ligne = somme des tailles lues (sinon une colonne de taille
   a été ratée) ; ligne **TOTAL** = pièces lues ; **récapitulatif** sous le total comparé
   **taille par taille** pour chaque référence-couleur (cartons rangés + mis de côté) ; pièces
   rangées + de côté = pièces lues.
3. **Cases** : deux cartons dans la même case, case hors plan, case déjà occupée ; plus de 2
   cartons d'une même taille en rayon (remis à la main) → avertissement « dépôt 2 ». Les pièces
   du dépôt 2 entrent dans le bilan : rangées + dépôt 2 + de côté = pièces lues.
4. **Regroupement**, par référence-couleur, avec la raison :
   - sur plusieurs colonnes : plus de cartons qu'une colonne ; colonne en partie occupée par un
     autre lot ; départ au milieu d'une colonne ; fin d'allée ; ou coupée faute d'autre combinaison
     remplissant la colonne sans dépasser les vides tolérés ;
   - pas d'un seul bloc, case vide au milieu, tailles pas dans l'ordre, hors du parcours :
     **déplacé à la main** (le calcul automatique ne produit jamais ces cas) ;
   - cartons de la référence restés hors étagères (autre format, plus de place).

Lizay lot 1 avec le vrai plan : **aucune erreur ni avertissement** (170 colis, 5 317 pièces,
récapitulatif identique taille par taille). Le contrôle (`control`) est enregistré avec le lot.
