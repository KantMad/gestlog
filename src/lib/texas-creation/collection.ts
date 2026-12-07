// Lecture de l'export Excel de la Google Sheet « Collection MCS <saison> » (ou
// « Collection TDH <saison> » pour Territoire d'Homme, même structure), la base de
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

// UNE seule structure acceptée : celle de la sheet « Collection MCS HIVER 27 » (déc. 2026).
// La sheet TDH (Territoire d'Homme) a la même structure ; seul le nom de marque change dans
// « Références MCS / TDH » et « COULEURS MCS / TDH ». Chaque colonne lue par l'outil a UN nom
// exact (en-tête normalisé) ; une feuille où il en manque une est refusée, avec la liste des
// colonnes manquantes. L'ordre des colonnes et les colonnes en plus (fournisseurs…) sont libres.
export type CollectionBrand = "MCS" | "TDH";
export const COLLECTION_BRANDS: readonly CollectionBrand[] = ["MCS", "TDH"];

/** Colonnes lues, par nom normalisé (`{marque}` = mcs ou tdh) → libellé affiché si absente. */
const COLUMNS = {
  reference: ["references {marque}", "Références {MARQUE}"],
  designation: ["designation texas", "désignation TEXAS"],
  color: ["couleurs {marque}", "COULEURS {MARQUE}"],
  composition: ["contexture", "contexture"],
  sizes: ["tailles", "TAILLES"],
  weight: ["poids en gr", "poids en GR"],
  supplier: ["fournisseurs", "Fournisseurs"],
  descriptionFr: ["description produits fr", "Description produits FR"],
  descriptionEn: ["description produits ang", "Description produits ANG"],
} as const;

/** Colonne lue si elle est là, sans être exigée. */
const SUPPLIER_REFERENCE = "references fournisseur";

/** Colonnes de prix exigées (celles des tarifs proposés). */
const PRICE_COLUMNS = [
  ["prix whosale detaillant", "prix whosale détaillant"],
  ["pvttc detaillant", "PVTTC détaillant"],
  ["paht whosale eu", "PAHT whosale EU"],
  ["pvttc conseille eu", "PVTTC conseillé EU"],
  ["paht dollars fob", "PAHT dollars FOB"],
  ["paht € fob/cif/ddu", "PAHT € FOB/CIF/DDU"],
  ["paht rendu", "PAHT RENDU"],
] as const;

type ColumnKey = keyof typeof COLUMNS;

const withBrand = (s: string, brand: CollectionBrand) =>
  s.replace("{marque}", brand.toLowerCase()).replace("{MARQUE}", brand);

/** Ligne d'en-tête : celle qui porte « Références MCS » (ou TDH) ; -1 si absente. */
export function findHeaderRow(rows: unknown[][]): number {
  return headerInfo(rows)?.row ?? -1;
}

function headerInfo(rows: unknown[][]): { row: number; brand: CollectionBrand; h: string[] } | null {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const h = (rows[i] ?? []).map((x) => norm(cell(x)));
    // Repérage large (« Référence TDH » au singulier compris) pour pouvoir dire ce qui ne va
    // pas ; le contrôle de structure exige ensuite le nom exact « Références MCS / TDH ».
    const brand = COLLECTION_BRANDS.find((b) => h.some((x) => new RegExp(`^references? ${b.toLowerCase()}$`).test(x)));
    if (brand) return { row: i, brand, h };
  }
  return null;
}

/** Marque de la sheet, lue dans l'en-tête « Références MCS / TDH ». */
export function collectionBrand(rows: unknown[][]): CollectionBrand {
  return headerInfo(rows)?.brand ?? "MCS";
}

/**
 * Contrôle de structure. `null` = pas de ligne d'en-tête « Références MCS / TDH » ;
 * sinon la marque et les colonnes manquantes (libellés attendus). Vide = feuille acceptée.
 */
export function checkCollectionSheet(rows: unknown[][]): { brand: CollectionBrand; missing: string[] } | null {
  const info = headerInfo(rows);
  if (!info) return null;
  const missing = [
    ...Object.values(COLUMNS).filter(([n]) => !info.h.includes(withBrand(n, info.brand))).map(([, l]) => withBrand(l, info.brand)),
    ...PRICE_COLUMNS.filter(([n]) => !info.h.includes(n)).map(([, l]) => l),
  ];
  return { brand: info.brand, missing };
}

/** La feuille a-t-elle exactement la structure attendue ? */
export function isCollectionSheet(rows: unknown[][]): boolean {
  const c = checkCollectionSheet(rows);
  return !!c && c.missing.length === 0;
}

function findColumns(h: string[], brand: CollectionBrand): Record<ColumnKey | "supplierReference", number> {
  const out = { supplierReference: h.indexOf(SUPPLIER_REFERENCE) } as Record<ColumnKey | "supplierReference", number>;
  for (const key of Object.keys(COLUMNS) as ColumnKey[]) out[key] = h.indexOf(withBrand(COLUMNS[key][0], brand));
  return out;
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
  const info = headerInfo(rows);
  if (!info || !isCollectionSheet(rows)) return [];
  const hi = info.row;
  const headers = info.h;
  const c = findColumns(headers, info.brand);
  const get = (r: unknown[], k: ColumnKey | "supplierReference") => (c[k] >= 0 ? cell(r[c[k]]) : "");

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
