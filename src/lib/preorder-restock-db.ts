// Accès base de l'écran Analyse → Précommande / Réassort. Règles : lib/preorder-restock.ts.
// Source = TIO UNIQUEMENT (demande métier), jamais Texas. PLV et pseudo-articles `ZZZ…`
// (sacs, papier cadeau…) exclus : ils pèsent un tiers du réassort sans être des ventes.

import { prisma } from "@/lib/prisma";
import { addTo, FROM_OTHER_STOCK, FROM_RESTOCK, parseSizes, restockPeriod, type PrItem } from "@/lib/preorder-restock";

export interface PrSeason {
  id: string;
  name: string;
  type: string; // AH ou PE
  from: string;
  to: string; // exclue
  inProgress: boolean;
  partialHistory: boolean; // la période commence avant le premier réassort connu
}
export interface PrCatalog {
  id: string;
  name: string;
  orders: number;
}

export const BASE = `co.source = 'TIO' AND co."orderType" = 'COMMANDE' AND co.status <> 'ANNULEE'`;
// Vraies ventes de produits : hors PLV et pseudo-articles.
export const SOLD = `p.category IS DISTINCT FROM 'PLV' AND p.reference NOT LIKE 'ZZZ%'`;
// `catalogId` obligatoire : écarte les 14 commandes AH26 en double (GESTLOG-17).
export const PREORDER = `${BASE} AND co."catalogId" IS NOT NULL AND co."orderNumber" NOT LIKE 'IS-%'`;

/** Saisons dont la période de réassort a commencé et pour laquelle TIO a des réassorts. */
export async function prSeasons(today: string): Promise<PrSeason[]> {
  const [rows, first] = await Promise.all([
    prisma.$queryRawUnsafe<{ id: string; name: string; year: number; type: string }[]>(
      `SELECT s.id, s.name, s.year, s.type FROM "Season" s
        WHERE s.type IN ('PE', 'AH')
          AND EXISTS (SELECT 1 FROM "ClientOrder" co WHERE co."seasonId" = s.id AND ${PREORDER})
        ORDER BY s.year DESC, s.type ASC`
    ),
    prisma.$queryRawUnsafe<{ day: string | null }[]>(
      `SELECT to_char(MIN(co."orderDate"), 'YYYY-MM-DD') AS day
         FROM "ClientOrder" co JOIN "Season" s ON s.id = co."seasonId"
        WHERE ${BASE} AND s.type = 'REASSORT'`
    ),
  ]);
  const firstDay = first[0]?.day;
  if (!firstDay) return [];
  return rows
    .map((s) => ({ id: s.id, name: s.name, type: s.type, ...restockPeriod(s.type, s.year) }))
    .filter((s) => s.from <= today && s.to > firstDay)
    .map((s) => ({ ...s, inProgress: s.to > today, partialHistory: s.from < firstDay }));
}

/** Catalogues de précommande de la saison, les plus gros d'abord. */
export async function prCatalogs(seasonId: string): Promise<PrCatalog[]> {
  const rows = await prisma.$queryRawUnsafe<{ id: string; name: string; orders: bigint }[]>(
    `SELECT cat.id, cat.name, COUNT(*) AS orders
       FROM "ClientOrder" co JOIN "Catalog" cat ON cat.id = co."catalogId"
      WHERE co."seasonId" = $1 AND ${PREORDER}
      GROUP BY 1, 2 ORDER BY 3 DESC, 2`,
    seasonId
  );
  return rows.map((r) => ({ ...r, orders: Number(r.orders) }));
}

export interface PrClient {
  code: string;
  name: string;
}

interface Line {
  clientId: string;
  kind: "pre" | "restock" | "other";
  catalogId: string | null;
  productId: string;
  sizes: string;
}

/**
 * Produits × coloris précommandés dans la saison ou réassortis pendant sa période, avec les
 * clients (désignés par leur rang dans `clients`, pour alléger la réponse).
 */
export async function prItems(season: PrSeason): Promise<{ items: PrItem[]; clients: PrClient[] }> {
  const lines = await prisma.$queryRawUnsafe<Line[]>(
    `SELECT 'pre' AS kind, co."clientId", co."catalogId", col."productId", col."quantitiesBySize" AS sizes
       FROM "ClientOrder" co
       JOIN "ClientOrderLine" col ON col."clientOrderId" = co.id
       JOIN "Product" p ON p.id = col."productId"
      WHERE co."seasonId" = $1 AND ${PREORDER} AND ${SOLD}
     UNION ALL
     SELECT CASE WHEN s.type = 'REASSORT' THEN 'restock' ELSE 'other' END, co."clientId", NULL, col."productId", col."quantitiesBySize"
       FROM "ClientOrder" co
       JOIN "Season" s ON s.id = co."seasonId"
       JOIN "ClientOrderLine" col ON col."clientOrderId" = co.id
       JOIN "Product" p ON p.id = col."productId"
      WHERE ${BASE} AND co."orderNumber" LIKE 'IS-%' AND ${SOLD}
        AND co."orderDate" >= $2::timestamp AND co."orderDate" < $3::timestamp`,
    season.id,
    season.from,
    season.to
  );
  const clientIds = [...new Set(lines.map((l) => l.clientId))];
  const clientRank = new Map(clientIds.map((id, i) => [id, i]));
  const found = await prisma.client.findMany({
    where: { id: { in: clientIds } },
    select: { id: true, code: true, name: true },
  });
  const byId = new Map(found.map((c) => [c.id, { code: c.code, name: c.name }]));
  const clients = clientIds.map((id) => byId.get(id) ?? { code: "?", name: "Client inconnu" });
  const products = await prisma.product.findMany({
    where: { id: { in: [...new Set(lines.map((l) => l.productId))] } },
    select: { id: true, reference: true, label: true, color: true, colorLabel: true, category: true, subCategory: true },
  });
  const items = new Map<string, PrItem>(
    products.map((p) => [
      p.id,
      {
        reference: p.reference,
        label: p.label || p.reference,
        color: p.color,
        colorLabel: p.colorLabel,
        category: p.category || "Sans catégorie",
        subCategory: p.subCategory || "Sans sous-catégorie",
        pre: {},
        restock: {},
        otherStock: {},
        clients: [],
      },
    ])
  );
  for (const l of lines) {
    const item = items.get(l.productId);
    if (!item) continue;
    const target =
      l.kind === "pre" ? (item.pre[l.catalogId ?? ""] ??= {}) : l.kind === "restock" ? item.restock : item.otherStock;
    let total = 0;
    for (const [size, qty] of Object.entries(parseSizes(l.sizes))) {
      addTo(target, size, qty);
      total += qty;
    }
    if (!total) continue;
    const client = clientRank.get(l.clientId)!;
    const from = l.kind === "pre" ? (l.catalogId ?? "") : l.kind === "restock" ? FROM_RESTOCK : FROM_OTHER_STOCK;
    const same = item.clients.find((c) => c[0] === client && c[1] === from);
    if (same) same[2] += total;
    else item.clients.push([client, from, total]);
  }
  return { items: [...items.values()], clients };
}
