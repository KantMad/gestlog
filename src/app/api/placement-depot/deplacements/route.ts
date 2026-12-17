import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { handleApiError, parseBody } from "@/lib/api";
import { slotLabel, type Placement } from "@/lib/placement-sorbiers";

export const dynamic = "force-dynamic";

// Réassort : applique aux autres placements enregistrés les déplacements de cartons
// calculés pour faire de la place (docs/13-placement-sorbiers.md, règle 9). Tout ou rien :
// si un carton n'est plus à la case attendue, le dépôt a changé depuis le calcul.

const Slot = z.object({
  row: z.string().regex(/^([A-Z])\1?$/),
  shelf: z.number().int().min(1).max(999),
  position: z.enum(["G", "M", "D"]),
  level: z.union([z.literal(1), z.literal(2), z.null()]),
});
const Body = z.object({
  moves: z
    .array(z.object({ lotId: z.string().min(1).max(50), box: z.number().int(), from: Slot, to: Slot }))
    .min(1)
    .max(2000),
});

export async function POST(request: NextRequest) {
  try {
    const r = await parseBody(request, Body);
    if ("error" in r) return r.error;
    const { moves } = r.data;
    const lotIds = [...new Set(moves.map((m) => m.lotId))];

    const result = await prisma.$transaction(async (tx) => {
      const lots = await tx.placementBatch.findMany({ where: { id: { in: lotIds } }, select: { id: true, data: true } });
      if (lots.length !== lotIds.length) return { error: "Un placement concerné a été supprimé : recalcule." };
      for (const lot of lots) {
        const data = (lot.data ?? {}) as { placements?: Placement[] };
        const placements = [...(data.placements ?? [])];
        for (const m of moves.filter((x) => x.lotId === lot.id)) {
          const i = placements.findIndex((p) => p.box === m.box);
          if (i < 0 || slotLabel(placements[i].slot) !== slotLabel(m.from))
            return { error: `Le carton ${m.box} n'est plus en ${slotLabel(m.from)} : le dépôt a changé depuis le calcul, recalcule.` };
          placements[i] = { ...placements[i], slot: m.to };
        }
        await tx.placementBatch.update({ where: { id: lot.id }, data: { data: { ...data, placements } as unknown as Prisma.InputJsonValue } });
      }
      return { ok: true as const };
    });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 409 });
    return NextResponse.json({ ok: true, count: moves.length });
  } catch (e) {
    return handleApiError(e, "api/placement-depot/deplacements#POST");
  }
}
