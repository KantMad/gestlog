# 04 — Sources de données & n8n

GestLog **ne lit pas TIO directement en prod**. Un orchestrateur **n8n** lit la source,
transforme, et **pousse** vers les endpoints `/api/sync/*` de GestLog.

## Les 3 systèmes externes (qui édite quoi)

| Système | Éditeur | Rôle | Comment il arrive dans GestLog |
|---|---|---|---|
| **TIO** | société **Tech in Touch** | Outil de **prise de commande B2B** (les commerciaux/agents saisissent les commandes) + PIM produit | **Flux automatique** : un **n8n hébergé sur un serveur OVH** lit la base MySQL TIO et pousse vers `/api/sync/*`. Les commandes clients issues de TIO sont taguées `source = TIO`. |
| **Texas Win** | société **Asti** | **ERP** : après validations/corrections, produit les **vraies** données de commande | **Import manuel** (écran Import → onglet « Commandes clients (Texas) ») → taguées `source = TEXAS`. C'est la **source de vérité** pour la répartition et les stats (cf. [`08-fonctionnalites.md`](08-fonctionnalites.md), section double-source). |
| **WooCommerce** (+ Brevo) | site e-commerce MCS | Ventes **BtoC** | Synchro Woo → module BtoC (cf. [`07-btoc-brevo.md`](07-btoc-brevo.md)). |

> **Double-source B2B (essentiel) :** une même saison peut contenir des commandes **TIO**
> (archive, prise de commande) **et Texas** (vérité ERP). Tous les écrans B2B lisent
> **Texas si la saison a des commandes Texas avec des lignes, sinon TIO** (repli), via `resolveOrderSource(seasonId)`
> (`src/lib/order-source.ts`). Détails : [`08-fonctionnalites.md`](08-fonctionnalites.md).

## Source TIO (MySQL)

**TIO** (éditeur **Tech in Touch**) est le système source B2B (prise de commande + PIM).
Base MySQL, tables préfixées **`lng_`**. Accès via les credentials MySQL configurés **dans
n8n** (credential « MySQL account »). Le **n8n est hébergé sur un serveur OVH** (distinct du
VPS GestLog) ; ses workflows lisent TIO, transforment, et poussent vers `/api/sync/*`.

Tables/clés utiles :
- **`lng_product`** : produit. `sku` (= `reference`), `label_fr` (désignation), **`prices`**
  (JSON, tableau par **catalogue de prix**), `size_type_id`, `status`, `fl_deleted`.
- **`lng_product_variation`** : variations `color_id` / `size_id` / `ean` / `stock`.
- **`lng_content`** : table de libellés multi-usages, filtrée par `page`. `slug` = code,
  **`text2`** = libellé affichable. Exemples de `page` : `color_product` (couleurs),
  `size_product` (tailles), `cat_product` / `subcat_product` (catégories),
  `size_type_product`.
- **`lng_product_item`** : rattachements produit↔catégories (`type_item='subcats'`).

### Décodages importants (durement établis)
- **Prix** : `lng_product.prices` est un tableau d'entrées par catalogue
  `{id, min_price, max_price, min_retail_price, max_retail_price}`. Le **catalogue id=209**
  est le **tarif public de référence** → `min_retail_price` = **prix de vente public**,
  `min_price` = **coût/prix de gros**. Repli sur la 1ʳᵉ entrée non nulle si 209 absent.
- **Couleur** : pour une variation, `lng_content` (page `color_product`) donne
  `slug` = **code** ("213") et `text2` = **nom** ("Chocolat"). Même mécanique pour tailles
  et catégories.
- **TVA** : **absente de TIO** → on applique **0.20** par défaut (choix métier).

## Instance n8n

- URL : **`centralway.pro`**. Webhooks sous `https://centralway.pro/webhook/<path>`.
- Outillage : MCP **`n8n-mcp`** (lecture/écriture des workflows depuis Claude :
  `n8n_get_workflow`, `n8n_update_partial_workflow`, etc.).
- Chaque workflow « push » envoie vers GestLog en **HTTP POST** avec l'en-tête
  **`x-api-key: <SYNC_API_KEY>`** (la même clé que dans le `.env` GestLog).

### Workflows connus

