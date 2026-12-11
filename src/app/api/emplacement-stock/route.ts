import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { handleApiError, parseBody } from "@/lib/api";

// POST — Lit UNE photo de feuille d'emplacements (tableau imprimé RÉFÉRENCE | COL | EMPLACT…
// complété à la main) et renvoie ses lignes. Le fichier EmpStk.csv est construit dans le
// navigateur (src/lib/emplacement-stock.ts). Clé : ANTHROPIC_API_KEY (.env du VPS).

const BodySchema = z.object({
  image: z.string().min(100).max(12_000_000), // base64, ~2400 px max côté navigateur
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]).default("image/jpeg"),
});

const Sheet = z.object({
  rows: z.array(
    z.object({
      reference: z.string(),
      color_code: z.string(),
      locations: z.array(z.string()),
    })
  ),
});

const PROMPT = `Cette photo montre une feuille imprimée d'inventaire d'un dépôt de vêtements : un tableau
avec les colonnes REFERENCE, COL (code coloris à 3 chiffres) puis une ou plusieurs colonnes EMPLACT
(emplacement de stock), ces dernières remplies À LA MAIN (ex. « AA 17 », « B 29 », « BB 04 »).

Recopie TOUTES les lignes du tableau, de haut en bas, y compris celles sans emplacement :
- reference : la référence imprimée, exactement (ex. OMPOMC_C888) ;
- color_code : le code coloris imprimé, exactement, avec ses zéros (ex. 006) ;
- locations : les emplacements manuscrits de la ligne, de gauche à droite, en majuscules ; tableau vide si aucun.
Lis les emplacements avec soin (confusions possibles : 1 et 7, 4 et 9, 5 et S, 0 et O, 8 et B). Un surlignage n'est pas une donnée. Ignore l'en-tête et le numéro de page.`;

export async function POST(request: NextRequest) {
  try {
    if (!process.env.ANTHROPIC_API_KEY) {
      return NextResponse.json(
        { error: "Lecture IA non configurée : la clé ANTHROPIC_API_KEY est absente du serveur." },
        { status: 503 }
      );
    }
    const r = await parseBody(request, BodySchema);
    if ("error" in r) return r.error;

    const client = new Anthropic();
    const message = await client.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      output_config: { effort: "medium", format: zodOutputFormat(Sheet) },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: r.data.mediaType, data: r.data.image } },
            { type: "text", text: PROMPT },
          ],
        },
      ],
    });

    if (message.stop_reason === "refusal" || !message.parsed_output) {
      return NextResponse.json({ error: "Feuille non lue par l'IA." }, { status: 422 });
    }
    return NextResponse.json({
      rows: message.parsed_output.rows.map((row) => ({
        reference: row.reference.trim().toUpperCase(),
        colorCode: row.color_code.trim().toUpperCase(),
        locations: row.locations.map((l) => l.trim().toUpperCase()).filter(Boolean),
      })),
    });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: "IA saturée, réessayez dans un instant." }, { status: 429 });
    }
    if (e instanceof Anthropic.AuthenticationError) {
      return NextResponse.json({ error: "Clé ANTHROPIC_API_KEY refusée." }, { status: 503 });
    }
    return handleApiError(e, "emplacement-stock");
  }
}
