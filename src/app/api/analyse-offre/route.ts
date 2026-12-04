import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handleApiError, parseBody } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { analysisName, buildOfferAnalysis, listCategories, overridesForSubCategoryView } from "@/lib/analyse-offre";
import { catalogSeasons, categoryGroups, collectionCatalogs, groupOverrides, seasonVariations } from "@/lib/analyse-offre-db";

export const maxDuration = 60;

// GET — Analyse de l'offre : pour une saison et une catégorie, modèles × coloris montrés dans
// les catalogues TIO de collection, commandés par les boutiques et fabriqués (commandes
// fournisseurs), par regroupement (personnalisé, ou sous-catégorie TIO).
// Paramètres : season (défaut AH26 si elle existe, sinon la plus récente),
// category (défaut : la catégorie « Chemise » si elle existe, sinon la plus fournie),
// view = groups (défaut : regroupements de la catégorie) | subCategory (sous-catégories TIO,
// même quand la catégorie a des regroupements).
export async function GET(request: NextRequest) {
  try {
    const p = request.nextUrl.searchParams;
    const seasons = await catalogSeasons();
    const asked = p.get("season") || "";
    const season = seasons.includes(asked) ? asked : seasons.includes("AH26") ? "AH26" : (seasons[0] ?? null);
    if (!season) return NextResponse.json({ seasons, season, categories: [], category: null, catalogs: [], groups: [], rows: [], total: null, details: [] });

    const catalogs = await collectionCatalogs(season);
    const variations = await seasonVariations(season, catalogs.map((c) => c.tioCatalogId));
    const categories = listCategories(variations);
    const askedCat = p.get("category") || "";
    const category = categories.some((c) => c.name === askedCat)
      ? askedCat
      : (categories.find((c) => /^chemises?$/i.test(c.name))?.name ?? categories[0]?.name ?? null);
    if (!category) return NextResponse.json({ seasons, season, categories, category, catalogs: [], groups: [], rows: [], total: null, details: [] });

    const [{ groups, saved }, overrides] = await Promise.all([categoryGroups(category), groupOverrides(category)]);
    const view = p.get("view") === "subCategory" && groups.length ? "subCategory" : "groups";
    const result =
      view === "subCategory"
        ? buildOfferAnalysis(variations, category, [], overridesForSubCategoryView(overrides, groups))
        : buildOfferAnalysis(variations, category, groups, overrides);
    return NextResponse.json({
      seasons,
      season,
      categories,
      category,
      catalogs: catalogs.map((c) => ({ tioCatalogId: c.tioCatalogId, name: c.name })),
      groups,
      groupsSaved: saved,
      view,
      ...result,
    });
  } catch (e) {
    return handleApiError(e, "api/analyse-offre");
  }
}

// POST — classement manuel d'un ou plusieurs coloris dans une catégorie. `tag` = clé de
// regroupement, sous-catégorie, ou EXCLU ; `null` = revenir à l'automatique.
// Ne touche jamais aux catégories produit.
const Body = z.object({
  category: z.string().min(1).max(200),
  keys: z.array(z.string().min(1).max(300)).min(1).max(1000),
  tag: z.string().min(1).max(200).nullable(),
});

export async function POST(request: NextRequest) {
  try {
    const r = await parseBody(request, Body);
    if ("error" in r) return r.error;
    const { category, keys, tag } = r.data;
    const analysis = analysisName(category);
    if (tag === null) {
      // Efface aussi l'éventuel classement de la 1re version (chemises), sinon il reviendrait.
      await prisma.ephemeralTag.deleteMany({ where: { analysis: { in: [analysis, "CHEMISE_MOTIF"] }, itemKey: { in: keys } } });
      return NextResponse.json({ ok: true });
    }
    const user = await getSession();
    await prisma.$transaction(
      keys.map((itemKey) =>
        prisma.ephemeralTag.upsert({
          where: { analysis_itemKey: { analysis, itemKey } },
          create: { analysis, itemKey, tag, updatedBy: user?.name ?? null },
          update: { tag, updatedBy: user?.name ?? null },
        })
      )
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e, "api/analyse-offre");
  }
}
