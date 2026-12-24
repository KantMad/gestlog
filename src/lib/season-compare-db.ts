// Accès base de la comparaison entre saisons. Règles : lib/season-compare.ts ; mêmes filtres
// SQL que l'écran Précommande / Réassort (TIO uniquement, hors PLV et pseudo-articles).

import { prisma } from "@/lib/prisma";
import { parseSizes, restockPeriod } from "@/lib/preorder-restock";
import { BASE, PREORDER, prCatalogs, prSeasons, SOLD, type PrClient, type PrSeason } from "@/lib/preorder-restock-db";
import {
  catalogFamily,
  LINE_OTHER_STOCK,
  LINE_RESTOCK,
  periodDay,
  type ScCatalog,
  type ScLine,
  type ScProduct,
} from "@/lib/season-compare";

/** Saisons comparables au plus : au-delà, les graphiques deviennent illisibles. */
const MAX_SEASONS = 4;

export interface ScData {
  type: string;
  types: string[];
  seasons: PrSeason[]; // de la plus ancienne à la plus récente
  catalogs: ScCatalog[];
  products: ScProduct[];
  clients: PrClient[];
  lines: ScLine[];
  untilDay: number | null; // saison en cours : dernier jour complet de sa période
}

/** Précommandes d'une saison dont le réassort n'a pas commencé, face à la précédente à la même date. */
export interface NextSeason {
  name: string;
  previous: string;
  // season : 0 = la précédente, 1 = la prochaine ; late : montant arrivé après cette date.
  rows: { season: 0 | 1; family: string; product: ScProduct; amount: number; qty: number; late: number }[];
}

interface Row {
  kind: "pre" | "restock" | "other";
  clientId: string;
  catalogId: string | null;
  productId: string;
  day: string | null;
  amount: number;
  sizes: string;
}

const seasonRows = (s: PrSeason) =>
  prisma.$queryRawUnsafe<Row[]>(
    `SELECT 'pre' AS kind, co."clientId", co."catalogId", col."productId", NULL AS day, col.amount, col."quantitiesBySize" AS sizes
       FROM "ClientOrder" co
       JOIN "ClientOrderLine" col ON col."clientOrderId" = co.id
       JOIN "Product" p ON p.id = col."productId"
      WHERE co."seasonId" = $1 AND ${PREORDER} AND ${SOLD}
     UNION ALL
     SELECT CASE WHEN s.type = 'REASSORT' THEN 'restock' ELSE 'other' END, co."clientId", NULL, col."productId",
            to_char(co."orderDate", 'YYYY-MM-DD'), col.amount, col."quantitiesBySize"
       FROM "ClientOrder" co
       JOIN "Season" s ON s.id = co."seasonId"
       JOIN "ClientOrderLine" col ON col."clientOrderId" = co.id
       JOIN "Product" p ON p.id = col."productId"
      WHERE ${BASE} AND co."orderNumber" LIKE 'IS-%' AND ${SOLD}
        AND co."orderDate" >= $2::timestamp AND co."orderDate" < $3::timestamp`,
    s.id,
    s.from,
    s.to
  );

type FoundProduct = { [K in keyof ScProduct]: string | null };
const scProduct = (p?: FoundProduct): ScProduct => ({
  reference: p?.reference ?? "?",
  label: p?.label || p?.reference || "Produit inconnu",
  color: p?.color ?? "",
  colorLabel: p?.colorLabel ?? null,
  category: p?.category || "Sans catégorie",
  subCategory: p?.subCategory || "Sans sous-catégorie",
});

/** Rang d'un identifiant dans une liste qui se remplit au fur et à mesure. */
function ranker() {
  const ranks = new Map<string, number>();
  return {
    ranks,
    of(id: string) {
      let r = ranks.get(id);
      if (r == null) ranks.set(id, (r = ranks.size));
      return r;
    },
  };
}

