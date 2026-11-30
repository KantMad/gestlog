import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handleApiError, parseBody } from "@/lib/api";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

// POST — Mémorise une correction faite à l'écran. Pour un TYPE, les champs envoyés sont
// FUSIONNÉS avec la règle existante (corriger la famille ne doit pas effacer le poids
// mémorisé la veille). Les autres règles sont remplacées. Une valeur vide retire le champ.
const Body = z.object({
  kind: z.enum(["TYPE", "COULEUR", "COMPOSITION", "FOURNISSEUR", "FOURNISSEUR_CODE", "TAILLES", "TARIFS"]),
  key: z.string().min(1).max(300),
  value: z.record(z.string(), z.string().max(200)),
  /** Oublie la règle entière (bouton « Oublier » de l'écran). */
  remove: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const r = await parseBody(request, Body);
    if ("error" in r) return r.error;
    const { kind, key, value, remove } = r.data;
    const user = await getSession();

    const prev = await prisma.texasRule.findUnique({ where: { kind_key: { kind, key } } });
    if (remove) {
      if (prev) await prisma.texasRule.delete({ where: { id: prev.id } });
      return NextResponse.json({ ok: true, deleted: true });
    }
    const merged: Record<string, string> =
      kind === "TYPE" ? { ...((prev?.value as Record<string, string>) ?? {}), ...value } : { ...value };
    for (const k of Object.keys(merged)) if (!merged[k]) delete merged[k];

    if (Object.keys(merged).length === 0) {
      if (prev) await prisma.texasRule.delete({ where: { id: prev.id } });
      return NextResponse.json({ ok: true, deleted: true });
    }
    const rule = await prisma.texasRule.upsert({
      where: { kind_key: { kind, key } },
      create: { kind, key, value: merged, updatedBy: user?.name ?? null },
      update: { value: merged, updatedBy: user?.name ?? null },
    });
    return NextResponse.json({ ok: true, rule: { kind: rule.kind, key: rule.key, value: merged } });
  } catch (e) {
    return handleApiError(e, "api/texas-creation/regles");
  }
}