| Workflow | ID | Rôle | Déclencheurs |
|---|---|---|---|
| **GestLog — Sync produits + EAN** | `NvAbzIgKKw5OvTk1` | Lit `lng_product` + variations, transforme (prix cat. 209, couleur code+nom, catégories, tailles) → POST `/api/sync/products`. Remplit `Product` + `ProductSizeEan`. | Schedule **quotidien 05 h 05** + webhook **GET `/webhook/gestlog-test-products`** (test manuel) |
| **GestLog — Sync commandes clients** | `16sDefOysHJJstHE` | `lng_order` (+ `lng_shop`, `lng_catalog`, `lng_content` tailles) → `/api/sync/orders`. ⚠️ **Lignes lues dans `lng_order.product_data` (JSON)** — il n'y a pas de table de lignes. Fenêtre glissante **30 jours** sur `date_update`, `LIMIT 1000` : synchro **incrémentale**, pas un instantané. Routage saison **Réassort** inclus. | Schedule **quotidien 05 h 00** + webhook de test |
| **Sync BL/FAC (FTP)** | — | Récupère BL & factures dépôt depuis un **FTP**, parse, POST `/api/sync/shipments`. Remplit `WarehouseDocument(+Line)`. Lien BL↔commande TIO via le **nom de fichier** (`IS-xxx`). | (schedule) |
| **Explore** | `rph8qNuSGm7k2iWv` | Sonde TIO (debug). `curl https://centralway.pro/webhook/gestlog-explore` renvoie 1 ligne du dernier nœud. | webhook |
| **BtoC (WooCommerce)** | `wH890xjpZS616wpW` | Voir [`07-btoc-brevo.md`](07-btoc-brevo.md). Exécution longue (**~30 min**). Commandes Woo lues sur **3 jours glissants** (`after` = maintenant − 3 j, toutes les pages) : une nuit sans synchro ne fait plus perdre de commandes (avant : 1 jour, 100 max — le 16/11/2026 entier manquait). | (schedule) |
| **GestLog — Commandes Shopping Feed** | voir n8n | POST `/api/sync/marketplace-orders` (sans corps) : GestLog lit lui-même l'API Shopping Feed (45 derniers jours) → `MarketplaceOrder`. | Schedule **quotidien 06 h 00** (après la synchro Woo) |
| **GestLog — Commandes Woo à la demande** (`cvzTLYHpTAw6Zuqy`) | WooCommerce | Commandes Woo des 3 derniers jours → POST `/api/sync/btoc/orders` (lots de 10). Répond quand c'est fini (`{ok, batches}`), erreur si un lot est refusé. | **Webhook** POST `gestlog-woo-orders-now` (en-tête `x-api-key` = clé de synchro), appelé par le bouton « Actualiser maintenant » de BtoC → Marketplaces |
| **GestLog — Photo stock BtoC (ruptures)** | `0io1FTNFSYju0I3L` | API WooCommerce : produits variables publiés (`/products?type=variable`, paginé) puis **`/products/{id}/variations`** de chacun (lots de 5 / 400 ms) → lots de 1 000 variations → POST `/api/sync/btoc/stock-snapshot`. Remplit `BtocStockOut`. Run long (≈ 1 100 produits) : ne pas attendre la réponse du webhook. | Schedule **quotidien 05 h 40** + webhook **GET `/webhook/gestlog-stock-snapshot`** (répond tout de suite) |
| **GestLog — Relevé catalogues TIO (suivi des collections)** | `CfPvAYDazIhp3hZ4` | MySQL `lng_catalog` + `lng_catalog_product` (+ `lng_product.sku`), TOUTES les lignes (y.c. `fl_deleted = 1`) → **un appel par catalogue** POST `/api/sync/catalog-snapshot`. Remplit `TioCatalog` / `TioCatalogItem`. | Schedule **quotidien 05 h 50** + webhook **GET `/webhook/gestlog-catalog-snapshot`** |
| **Sync villes de livraison clients** | `cu2ce4dLZtlwvthK` | `lng_shop` (`reference`, `city`, `zipcode`) → POST `/api/sync/client-addresses`. Remplit `Client.deliveryCity/deliveryPostcode` (nom du fichier d'intégration CC). | Schedule quotidien |
| **Backfill pays commandes (ponctuel)** | `MKP2SUCOmqmHycSj` | WC `getAll` → POST `/api/sync/btoc/order-countries`. **Inactif** entre deux usages. | webhook GET `/webhook/gestlog-backfill-pays` |
| **Backfill adresses commandes BtoC (ponctuel)** | `QU6rYeHrlIJJ3rpz` | WC `getAll` (`after`) → POST `/api/sync/btoc/order-addresses` (adresses facturation/livraison). **Inactif** entre deux usages. | **Schedule** (toutes les 15 min) — **pas de webhook** (cf. gotcha 504) |

⚠️ **Gotcha — ne pas déclencher un run long par webhook.** Les workflows qui font un `getAll`
WooCommerce tournent **plus de 10 min**, alors que le nginx devant n8n coupe la réponse à
**60 s** (`504 Gateway Time-out`). L'exécution continue bien côté n8n (le 504 n'est **pas** un
échec — ne pas relancer sur cette base), mais on n'a aucun retour → **préférer un déclencheur
`Schedule`** : on **active** le workflow, il démarre au prochain top, puis on le **désactive**.
C'est ce que fait le backfill adresses (Schedule toutes les **15 min** ; un run dure ~12 min
donc pas de chevauchement, et l'endpoint est de toute façon idempotent).

