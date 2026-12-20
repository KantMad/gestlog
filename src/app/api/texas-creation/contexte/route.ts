import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api";
import { REF_LISTS, type RefItem, type RefList } from "@/lib/texas-creation/referentiels";
import { learn, type TexasRuleValue } from "@/lib/texas-creation/deduction";
import { coherenceBase } from "@/lib/texas-creation/coherence";

export const dynamic = "force-dynamic";

// GET — Tout ce dont l'écran « Création produits Texas » a besoin pour déduire dans le
// navigateur : listes Texas, apprentissage (calculé ici depuis les produits Texas déjà
// déposés), règles mémorisées, codes déjà existants, et les deux trames.
export async function GET() {
  try {
    const [items, templates, articles, rules] = await Promise.all([
      prisma.texasRefItem.findMany({ orderBy: [{ list: "asc" }, { code: "asc" }] }),
      prisma.texasTemplate.findMany(),
      prisma.texasArticle.findMany({ select: { season: true, code: true, label: true, fields: true } }),
      prisma.texasRule.findMany({ orderBy: { updatedAt: "desc" } }),
    ]);

    const lists: Partial<Record<RefList, RefItem[]>> = {};
    for (const it of items) {
      const list = it.list as RefList;
      (lists[list] ??= []).push({
        code: it.code,
        label: it.label,
        ...(it.sizes != null ? { sizes: it.sizes.split("|") } : {}),
      });
    }

    const existing: Record<string, string[]> = {};
    const bySeason: Record<string, { produits: number; descriptions: number }> = {};
    for (const a of articles) {
      const seasons = (existing[a.code] ??= []);
      if (!seasons.includes(a.season)) seasons.push(a.season);
      const s = (bySeason[a.season] ??= { produits: 0, descriptions: 0 });
      if (a.fields) s.produits++;
      else s.descriptions++;
    }

    const learned = learn(
      articles.map((a) => ({
        code: a.code,
        label: a.label,
        fields: (a.fields as Record<string, string> | null) ?? null,
      }))
    );

    // Habitudes des produits déjà créés (catégorie selon le titre, tailles et poids par
    // type) : sert à signaler les incohérences des nouveaux produits.
    const coherence = coherenceBase(
      articles.map((a) => ({
        season: a.season,
        code: a.code,
        label: a.label,
        fields: (a.fields as Record<string, string> | null) ?? null,
      }))
    );

    return NextResponse.json({
      lists,
      learned,
      coherence,
      existing,
      rules: rules.map<TexasRuleValue & { updatedBy: string | null; updatedAt: Date }>((r) => ({
        kind: r.kind,
        key: r.key,
        value: r.value as Record<string, string>,
        updatedBy: r.updatedBy,
        updatedAt: r.updatedAt,
      })),
      templates: Object.fromEntries(
        templates.map((t) => [
          t.kind,
          {
            sheetName: t.sheetName,
            headers: t.headers as string[],
            defaults: t.defaults as Record<string, string>,
            sampleCount: t.sampleCount,
            updatedAt: t.updatedAt,
          },
        ])
      ),
      summary: {
        lists: Object.fromEntries(REF_LISTS.map((l) => [l, lists[l]?.length ?? 0])),
        seasons: bySeason,
      },
    });
  } catch (e) {
    return handleApiError(e, "api/texas-creation/contexte");
  }
}
