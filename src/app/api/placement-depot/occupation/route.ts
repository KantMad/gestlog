import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handleApiError, parseBody } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { POSITIONS, positionKey, shelfLabel, slotLabel, type Placement, type Slot } from "@/lib/placement-sorbiers";

export const dynamic = "force-dynamic";

// Occupation du dépôt de Sorbiers : quelles cases sont déjà prises.
//  - les cartons des placements enregistrés, sauf ceux sortis du dépôt (releasedBoxes) ;
//  - les cases marquées à la main (stock rangé avant l'outil) : WarehouseManualOccupancy.

export interface OccupiedSlot {
  /** Case : « H03G ». */
  position: string;
  /** Casier complet : « H03G » ou « H03G-bas ». */
  slot: string;
  lotId: string | null;
  fileName: string | null;
  box: number | null;
  reference: string | null;
  colorCode: string | null;
  /** Tailles et case exacte du carton (lots enregistrés) : pour ranger un réassort avec lui. */
  sizes: string[] | null;
  at: Slot | null;
}

type LotRow = { id: string; fileName: string; data: unknown; releasedBoxes: number[] };
const placementsOf = (lot: LotRow): Placement[] =>
  ((lot.data as { placements?: Placement[] } | null)?.placements ?? []).filter((p) => !lot.releasedBoxes.includes(p.box));

// GET — Toutes les cases occupées.
export async function GET() {
  try {
    const [lots, manual] = await Promise.all([
      prisma.placementBatch.findMany({ select: { id: true, fileName: true, data: true, releasedBoxes: true } }),
      prisma.warehouseManualOccupancy.findMany({ select: { position: true } }),
    ]);
    const slots: OccupiedSlot[] = [
      ...lots.flatMap((lot) =>
        placementsOf(lot).map((p) => ({
          position: positionKey(p.slot),
          slot: slotLabel(p.slot),
          lotId: lot.id,
          fileName: lot.fileName,
          box: p.box,
          reference: p.reference,
          colorCode: p.colorCode,
          sizes: p.sizes,
          at: p.slot,
        }))
      ),
      ...manual.map((m) => ({
        position: m.position,
        slot: m.position,
        lotId: null,
        fileName: null,
        box: null,
        reference: null,
        colorCode: null,
        sizes: null,
        at: null,
      })),
    ];
    return NextResponse.json({ slots });
  } catch (e) {
    return handleApiError(e, "api/placement-depot/occupation#GET");
  }
}

const Body = z.discriminatedUnion("action", [
  z.object({
    action: z.enum(["occupy", "free"]),
    row: z.string().regex(/^([A-Z])\1?$/),
    from: z.number().int().min(1).max(999),
    to: z.number().int().min(1).max(999),
  }),
  z.object({ action: z.enum(["free-lot", "restore-lot"]), lotId: z.string().min(1).max(50) }),
]);

// POST — Marquer des étagères occupées, les libérer, ou libérer / remettre tout un lot.
export async function POST(request: NextRequest) {
  try {
    const r = await parseBody(request, Body);
    if ("error" in r) return r.error;
    const b = r.data;

    if ("lotId" in b) {
      const lot = await prisma.placementBatch.findUnique({ where: { id: b.lotId }, select: { data: true } });
      if (!lot) return NextResponse.json({ error: "Lot introuvable" }, { status: 404 });
      const boxes = ((lot.data as { placements?: Placement[] } | null)?.placements ?? []).map((p) => p.box);
      await prisma.placementBatch.update({ where: { id: b.lotId }, data: { releasedBoxes: b.action === "free-lot" ? boxes : [] } });
      return NextResponse.json({ ok: true, count: boxes.length });
    }

    const from = Math.min(b.from, b.to);
    const to = Math.max(b.from, b.to);
    const inRange = (p: { row: string; shelf: number }) => p.row === b.row && p.shelf >= from && p.shelf <= to;

    if (b.action === "occupy") {
      const user = await getSession();
      const data = [];
      for (let shelf = from; shelf <= to; shelf++)
        for (const position of POSITIONS)
          data.push({ position: positionKey({ row: b.row, shelf, position }), row: b.row, shelf, createdBy: user?.name ?? null });
      const res = await prisma.warehouseManualOccupancy.createMany({ data, skipDuplicates: true });
      return NextResponse.json({ ok: true, count: res.count, label: `${shelfLabel(b.row, from)}–${shelfLabel(b.row, to)}` });
    }

    // Libérer : cases saisies à la main et cartons des lots rangés sur ces étagères.
    const lots = await prisma.placementBatch.findMany({ select: { id: true, fileName: true, data: true, releasedBoxes: true } });
    let freed = 0;
    await prisma.$transaction(async (tx) => {
      const del = await tx.warehouseManualOccupancy.deleteMany({ where: { row: b.row, shelf: { gte: from, lte: to } } });
      freed += del.count;
      for (const lot of lots) {
        const boxes = placementsOf(lot).filter((p) => inRange(p.slot)).map((p) => p.box);
        if (!boxes.length) continue;
        freed += boxes.length;
        await tx.placementBatch.update({ where: { id: lot.id }, data: { releasedBoxes: [...lot.releasedBoxes, ...boxes] } });
      }
    });
    return NextResponse.json({ ok: true, count: freed, label: `${shelfLabel(b.row, from)}–${shelfLabel(b.row, to)}` });
  } catch (e) {
    return handleApiError(e, "api/placement-depot/occupation#POST");
  }
}
