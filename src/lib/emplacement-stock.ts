// Emplacements de stock : des feuilles imprimées (RÉFÉRENCE | COL | EMPLACT…) sont
// complétées à la main au dépôt, photographiées, lues par l'IA, puis transformées en
// fichier EmpStk.csv à importer dans Texas (écran « Emplacements de stock » →
// « Import emplacement via EmpStk.csv »).
//
// Format Texas : une ligne d'en-tête (l'import Texas commence à la ligne 2), puis :
//   Code Dépôt ; Code Saison et Code Produitfini ; Code Coloris ; Emplacement
//   000;W26OMPOMC_C888;006;AA16
// La saison est collée au code produit, sans séparateur (comme dans les trames Texas).
//
// Logique pure (pas de navigateur, pas d'IA) : testée dans emplacement-stock.test.ts.

export const EMPSTK_FILE_NAME = "EmpStk.csv";

export interface SheetRow {
  /** Référence produit, ex. « OMPOMC_C888 ». */
  reference: string;
  /** Code coloris, ex. « 006 ». */
  colorCode: string;
  /** Emplacements écrits à la main (une feuille a plusieurs colonnes EMPLACT). */
  locations: string[];
}

export interface EmpStkLine {
  depot: string;
  product: string;
  colorCode: string;
  location: string;
}

/** Référence ou emplacement au propre : majuscules, sans espaces ni caractères parasites. */
export function cleanCode(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "");
}

/** Coloris sur 3 chiffres quand il est numérique (« 6 » → « 006 ») ; sinon nettoyé. */
export function cleanColor(s: string): string {
  const c = cleanCode(s);
  return /^\d{1,2}$/.test(c) ? c.padStart(3, "0") : c;
}

/**
 * Lignes EmpStk : une par emplacement renseigné. Les lignes sans emplacement sont
 * ignorées, les doublons exacts retirés. L'ordre de la feuille est conservé.
 */
export function buildEmpStkLines(rows: SheetRow[], opts: { depot: string; season: string }): EmpStkLine[] {
  const depot = cleanCode(opts.depot);
  const season = cleanCode(opts.season);
  const seen = new Set<string>();
  const out: EmpStkLine[] = [];
  for (const r of rows) {
    const ref = cleanCode(r.reference);
    const color = cleanColor(r.colorCode);
    if (!ref || !color) continue;
    for (const raw of r.locations) {
      const location = cleanCode(raw);
      if (!location) continue;
      const line = { depot, product: `${season}${ref}`, colorCode: color, location };
      const key = `${line.product};${line.colorCode};${line.location}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(line);
    }
  }
  return out;
}

/** En-tête (sans accents : le fichier part en UTF-8). Texas ignore la ligne 1. */
export const EMPSTK_HEADER = "Code Depot;Code Saison et Code Produitfini;Code Coloris;Emplacement";

/** Contenu du fichier : en-tête puis une ligne par emplacement ; séparateur « ; », fins de ligne Windows. */
export function toEmpStkCsv(lines: EmpStkLine[]): string {
  return [EMPSTK_HEADER, ...lines.map((l) => [l.depot, l.product, l.colorCode, l.location].join(";"))].join("\r\n") + "\r\n";
}

/** Code saison Texas : 3 caractères — W26, S27, mais aussi 000 (permanents) ou TDH. */
export const isTexasSeason = (s: string) => /^[A-Z0-9]{3}$/.test(cleanCode(s));