Pour **suivre** un run : `n8n_executions` (⚠️ l'API ne liste que les exécutions **terminées** —
une exécution en cours n'apparaît pas) ou, plus fiable, **regarder la base** (compteurs de
colonnes remplies / `MAX("updatedAt")`).

Le workflow produits a deux nœuds clés : **« Lire produits MySQL »** (la requête SQL) et
**« Transformer en batches »** (le code JS qui construit les objets produit par lots de 10).
Pour ajouter un champ depuis TIO : modifier la requête (SELECT) **et** le transform, puis
côté GestLog la route `/api/sync/products` **et** le modèle `Product`.

## Endpoints `/api/sync/*` (côté GestLog)

Tous protégés par **`x-api-key === SYNC_API_KEY`** et **publics au sens session** (le
middleware laisse passer `/api/sync/` sans cookie — cf. `PUBLIC_PATHS`). Principaux :

- `/api/sync/products` — référentiel produit + EAN (depuis TIO). ⚠️ `sizeScale` est **assaini
  à l'écriture** (dédoublonnage + ordre d'habillage, `sortSizeScale`) : TIO renvoie les
  variations dans un ordre arbitraire et parfois en double (cf. [`09`](09-operations-et-gotchas.md)).
- `/api/sync/orders` — commandes clients (routage saison Réassort).
- `/api/sync/stock` — stock.
- `/api/sync/client-addresses` — **ville de livraison** des clients (`lng_shop.city`, PAS
  `billing_city`) → `Client.deliveryCity/deliveryPostcode`. Ne crée jamais de client ; une
  valeur vide n'écrase pas l'existant.
- `/api/sync/shipments`, `/api/sync/shipment-pdfs`, `/api/sync/bl-order-numbers` — BL/FAC dépôt.
- `/api/sync/catalog-snapshot` — état complet d'UN catalogue TIO → ajouts / retraits datés
  (`TioCatalogItem`). Idempotent le même jour.
- `/api/sync/marketplace-orders` — GestLog lit l'**API Shopping Feed** (jeton
  `SHOPPINGFEED_TOKEN`, boutique `SHOPPINGFEED_STORE_ID` = 42888 par défaut) et range les
  commandes dans `MarketplaceOrder`. Corps facultatif `{ since, until }` (AAAA-MM-JJ, date de
  création ; défaut 45 jours). **Lecture seule** : seul `GET /v1/store/{id}/order` est appelé.
- `/api/sync/btoc/stock-snapshot` — photo quotidienne du stock **par variation** → périodes de
  rupture `BtocStockOut` (ouverture / prolongation / clôture, idempotent le même jour).
- `/api/sync/btoc/*` — BtoC (customers, orders, products, stock, refunds, order-countries,
  vip-recompute, **newsletter** = contacts Brevo, dernier nœud du workflow BtoC). Voir [`07`](07-btoc-brevo.md).
- `/api/sync/caisse-retry` — relance des envois caisse en échec (voir [`06`](06-integration-caisse.md)).

## Règle quand tu modifies un flux
Si tu changes un payload de synchro, **les deux côtés doivent rester cohérents** : le
workflow n8n (requête + transform + mapping) **et** la route `/api/sync/*` (+ le modèle
Prisma). Et tu mets à jour **cette doc** (la règle du `README.md`).
