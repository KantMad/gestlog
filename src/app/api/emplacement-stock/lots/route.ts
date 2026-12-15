import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, parseBody } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { LotBody, lotCounts } from "./schema";

export const dynamic = "force-dynamic";

// Lots de feuilles d'emplacements enregistrés : on peut lire les photos sur le téléphone
// et reprendre / télécharger EmpStk.csv depuis un autre poste.

// GET — Les 50 derniers lots (sans le détail des lignes).
export async function GET() {
  try {
    const lots = await prisma.stockLocationBatch.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        depot: true,
        season: true,
        sheetCount: true,
        lineCount: true,
        createdBy: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    return NextResponse.json({ lots });
  } catch (e) {
    return handleApiError(e, "api/emplacement-stock/lots#GET");
  }
}

// POST — Crée un lot.
export async function POST(request: NextRequest) {
  try {
    const r = await parseBody(request, LotBody);
    if ("error" in r) return r.error;
    const user = await getSession();
    const lot = await prisma.stockLocationBatch.create({
      data: { ...r.data, ...lotCounts(r.data), createdBy: user?.name ?? null },
      select: { id: true },
    });
    return NextResponse.json({ id: lot.id });
  } catch (e) {
    return handleApiError(e, "api/emplacement-stock/lots#POST");
  }
}
