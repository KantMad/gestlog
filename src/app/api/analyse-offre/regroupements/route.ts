import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handleApiError, parseBody } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { groupKeyFromLabel, normalize, parseKeywords } from "@/lib/analyse-offre";

// PUT — remplace la liste des regroupements PERSONNALISÉS d'une catégorie (ordre = priorité
// des mots-clés). Liste vide = revenir au rangement par défaut (motifs pour les chemises,
// sous-catégories TIO ailleurs). Un regroupement garde sa clé quand on le renomme : ses
// classements manuels le suivent.
const Body = z.object({
  category: z.string().min(1).max(200),
  groups: z
    .array(
      z.object({
        key: z.string().max(80).optional(),
        label: z.string().trim().min(1).max(80),
        keywords: z.string().max(2000),
      })
    )
    .max(50),
});

export async function PUT(request: NextRequest) {
  try {
    const r = await parseBody(request, Body);
    if ("error" in r) return r.error;
    const category = normalize(r.data.category);
    const user = await getSession();
    const taken = new Set<string>();
    const rows = r.data.groups.map((g, position) => {
      const key = g.key && !taken.has(g.key) ? g.key : groupKeyFromLabel(g.label, taken);
      taken.add(key);
      return { category, key, label: g.label, keywords: parseKeywords(g.keywords).join(", "), position, updatedBy: user?.name ?? null };
    });
    await prisma.$transaction([
      prisma.ephemeralGroup.deleteMany({ where: { category } }),
      ...(rows.length ? [prisma.ephemeralGroup.createMany({ data: rows })] : []),
    ]);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e, "api/analyse-offre/regroupements");
  }
}
