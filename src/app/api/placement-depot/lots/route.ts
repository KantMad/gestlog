import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, parseBody } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { LotBody, lotCounts } from "./schema";

export const dynamic = "force-dynamic";

// Historique des placements (une packing list importée = un lot).

// GET — Les 50 derniers lots (sans le détail).
export async function GET() {
  try {
    const lots = await prisma.placementBatch.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        fileName: true,
        season: true,
        start: true,
        cartonCount: true,
        placedCount: true,
        holeCount: true,
        nextFree: true,
        releasedBoxes: true,
        createdBy: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    return NextResponse.json({ lots });
  } catch (e) {
    return handleApiError(e, "api/placement-depot/lots#GET");
  }
}

// POST — Crée un lot.
export async function POST(request: NextRequest) {
  try {
    const r = await parseBody(request, LotBody);
    if ("error" in r) return r.error;
    const user = await getSession();
    const lot = await prisma.placementBatch.create({
      data: { ...r.data, ...lotCounts(r.data), createdBy: user?.name ?? null },
      select: { id: true },
    });
    return NextResponse.json({ id: lot.id });
  } catch (e) {
    return handleApiError(e, "api/placement-depot/lots#POST");
  }
}
