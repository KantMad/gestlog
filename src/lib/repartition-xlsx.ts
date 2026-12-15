import type ExcelJS from "exceljs";
import type { SupplierSheet } from "./repartition";

// ─── Mise en forme du classeur « répartition magasin » ───────────────────────
// Reproduit le modèle fait à la main par l'équipe (ex. « Aretex repart mag W26 ») :
//   - en-tête simple : Client | Ville | Référence | Coloris | Fournisseur | tailles | TOTAL
//   - colonnes Client/Ville/Référence/Coloris élargies
//   - la cellule VILLE est colorée, une couleur par magasin, pour repérer d'un coup
//     d'œil où commence la commande d'un autre client.
// Les couleurs suivent l'ordre des clients dans l'onglet (même palette que le modèle),
// et reprennent au début s'il y a plus de clients que de couleurs.

export const REPART_CLIENT_COLORS = [
  "FFDDBA97", // beige-orangé
  "FFD9D9D9", // gris clair
  "FF92D050", // vert
  "FFFFFFCC", // jaune pâle
  "FFFFC000", // orange
  "FFFF66FF", // rose
  "FFFFFF00", // jaune
  "FF00B0F0", // bleu
  "FFFF0000", // rouge
  "FFB4C6E7", // bleu pâle
  "FFC6E0B4", // vert pâle
  "FFF8CBAD", // saumon
] as const;

const COL_WIDTHS = [12, 28, 14, 20, 12]; // Client, Ville, Référence, Coloris, Fournisseur

/**
 * Remplit `wb` avec un onglet par fournisseur. La lib `exceljs` n'est pas importée ici
 * (le classeur est créé par l'appelant) pour garder ce module léger et testable.
 */
export function fillRepartitionWorkbook(wb: ExcelJS.Workbook, sheets: SupplierSheet[]): void {
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.sheetName);
    ws.addRow(s.header);
    COL_WIDTHS.forEach((w, i) => (ws.getColumn(i + 1).width = w));

    const colorByClient = new Map<string, string>();
    for (const row of s.rows) {
      const r = ws.addRow(row);
      const client = String(row[0] ?? "");
      let color = colorByClient.get(client);
      if (!color) {
        color = REPART_CLIENT_COLORS[colorByClient.size % REPART_CLIENT_COLORS.length];
        colorByClient.set(client, color);
      }
      r.getCell(2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: color } };
    }
  }
}

/** Code saison Texas d'une saison GestLog : AH 2026 → « W26 », PE 2027 → « S27 ». */
export function texasSeasonCode(season: { year: number; type: string } | null | undefined): string {
  if (!season) return "";
  const yy = String(season.year % 100).padStart(2, "0");
  return (season.type === "AH" ? "W" : "S") + yy;
}

/**
 * Nom du fichier d'un fournisseur dans le zip, sur le modèle fait à la main :
 * « Aretex repart mag W26.xlsx » (code fournisseur en casse titre, saison facultative).
 */
export function repartFileName(supplier: string, season: string): string {
  const nom = supplier
    .trim()
    .toLowerCase()
    .replace(/(^|[\s\-_'])(\p{L})/gu, (_m, sep: string, c: string) => sep + c.toUpperCase());
  const base = [nom || "Fournisseur", "repart mag", season.trim()].filter(Boolean).join(" ");
  return base.replace(/[\\/:*?"<>|]/g, "-") + ".xlsx";
}
