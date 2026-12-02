import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handleApiError, parseBody } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { buildChemisesAnalysis, CHEMISE_ANALYSIS, TAG_VALUES } from "@/lib/chemises-motifs";
import { catalogSeasons, chemiseOverrides, collectionCatalogs, seasonVariations } from "@/lib/chemises-motifs-db";

export const maxDuration = 60;

// GET — Analyse chemises : modèles × coloris proposés dans les catalogues TIO de collection
// de la saison, commandés par les clients et produits (commandes fournisseurs), par motif.
// Paramètre : season (AH26… ; défaut AH26 si elle existe, sinon la plus récente).
export async function GET(request: NextRequest) {
  try {
    const seasons = await catalogSeasons();
    const asked = request.nextUrl.searchParams.get("season") || "";
    const season = seasons.includes(asked) ? asked : seasons.includes("AH26") ? "AH26" : (seasons[0] ?? null);
    if (!season) return NextResponse.json({ seasons, season, catalogs: [], rows: [], total: null, details: [] });

    const catalogs = await collectionCatalogs(season);
    const [variations, overrides] = await Promise.all([
      seasonVariations(season, catalogs.map((c) => c.tioCatalogId)),
      chemiseOverrides(),
    ]);
    const { rows, total, details } = buildChemisesAnalysis(variations, overrides);
    return NextResponse.json({
      seasons,
      season,
      catalogs: catalogs.map((c) => ({ tioCatalogId: c.tioCatalogId, name: c.name })),
      rows,
      total,
      details,
    });
  } catch (e) {
    return handleApiError(e, "api/analyse-chemises");
  }
}

// POST — classement manuel d'un ou plusieurs coloris. `tag: null` = revenir au classement
// automatique. Ne touche jamais aux catégories produit.
const Body = z.object({
  keys: z.array(z.string().min(1).max(300)).min(1).max(500),
  tag: z.enum(TAG_VALUES as [string, ...string[]]).nullable(),
});

export async function POST(request: NextRequest) {
  try {
    const r = await parseBody(request, Body);
    if ("error" in r) return r.error;
    const { keys, tag } = r.data;
    if (tag === null) {
      await prisma.ephemeralTag.deleteMany({ where: { analysis: CHEMISE_ANALYSIS, itemKey: { in: keys } } });
      return NextResponse.json({ ok: true });
    }
    const user = await getSession();
    await prisma.$transaction(
      keys.map((itemKey) =>
        prisma.ephemeralTag.upsert({
          where: { analysis_itemKey: { analysis: CHEMISE_ANALYSIS, itemKey } },
          create: { analysis: CHEMISE_ANALYSIS, itemKey, tag, updatedBy: user?.name ?? null },
          update: { tag, updatedBy: user?.name ?? null },
        })
      )
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e, "api/analyse-chemises");
  }
}
