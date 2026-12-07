// Lecture de l'export Excel de la Google Sheet « Collection MCS <saison> » (ou
// « Collection TDH <saison> » pour Territoire d'Homme, mêmes colonnes au nom de marque près), la base de
// création produit. Une RÉFÉRENCE s'étale sur plusieurs lignes : la première porte la
// référence, la désignation, la composition, les tailles, le fournisseur, les prix et les
// descriptions ; les suivantes ne portent qu'une COULEUR (référence vide, ou répétée).
//
// Les colonnes sont repérées PAR NOM (en-tête normalisé) : la sheet est vivante, on y
// ajoute des colonnes fournisseurs au fil de la saison et l'ordre bouge.

import { cell, norm } from "./referentiels";

export interface CollectionProduct {
  /** Ligne Excel (1-based) de la première ligne de la référence — pour s'y retrouver. */
  row: number;
  category: string;
  reference: string;
  supplierReference: string;
  designation: string;
  colors: string[];
  /** Couleurs barrées dans la sheet : variantes abandonnées, non importées. */
  struckColors: string[];
  /** Toutes les couleurs sont barrées : produit supprimé, rien n'est importé. */
  removed: boolean;
  composition: string;
  sizes: string;
  weightGrams: number | null;
  supplier: string;
  descriptionFr: string;
  descriptionEn: string;
  /** Toutes les cellules de la 1re ligne de la référence, par en-tête normalisé (prix…). */
  values: Record<string, string>;
}

const COLUMNS = {
  reference: ["references mcs", "reference mcs", "references tdh", "reference tdh", "references"],
  supplierReference: ["references fournisseur", "reference fournisseur"],
  // Par ordre de préférence : « désignation TEXAS » (libellé prévu pour Texas, ajouté à la
  // sheet en déc. 2026), puis l'ancienne « désignation », puis « Désignation précise ».
  designation: ["designation texas", "designation", "designation precise"],
  color: ["couleurs mcs", "couleur mcs", "couleurs tdh", "couleur tdh"],
  composition: ["contexture", "composition"],
  sizes: ["tailles", "taille"],
  weight: ["poids en gr", "poids gr", "poids"],
  supplier: ["fournisseurs", "fournisseur"],
  descriptionFr: ["description produits fr", "description produit fr", "description fr"],
  descriptionEn: [
    "description produits ang",
    "description produit ang",
    "description produits en",
    "description produit en",
    "description ang",
  ],
} as const;

type ColumnKey = keyof typeof COLUMNS;

function findColumns(headers: string[]): Record<ColumnKey, number> {
  const h = headers.map((x) => norm(x));
  const out = {} as Record<ColumnKey, number>;
  for (const key of Object.keys(COLUMNS) as ColumnKey[]) {
    // Le premier nom de la liste présent dans la feuille l'emporte.
    const names = COLUMNS[key] as readonly string[];
    out[key] = names.map((n) => h.indexOf(n)).find((i) => i >= 0) ?? -1;
  }
  return out;
}

/** Marque de la sheet : TDH (Territoire d'Homme) si ses colonnes sont « Référence TDH »… */
export function collectionBrand(rows: unknown[][]): "MCS" | "TDH" {
  const i = findHeaderRow(rows);
  return (rows[i] ?? []).some((x) => norm(cell(x)).endsWith(" tdh")) ? "TDH" : "MCS";
}

/** Index de la ligne d'en-tête (celle qui porte « Références MCS »), -1 si absente. */
export function findHeaderRow(rows: unknown[][]): number {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const h = (rows[i] ?? []).map((x) => norm(cell(x)));
    if (h.some((x) => (COLUMNS.reference as readonly string[]).includes(x))) return i;
  }
  return -1;
}

/** La feuille est-elle une feuille collection exploitable (en-tête + désignation) ? */
export function isCollectionSheet(rows: unknown[][]): boolean {
  const i = findHeaderRow(rows);
  if (i < 0) return false;
  const c = findColumns((rows[i] ?? []).map(cell));
  return c.designation >= 0 && c.color >= 0;
}

/** En-têtes de la feuille collection (libellé d'origine + forme normalisée), pour choisir
 *  la colonne de prix de chaque tarif. */
export function collectionHeaders(rows: unknown[][]): { label: string; key: string }[] {
  const hi = findHeaderRow(rows);
  if (hi < 0) return [];
  const seen = new Set<string>();
  const out: { label: string; key: string }[] = [];
  for (const h of rows[hi] ?? []) {
    const label = cell(h);
    const key = norm(label);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ label, key });
  }
  return out;
}

function grams(v: unknown): number | null {
  const s = cell(v).replace(",", ".").replace(/[^\d.]/g, "");
  const n = Number(s);
  return s && Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * `struck` = cases barrées (`"ligne,colonne"`, cf. `struckCells`). Une couleur dont la case
 * est barrée est une variante abandonnée : elle est écartée (`struckColors`). Si TOUTES les
 * couleurs d'une référence sont barrées, le produit entier est supprimé (`removed`).
 */
export function parseCollection(rows: unknown[][], struck: Set<string> = new Set()): CollectionProduct[] {
  const hi = findHeaderRow(rows);
  if (hi < 0) return [];
  const c = findColumns((rows[hi] ?? []).map(cell));
  const headers = (rows[hi] ?? []).map((h) => norm(cell(h)));
  const get = (r: unknown[], k: ColumnKey) => (c[k] >= 0 ? cell(r[c[k]]) : "");

  const out: CollectionProduct[] = [];
  let cur: CollectionProduct | null = null;
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const ref = get(r, "reference");
    const color = get(r, "color");

    if (ref && (!cur || ref !== cur.reference)) {
      cur = {
        row: i + 1,
        category: cell(r[0]),
        reference: ref,
        supplierReference: get(r, "supplierReference"),
        designation: get(r, "designation"),
        colors: [],
        struckColors: [],
        removed: false,
        composition: get(r, "composition"),
        sizes: get(r, "sizes"),
        weightGrams: c.weight >= 0 ? grams(r[c.weight]) : null,
        supplier: get(r, "supplier"),
        descriptionFr: get(r, "descriptionFr"),
        descriptionEn: get(r, "descriptionEn"),
        // `reverse` : en cas d'en-tête en double, la PREMIÈRE colonne l'emporte.
        values: Object.fromEntries(
          headers
            .map((h, j) => [h, cell(r[j])] as const)
            .filter(([h, v]) => h && v)
            .reverse()
        ),
      };
      out.push(cur);
    } else if (!ref && !color) {
      // Ligne sans référence ni couleur = séparateur entre deux références : les couleurs
      // orphelines qui suivraient n'appartiennent à personne.
      cur = null;
      continue;
    }
    if (!cur || !color) continue;
    if (c.color >= 0 && struck.has(`${i},${c.color}`)) {
      if (!cur.struckColors.includes(color)) cur.struckColors.push(color);
    } else if (!cur.colors.includes(color)) cur.colors.push(color);
  }
  for (const p of out) p.removed = p.colors.length === 0 && p.struckColors.length > 0;
  return out;
}

/**
 * Saison Texas devinée depuis le nom du fichier : « Collection MCS HIVER 27 » → W27,
 * « … ETE 27 » → S27. Vide si rien n'est reconnu (l'utilisateur la saisit).
 */
export function seasonFromFileName(name: string): string {
  const n = norm(name);
  const m = n.match(/\b(hiver|winter|ete|summer|ah|pe)\s*(\d{2})\b/);
  if (!m) return "";
  const winter = ["hiver", "winter", "ah"].includes(m[1]);
  return `${winter ? "W" : "S"}${m[2]}`;
}
