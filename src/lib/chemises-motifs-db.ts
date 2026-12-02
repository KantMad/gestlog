// Accès base de l'écran Analyse → Analyse chemises. Logique de classement et de comptage :
// src/lib/chemises-motifs.ts (pure, testée).

import { prisma } from "@/lib/prisma";
import { NON_COLLECTION } from "@/lib/collections";
import { tioCatalogs } from "@/lib/collections-db";
import { CHEMISE_ANALYSIS, variationKey, type VariationInput } from "@/lib/chemises-motifs";

interface ProductCols {
  externalId: string | null;
  reference: string | null;
  colorCode: string | null;
  colorLabel: string | null;
  label: string | null;
  category: string | null;
  subCategory: string | null;
}

const PRODUCT_COLS = `p."externalId", p.reference, p.color AS "colorCode", p."colorLabel", p.label, p.category, p."subCategory"`;

/**
 * Catalogues de COLLECTION de la saison (mêmes règles que le Suivi des collections :
 * ni supprimés, ni vides, ni stock / offre / proposition…).
 */
export async function collectionCatalogs(seasonName: string) {
  const all = await tioCatalogs();
  return all.filter((c) => c.seasonName === seasonName && !c.deleted && !NON_COLLECTION.test(c.name) && c.items > 0);
}

/** Saisons connues des catalogues TIO, la plus récente d'abord. */
export async function catalogSeasons(): Promise<string[]> {
  const all = await tioCatalogs();
  const order = (s: string) => Number(s.slice(2)) * 10 + (s.startsWith("AH") ? 2 : 1);
  return [...new Set(all.map((c) => c.seasonName).filter((s): s is string => !!s))].sort((a, b) => order(b) - order(a));
}

/** Toutes les variations (proposées, commandées ou produites) de la saison, avant filtre « chemise ». */
export async function seasonVariations(seasonName: string, catalogIds: number[]): Promise<VariationInput[]> {
  const [catalog, factory, client] = await Promise.all([
    catalogIds.length
      ? prisma.$queryRawUnsafe<(ProductCols & { ext: string; tioRef: string | null; removed: boolean })[]>(
          `SELECT i."externalId" AS ext, i.reference AS "tioRef", ${PRODUCT_COLS},
                  (i."removedDay" IS NOT NULL OR i."removedBeforeTracking") AS removed
             FROM "TioCatalogItem" i
             LEFT JOIN "Product" p ON p."externalId" = i."externalId"
            WHERE i."tioCatalogId" = ANY($1::int[])`,
          catalogIds
        )
      : Promise.resolve([]),
    prisma.$queryRawUnsafe<(ProductCols & { qty: bigint })[]>(
      `SELECT ${PRODUCT_COLS}, SUM(l."totalQuantity") AS qty
         FROM "SupplierOrder" so
         JOIN "Season" s ON s.id = so."seasonId"
         JOIN "SupplierOrderLine" l ON l."supplierOrderId" = so.id
         JOIN "Product" p ON p.id = l."productId"
        WHERE s.name = $1 AND l."totalQuantity" > 0
        GROUP BY p.id`,
      seasonName
    ),
    // Source active de la saison (Texas si importé, sinon TIO), hors commandes annulées.
    prisma.$queryRawUnsafe<(ProductCols & { qty: bigint })[]>(
      `SELECT ${PRODUCT_COLS}, SUM(col."totalQuantity") AS qty
         FROM "ClientOrder" co
         JOIN "Season" s ON s.id = co."seasonId"
         JOIN "ClientOrderLine" col ON col."clientOrderId" = co.id
         JOIN "Product" p ON p.id = col."productId"
        WHERE s.name = $1 AND co.status <> 'ANNULEE' AND col."totalQuantity" > 0
          AND co.source = (CASE WHEN EXISTS (SELECT 1 FROM "ClientOrder" c2 WHERE c2."seasonId" = co."seasonId" AND c2.source = 'TEXAS')
                                THEN 'TEXAS' ELSE 'TIO' END)
        GROUP BY p.id`,
      seasonName
    ),
  ]);

  const base = (p: ProductCols) => ({
    reference: p.reference,
    colorCode: p.colorCode,
    colorLabel: p.colorLabel,
    label: p.label,
    category: p.category,
    subCategory: p.subCategory,
  });
  return [
    ...catalog.map((r) => ({
      ...base(r),
      reference: r.reference ?? r.tioRef,
      key: r.ext,
      inCatalog: true,
      removedFromCatalog: r.removed,
      clientPieces: 0,
      factoryPieces: 0,
    })),
    ...factory.map((r) => ({
      ...base(r),
      key: variationKey(r.externalId, r.reference, r.colorCode),
      inCatalog: false,
      removedFromCatalog: false,
      clientPieces: 0,
      factoryPieces: Number(r.qty),
    })),
    ...client.map((r) => ({
      ...base(r),
      key: variationKey(r.externalId, r.reference, r.colorCode),
      inCatalog: false,
      removedFromCatalog: false,
      clientPieces: Number(r.qty),
      factoryPieces: 0,
    })),
  ];
}

export async function chemiseOverrides(): Promise<Map<string, string>> {
  const rows = await prisma.ephemeralTag.findMany({ where: { analysis: CHEMISE_ANALYSIS }, select: { itemKey: true, tag: true } });
  return new Map(rows.map((r) => [r.itemKey, r.tag]));
}
