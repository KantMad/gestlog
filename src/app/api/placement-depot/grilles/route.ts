import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handleApiError, parseBody } from "@/lib/api";
import type { CatalogueGrids } from "@/lib/placement-sorbiers";

export const dynamic = "force-dynamic";

// Grilles de tailles du catalogue GestLog (Product.sizeScale) pour les références d'une
// packing list : ce sont elles qui décident lettres (hauts) ou chiffres (bas), pas l'équipe.
// Renvoie aussi le stock GestLog (StockEntry, synchro TIO) de ces références, par couleur
// et taille : seuls les produits réellement en stock peuvent avoir des anciens cartons.

const Body = z.object({ references: z.array(z.string().max(60)).max(2000) });

// POST — { references } → { grids: { REF: ["29", "30", …] } } (la grille la plus complète),
// stock: { "REF|COULEUR": { "30": 12, … } } (tailles en stock seulement).
export async function POST(request: NextRequest) {
  try {
    const parsed = await parseBody(request, Body);
    if ("error" in parsed) return parsed.error;
    const refs = [...new Set(parsed.data.references.filter(Boolean))];
    if (!refs.length) return NextResponse.json({ grids: {}, stock: {} });
    const products = await prisma.product.findMany({
      where: { reference: { in: refs } },
      select: { reference: true, sizeScale: true },
    });
    const grids: CatalogueGrids = {};
    for (const p of products) {
      const grid = (p.sizeScale ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      if (grid.length > (grids[p.reference]?.length ?? 0)) grids[p.reference] = grid;
    }
    const entries = await prisma.stockEntry.findMany({
      where: { totalQuantity: { gt: 0 }, product: { reference: { in: refs } } },
      select: { quantitiesBySize: true, product: { select: { reference: true, color: true } } },
    });
    const stock: Record<string, Record<string, number>> = {};
    for (const e of entries) {
      let q: Record<string, unknown> = {};
      try {
        q = JSON.parse(e.quantitiesBySize) as Record<string, unknown>;
      } catch {
        continue;
      }
      const k = `${e.product.reference}|${e.product.color}`;
      for (const [size, n] of Object.entries(q)) {
        const v = Number(n);
        if (v > 0) (stock[k] ??= {})[size] = (stock[k][size] ?? 0) + v;
      }
    }
    return NextResponse.json({ grids, stock });
  } catch (e) {
    return handleApiError(e, "api/placement-depot/grilles#POST");
  }
}
