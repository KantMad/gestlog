import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

// Recherche d'une référence du catalogue GestLog pour la grille « Stock restant » de
// Placement dépôt : un produit permanent (RCP) peut avoir des cartons au dépôt alors qu'il
// n'est pas dans la packing list, ou que tout son stock est déjà prévendu.

// GET ?q=SMD201 → { products: [{ reference, colorCode, colorLabel }] } (30 au plus).
export async function GET(request: NextRequest) {
  try {
    const q = (request.nextUrl.searchParams.get("q") ?? "").trim().toUpperCase().slice(0, 60);
    if (q.length < 3) return NextResponse.json({ products: [] });
    const rows = await prisma.product.findMany({
      where: { reference: { startsWith: q, mode: "insensitive" } },
      select: { reference: true, color: true, colorLabel: true },
      orderBy: [{ reference: "asc" }, { color: "asc" }],
      take: 30,
    });
    return NextResponse.json({
      products: rows.map((r) => ({ reference: r.reference, colorCode: r.color, colorLabel: r.colorLabel ?? "" })),
    });
  } catch (e) {
    return handleApiError(e, "api/placement-depot/produits#GET");
  }
}
