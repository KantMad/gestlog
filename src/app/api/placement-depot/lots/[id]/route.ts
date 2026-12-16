import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, parseBody } from "@/lib/api";
import { releasedAfterEdit, type Placement } from "@/lib/placement-sorbiers";
import { LotBody, lotCounts } from "../schema";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// GET — Un lot complet (cartons, placement).
export async function GET(_request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const lot = await prisma.placementBatch.findUnique({ where: { id } });
    if (!lot) return NextResponse.json({ error: "Lot introuvable" }, { status: 404 });
    return NextResponse.json({ lot });
  } catch (e) {
    return handleApiError(e, "api/placement-depot/lots/[id]#GET");
  }
}

// PUT — Remplace le lot (corrections manuelles, nouveau calcul).
export async function PUT(request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const r = await parseBody(request, LotBody);
    if ("error" in r) return r.error;
    const before = await prisma.placementBatch.findUnique({ where: { id }, select: { data: true, releasedBoxes: true } });
    if (!before) return NextResponse.json({ error: "Lot introuvable" }, { status: 404 });
    // Un carton sorti du dépôt puis déplacé à l'écran reprend une case.
    const releasedBoxes = releasedAfterEdit(
      (before.data as { placements?: Placement[] } | null)?.placements ?? [],
      r.data.data.placements,
      before.releasedBoxes
    );
    await prisma.placementBatch.update({ where: { id }, data: { ...r.data, ...lotCounts(r.data), releasedBoxes } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e, "api/placement-depot/lots/[id]#PUT");
  }
}

// DELETE — Supprime un lot.
export async function DELETE(_request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    await prisma.placementBatch.deleteMany({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e, "api/placement-depot/lots/[id]#DELETE");
  }
}
