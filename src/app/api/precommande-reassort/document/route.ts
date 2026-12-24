import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api";
import { nextSeason, scData } from "@/lib/season-compare-db";

export const maxDuration = 60;

// GET — données du document pour la direction : hivers, étés et précommandes de la prochaine
// saison. Mise en page et conclusions : côté écran, lib/season-report.ts.
export async function GET() {
  try {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
    const [winter, summer, next] = await Promise.all([scData(today, "AH"), scData(today, "PE"), nextSeason(today)]);
    return NextResponse.json({ today, winter, summer, next });
  } catch (e) {
    return handleApiError(e, "api/precommande-reassort/document");
  }
}
