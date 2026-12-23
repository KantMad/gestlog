import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api";
import { prCatalogs, prItems, prSeasons } from "@/lib/preorder-restock-db";

export const maxDuration = 60;

// GET — pièces précommandées et réassorties (commandes TIO) d'une saison, par produit ×
// coloris × taille, avec les clients. Paramètre : seasonId (défaut : la saison dont la période de réassort est
// la plus récente). Regroupements, filtres et pourcentages : côté écran, lib/preorder-restock.ts.
export async function GET(request: NextRequest) {
  try {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
    const seasons = await prSeasons(today);
    const season = seasons.find((s) => s.id === request.nextUrl.searchParams.get("seasonId")) ?? seasons[0] ?? null;
    if (!season) return NextResponse.json({ seasons, season: null, catalogs: [], clients: [], items: [] });
    const [catalogs, { items, clients }] = await Promise.all([prCatalogs(season.id), prItems(season)]);
    return NextResponse.json({ seasons, season, catalogs, clients, items });
  } catch (e) {
    return handleApiError(e, "api/precommande-reassort");
  }
}
