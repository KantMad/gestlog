import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handleApiError, parseBody } from "@/lib/api";
import { REF_LISTS, isHistoryExport } from "@/lib/texas-creation/referentiels";
import type { Prisma } from "@/generated/prisma/client";

export const dynamic = "force-dynamic";

// POST — Enregistre UN fichier Texas déjà lu dans le navigateur (`parseTexasFile`).
//  • liste de référence → la liste est REMPLACÉE en entier (c'est l'export complet de Texas) ;
//  • trame → ses colonnes et valeurs par défaut sont remplacées, et ses produits viennent
//    enrichir la base d'apprentissage (une saison redéposée remplace ses propres produits).

const Item = z.object({
  code: z.string().min(1).max(40),
  label: z.string().max(500),
  sizes: z.array(z.string().max(40)).max(40).optional(),
});

const Body = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("LIST"),
    list: z.enum(REF_LISTS),
    items: z.array(Item).min(1).max(20000),
  }),
  z.object({
    kind: z.literal("TEMPLATE"),
    template: z.enum(["PRODUITS", "DESCRIPTIONS"]),
    sheetName: z.string().max(100),
    headers: z.array(z.string().max(200)).min(1).max(300),
    defaults: z.record(z.string(), z.string().max(2000)),
    articles: z
      .array(
        z.object({
          season: z.string().min(1).max(10),
          code: z.string().min(1).max(60),
          label: z.string().max(300).nullable(),
          fields: z.record(z.string(), z.string().max(5000)).nullable(),
        })
      )
      .max(60000),
  }),
]);

export async function POST(request: NextRequest) {
  try {
    const r = await parseBody(request, Body);
    if ("error" in r) return r.error;
    const b = r.data;

    if (b.kind === "LIST") {
      await prisma.$transaction([
        prisma.texasRefItem.deleteMany({ where: { list: b.list } }),
        prisma.texasRefItem.createMany({
          data: b.items.map((i) => ({
            list: b.list,
            code: i.code,
            label: i.label,
            sizes: i.sizes ? i.sizes.join("|") : null,
          })),
          skipDuplicates: true,
        }),
      ]);
      return NextResponse.json({ ok: true, count: b.items.length });
    }

    // Un export d'HISTORIQUE (produits rangés en saison « 000 », ou « TDH » pour Territoire
    // d'Homme : tout code qui n'est pas une vraie saison S27/W26) n'a pas les constantes
    // d'aujourd'hui : « Transfert Net » y vaut 1 au lieu de 0, le département 075 et le type
    // d'emballage n'y sont pas majoritaires. Il nourrit l'apprentissage mais ne remplace pas
    // une trame déjà tirée d'un export de saison.
    const historyOnly = isHistoryExport(b.articles.map((a) => a.season));
    const existingTemplate = await prisma.texasTemplate.findUnique({ where: { kind: b.template } });
    const keepTemplate = historyOnly && !!existingTemplate;
    if (!keepTemplate) await prisma.texasTemplate.upsert({
      where: { kind: b.template },
      create: {
        kind: b.template,
        sheetName: b.sheetName,
        headers: b.headers,
        defaults: b.defaults,
        sampleCount: b.articles.length,
      },
      update: {
        sheetName: b.sheetName,
        headers: b.headers,
        defaults: b.defaults,
        sampleCount: b.articles.length,
      },
    });

    if (b.template === "PRODUITS") {
      // Les fiches complètes remplacent celles déjà connues pour les mêmes codes.
      const bySeason = new Map<string, string[]>();
      for (const a of b.articles) {
        const arr = bySeason.get(a.season) ?? [];
        arr.push(a.code);
        bySeason.set(a.season, arr);
      }
      await prisma.$transaction([
        ...[...bySeason].map(([season, codes]) =>
          prisma.texasArticle.deleteMany({ where: { season, code: { in: codes } } })
        ),
        prisma.texasArticle.createMany({
          data: b.articles.map((a) => ({
            season: a.season,
            code: a.code,
            label: a.label,
            fields: (a.fields ?? undefined) as Prisma.InputJsonValue | undefined,
          })),
          skipDuplicates: true,
        }),
      ]);
    } else {
      // L'export des descriptions ne dit que « ce code existe » : il n'écrase jamais une
      // fiche complète venue de l'export produits.
      await prisma.texasArticle.createMany({
        data: b.articles.map((a) => ({ season: a.season, code: a.code })),
        skipDuplicates: true,
      });
    }
    return NextResponse.json({ ok: true, count: b.articles.length, templateKept: keepTemplate });
  } catch (e) {
    return handleApiError(e, "api/texas-creation/referentiels");
  }
}
