import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handleApiError, parseBody } from "@/lib/api";
import { DEFAULT_WAREHOUSE_PLAN, rowOrder } from "@/lib/placement-sorbiers";

export const dynamic = "force-dynamic";

// Plan du dépôt de Sorbiers (allées et bornes des numéros d'étagère).

// GET — Le plan importé, ou à défaut le plan relevé par l'équipe (DEFAULT_WAREHOUSE_PLAN).
export async function GET() {
  try {
    const rows = await prisma.warehouseLocationRow.findMany({ select: { row: true, start: true, end: true } });
    if (!rows.length) return NextResponse.json({ rows: DEFAULT_WAREHOUSE_PLAN, isDefault: true });
    return NextResponse.json({ rows: rows.sort((a, b) => rowOrder(a.row, b.row)), isDefault: false });
  } catch (e) {
    return handleApiError(e, "api/placement-depot/plan#GET");
  }
}

const PlanBody = z.object({
  rows: z
    .array(
      z
        .object({
          row: z.string().regex(/^([A-Z])\1?$/),
          start: z.number().int().min(1).max(999),
          end: z.number().int().min(1).max(999),
        })
        .refine((r) => r.end >= r.start, "Fin avant début")
    )
    .min(1)
    .max(200),
});

// PUT — Remplace tout le plan (import du fichier Excel).
export async function PUT(request: NextRequest) {
  try {
    const r = await parseBody(request, PlanBody);
    if ("error" in r) return r.error;
    const rows = r.data.rows;
    if (new Set(rows.map((x) => x.row)).size !== rows.length)
      return NextResponse.json({ error: "Une allée apparaît deux fois." }, { status: 400 });
    await prisma.$transaction([prisma.warehouseLocationRow.deleteMany({}), prisma.warehouseLocationRow.createMany({ data: rows })]);
    return NextResponse.json({ ok: true, count: rows.length });
  } catch (e) {
    return handleApiError(e, "api/placement-depot/plan#PUT");
  }
}
