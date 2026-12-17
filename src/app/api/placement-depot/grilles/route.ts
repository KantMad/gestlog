import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handleApiError, parseBody } from "@/lib/api";
import type { CatalogueGrids } from "@/lib/placement-sorbiers";

export const dynamic = "force-dynamic";

// Grilles de tailles du catalogue GestLog (Product.sizeScale) pour les références d'une
// packing list : ce sont elles qui décident lettres (hauts) ou chiffres (bas), pas l'équipe.

const Body = z.object({ references: z.array(z.string().max(60)).max(2000) });

// POST — { references } → { grids: { REF: ["29", "30", …] } } (la grille la plus complète).
export async function POST(request: NextRequest) {
  try {
    const parsed = await parseBody(request, Body);
    if ("error" in parsed) return parsed.error;
    const refs = [...new Set(parsed.data.references.filter(Boolean))];
    if (!refs.length) return NextResponse.json({ grids: {} });
    const products = await prisma.product.findMany({
      where: { reference: { in: refs } },
      select: { reference: true, sizeScale: true },
    });
    const grids: CatalogueGrids = {};
    for (const p of products) {
      const grid = (p.sizeScale ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      if (grid.length > (grids[p.reference]?.length ?? 0)) grids[p.reference] = grid;
    }
    return NextResponse.json({ grids });
  } catch (e) {
    return handleApiError(e, "api/placement-depot/grilles#POST");
  }
}