export async function scData(today: string, askedType: string | null): Promise<ScData> {
  const all = await prSeasons(today); // de la plus récente à la plus ancienne
  const types = ["AH", "PE"].filter((t) => all.some((s) => s.type === t));
  const newest = all.reduce<PrSeason | null>((best, s) => (!best || s.from > best.from ? s : best), null);
  const type = types.find((t) => t === askedType) ?? newest?.type ?? "AH";
  const seasons = all.filter((s) => s.type === type).slice(0, MAX_SEASONS).reverse();

  const [rowsBySeason, catalogsBySeason] = await Promise.all([
    Promise.all(seasons.map(seasonRows)),
    Promise.all(seasons.map((s) => prCatalogs(s.id))),
  ]);
  // Un catalogue est propre à sa saison dans TIO ; la clé porte quand même les deux.
  const catalogRank = new Map<string, number>();
  const catalogs: ScCatalog[] = [];
  catalogsBySeason.forEach((list, season) => {
    for (const c of list) {
      catalogRank.set(`${season}|${c.id}`, catalogs.length);
      catalogs.push({ season, name: c.name, family: catalogFamily(c.name) });
    }
  });

  const productRank = ranker();
  const clientRank = ranker();
  const lines: ScLine[] = [];
  rowsBySeason.forEach((rows, season) => {
    for (const r of rows) {
      const sizes = Object.entries(parseSizes(r.sizes));
      if (!sizes.length) continue;
      const origin =
        r.kind === "pre" ? catalogRank.get(`${season}|${r.catalogId}`)! : r.kind === "restock" ? LINE_RESTOCK : LINE_OTHER_STOCK;
      const amount = Math.round((Number(r.amount) || 0) * 100) / 100;
      lines.push([season, productRank.of(r.productId), clientRank.of(r.clientId), origin, r.day ? periodDay(type, r.day) : 0, amount, sizes]);
    }
  });

  const productIds = [...productRank.ranks.keys()];
  const clientIds = [...clientRank.ranks.keys()];
  const [foundProducts, foundClients] = await Promise.all([
    prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, reference: true, label: true, color: true, colorLabel: true, category: true, subCategory: true },
    }),
    prisma.client.findMany({ where: { id: { in: clientIds } }, select: { id: true, code: true, name: true } }),
  ]);
  const productById = new Map(foundProducts.map((p) => [p.id, p]));
  const clientById = new Map(foundClients.map((c) => [c.id, c]));

  // La journée d'aujourd'hui est incomplète : on compare jusqu'à hier inclus.
  const current = seasons.find((s) => s.inProgress);
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  const yesterday = d.toISOString().slice(0, 10);

  return {
    type,
    types,
    seasons,
    catalogs,
    products: productIds.map((id) => scProduct(productById.get(id))),
    clients: clientIds.map((id) => {
      const c = clientById.get(id);
      return { code: c?.code ?? "?", name: c?.name ?? "Client inconnu" };
    }),
    lines,
    untilDay: !current ? null : yesterday < current.from ? 0 : periodDay(type, yesterday),
  };
}

export async function nextSeason(today: string): Promise<NextSeason | null> {
  const seasons = await prisma.$queryRawUnsafe<{ id: string; name: string; year: number; type: string }[]>(
    `SELECT s.id, s.name, s.year, s.type FROM "Season" s
      WHERE s.type IN ('PE', 'AH')
        AND EXISTS (SELECT 1 FROM "ClientOrder" co WHERE co."seasonId" = s.id AND ${PREORDER})`
  );
  // La plus proche des saisons à venir.
  const next = seasons
    .map((s) => ({ ...s, from: restockPeriod(s.type, s.year).from }))
    .filter((s) => s.from > today)
    .sort((a, b) => a.from.localeCompare(b.from))[0];
  const previous = next && seasons.find((s) => s.type === next.type && s.year === next.year - 1);
  if (!next || !previous) return null;
  // Aujourd'hui exclu (journée incomplète) ; le 29 février devient le 1er mars l'année d'avant.
  const before = new Date(`${today}T00:00:00Z`);
  before.setUTCFullYear(before.getUTCFullYear() - 1);
  const read = (id: string, until: string) =>
    prisma.$queryRawUnsafe<(FoundProduct & { catalog: string; qty: number; amount: number; late: number })[]>(
      `SELECT cat.name AS catalog, p.reference, p.label, p.color, p."colorLabel", p.category, p."subCategory",
              COALESCE(SUM(col."totalQuantity") FILTER (WHERE co."orderDate" < $2::timestamp), 0)::float AS qty,
              COALESCE(SUM(col.amount) FILTER (WHERE co."orderDate" < $2::timestamp), 0)::float AS amount,
              COALESCE(SUM(col.amount) FILTER (WHERE co."orderDate" >= $2::timestamp), 0)::float AS late
         FROM "ClientOrder" co
         JOIN "Catalog" cat ON cat.id = co."catalogId"
         JOIN "ClientOrderLine" col ON col."clientOrderId" = co.id
         JOIN "Product" p ON p.id = col."productId"
        WHERE co."seasonId" = $1 AND ${PREORDER} AND ${SOLD}
        GROUP BY cat.name, p.id`,
      id,
      until
    );
  const [a, b] = await Promise.all([read(previous.id, before.toISOString().slice(0, 10)), read(next.id, today)]);
  const rows = [a, b].flatMap((list, season) =>
    list.map((r) => ({
      season: season as 0 | 1,
      family: catalogFamily(r.catalog),
      product: scProduct(r),
      amount: Number(r.amount),
      qty: Number(r.qty),
      late: Number(r.late),
    }))
  );
  return { name: next.name, previous: previous.name, rows };
}
