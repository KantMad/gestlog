import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api";
import { scData } from "@/lib/season-compare-db";

export const maxDuration = 60;

// GET — lignes de précommande et de réassort (TIO) des dernières saisons d'un même type, pour
// les comparer. Paramètre : type = AH | PE (défaut : celui de la saison la plus récente).
// Regroupements et évolutions : côté écran, lib/season-compare.ts.
export async function GET(request: NextRequest) {
  try {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
    return NextResponse.json(await scData(today, request.nextUrl.searchParams.get("type")));
  } catch (e) {
    return handleApiError(e, "api/precommande-reassort/saisons");
  }
}
