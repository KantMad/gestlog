// ─── Placement des cartons au dépôt de Sorbiers (« le Tetris ») ──────────────
//
// Spécification : docs/13-placement-sorbiers.md. Logique pure (pas de base, pas de
// navigateur), testée dans placement-sorbiers.test.ts sur la packing list réelle
// Lizay lot 1.
//
// Modèle du dépôt (confirmé par le plan papier de l'allée H) :
//   - allées A, AA, B, BB… ; chaque allée est une suite de colonnes de 5 étagères ;
//   - les étagères sont numérotées de bas en haut, colonne après colonne :
//     H01 (sol) → H05 (haut), puis H06 (sol de la colonne 2)… ;
//   - chaque étagère a 3 positions vues de face : G, M, D ;
//   - un carton 60×40×40 occupe une position ; deux cartons 60×40×20 s'empilent
//     sur une position (niveau bas puis haut).

import { canonSize, sizeRank } from "./size-order";
import { cleanCode, cleanColor, type EmpStkLine } from "./emplacement-stock";

export type Position = "G" | "M" | "D";
export const POSITIONS: Position[] = ["G", "M", "D"];
export const SHELVES_PER_COLUMN = 5;

// ─── Lecture de la packing list, carton par carton ──────────────────────────

export interface Carton {
  box: number;
  reference: string;
  colorCode: string;
  /** Tailles présentes dans le carton, dans l'ordre d'habillage. */
  sizes: string[];
  quantities: Record<string, number>;
  pieces: number;
  /** Hauteur du carton en cm (40 ou 20 pour les formats standards), null si inconnue. */
  heightCm: number | null;
  /**
   * Ancien carton déjà au dépôt (stock restant d'un précédent arrivage), saisi par l'équipe :
   * numéro de colis négatif (-1, -2…), une ou plusieurs tailles, pièces inconnues (0).
   */
  stock?: boolean;
}

/** Ordre des cartons : les anciens d'abord (Stock 1, 2, 3…), puis les colis de la packing list. */
export const boxOrder = (box: number) => (box < 0 ? -1_000_000 - box : box);

/** Nom d'un carton à l'écran et sur les feuilles : « CTN 12 » ou « Stock 3 ». */
export const boxLabel = (box: number) => (box < 0 ? `Stock ${-box}` : `CTN ${box}`);

/** Un ancien carton (stock restant) d'une référence-couleur, à une ou plusieurs tailles. */
export function stockCarton(box: number, reference: string, colorCode: string, sizes: string[], heightCm: number | null): Carton {
  if (box >= 0) throw new Error("Un ancien carton a un numéro négatif.");
  if (!sizes.length) throw new Error("Un ancien carton a au moins une taille.");
  return { box, reference, colorCode, sizes: orderSizes(sizes), quantities: {}, pieces: 0, heightCm, stock: true };
}

/** Tailles sans doublon, dans l'ordre d'habillage. */
const orderSizes = (sizes: string[]) => [...new Set(sizes)].sort((a, b) => sizeRank(a) - sizeRank(b));

/** Change les tailles d'un ancien carton ; sans effet sur un colis de la packing list ou une liste vide. */
export function withStockSizes<T extends { box: number; sizes: string[]; stock?: boolean }>(items: T[], box: number, sizes: string[]): T[] {
  if (!sizes.length) return items;
  return items.map((c) => (c.box === box && c.stock ? { ...c, sizes: orderSizes(sizes) } : c));
}

/** Prochain numéro libre pour un ancien carton (-1, puis -2…). */
export const nextStockBox = (cartons: { box: number }[]) => Math.min(0, ...cartons.map((c) => c.box)) - 1;

/** Hauteur des cartons de la packing list (celle de la majorité : 40 ou 20 cm). */
export function majorityHeight(cartons: Carton[]): 40 | 20 {
  const own = cartons.filter((c) => !c.stock);
  const count = (h: number) => own.filter((c) => (c.heightCm ?? 40) === h).length;
  return count(20) > count(40) ? 20 : 40;
}

export interface ExcludedCarton {
  box: number;
  reason: string;
  lines: { reference: string; colorCode: string; pieces: number; quantities?: Record<string, number> }[];
}

/** Ce que la packing list annonce elle-même, pour vérifier que rien n'a été perdu à la lecture. */
export interface PackingListControl {
  /** « Cartons | | 170 » au-dessus du tableau. */
  declaredCartons: number | null;
  /** Pièces de la ligne TOTAL du tableau des cartons. */
  declaredPieces: number | null;
  /** Pièces lues dans les colonnes de tailles (cartons rangés et mis de côté). */
  countedPieces: number;
  /** Lignes dont la colonne Qty ne correspond pas à la somme des tailles lues. */
  qtyMismatches: { box: number; reference: string; colorCode: string; qty: number; counted: number }[];
  /** Tableau récapitulatif par référence-couleur et par taille, sous le total (null s'il n'y en a pas). */
  recap: { reference: string; colorCode: string; quantities: Record<string, number> }[] | null;
}

export interface PackingListCartons {
  cartons: Carton[];
  /** Cartons à placer à la main : préparés pour une boutique, mélangés, vides. */
  excluded: ExcludedCarton[];
  /** Tailles des colonnes, dans l'ordre de la feuille. */
  sizeColumns: string[];
  control: PackingListControl;
  /**
   * La feuille porte deux grilles l'une au-dessus de l'autre (lettres S, M, L… sur la ligne
   * du dessus, chiffres 27, 28, 29… sur la ligne de titres) : il faut choisir par référence.
   */
  doubleSizeRow: boolean;
  /** Références lues avec les tailles en chiffres (les bas : 28, 29, 30…). */
  numericReferences: string[];
  /** Références absentes du catalogue GestLog : grille devinée d'après la packing list. */
  uncatalogued: string[];
}

/** Grille de tailles du catalogue GestLog, par référence (`Product.sizeScale` découpé). */
export type CatalogueGrids = Record<string, string[]>;

/** Une grille en chiffres (28, 29… / 38, 40…) : celle d'un bas. */
export const isNumericGrid = (grid: string[]) => grid.some((s) => /^\d+([-/]\d+)?$/.test(s.trim())); // « 2XL » n'est pas un chiffre

/**
 * Grille de tailles à garder quand la packing list en porte deux (trame MCS : lettres
 * TU, XS, S… 4XL au-dessus de 27, 28, 29… 46).
 *  - `auto` : chiffres pour une référence dont une quantité tombe dans une colonne sans
 *    lettre (38, 40, 42… : forcément un bas), lettres sinon (chemises, hauts) ;
 *  - `letters` / `numbers` : tout le fichier dans une seule grille.
 */
export type SizeMode = "auto" | "letters" | "numbers";

type Cell = string | number | null | undefined;

const norm = (v: Cell): string =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();

const cleanRef = (v: Cell) => norm(v).replace(/[^A-Z0-9_]/g, "");

/** Taille lettre connue (S, XL, 2XL, TU…) — les tailles de col 29, 30… n'en sont pas. */
const isLetterSize = (v: Cell) => norm(v) !== "" && sizeRank(norm(v)) < 900;
const isSize = (v: Cell) => isLetterSize(v) || /^\d{2,3}$/.test(norm(v));

/** « 60*40*40 » → 40 (la hauteur est la dernière dimension). */
export function cartonHeight(dimensions: Cell): number | null {
  const nums = norm(dimensions).match(/\d+(?:[.,]\d+)?/g);
  if (!nums || nums.length < 3) return null;
  return Math.round(parseFloat(nums[nums.length - 1].replace(",", ".")));
}

const findCol = (row: Cell[], re: RegExp, not?: RegExp) =>
  row.findIndex((c) => re.test(norm(c)) && !(not && not.test(norm(c))));

/**
 * Lit une packing list fournisseur (tableau de lignes, tel que SheetJS le rend avec
 * `header: 1`) et renvoie un carton par « Box number ».
 *
 * Format reconnu (Lizay, Rasen) : ligne de titres `Box number | Client | FULL MCS PRODUCT
 * REF | COLOR CODE | … | Qty | … | Dimensions`, tailles en colonnes. Quand la ligne du
 * dessus porte des lettres (S, M, L…) au-dessus des chiffres (29, 30…), la grille est
 * choisie par référence (`SizeMode`) : lettres pour les hauts, chiffres pour les bas.
 * Les lignes de sous-total (sans n° de carton) sont ignorées.
 */
export function parsePackingListCartons(
  sheet: Cell[][],
  opts: { sizeMode?: SizeMode; grids?: CatalogueGrids } = {}
): PackingListCartons {
  const h = sheet.findIndex(
    (r) => findCol(r ?? [], /^(BOX|CARTON|COLIS|CTN)\b|^N. ?COLIS/) >= 0 && findCol(r ?? [], /REF/) >= 0
  );
  if (h < 0) throw new Error("Packing list : ligne de titres introuvable (Box number + référence).");
  const header = sheet[h];
  const above = sheet[h - 1] ?? [];

  const boxCol = findCol(header, /^(BOX|CARTON|COLIS|CTN)\b|^N. ?COLIS/);
  const refCol = findCol(header, /PRODUCT REF|^REF|^REFERENCE|CODE PRODUIT/);
  const colorCol = findCol(header, /^(COLOR|COLOUR|COULEUR|COLORIS)/, /DESCR|LIBELLE/);
  const clientCol = findCol(header, /^CLIENT/);
  const dimsCol = findCol(header, /^DIMENSION/);
  const qtyCol = findCol(header, /^(QTY|QTE|QUANTITE|TOTAL)/);
  if (refCol < 0 || colorCol < 0) throw new Error("Packing list : colonnes référence / couleur introuvables.");

  const sizeCols = sizeColumnsOf(header, above);
  if (!sizeCols.length) throw new Error("Packing list : aucune colonne de taille reconnue.");

  // Format par défaut : « Carton dimension | | 60*40*40 » au-dessus du tableau ;
  // nombre de cartons annoncé : « Cartons | | 170 ».
  let defaultHeight: number | null = null;
  let declaredCartons: number | null = null;
  for (const r of sheet.slice(0, h)) {
    const c = findCol(r ?? [], /^CARTON DIMENSION/);
    if (c >= 0) defaultHeight = cartonHeight((r ?? []).slice(c + 1).find((v) => norm(v) !== ""));
    const n = findCol(r ?? [], /^(CARTONS|NB CARTONS|NOMBRE DE CARTONS|TOTAL CARTONS)$/);
    if (n >= 0) {
      const v = Number((r ?? []).slice(n + 1).find((x) => norm(x) !== ""));
      if (Number.isInteger(v) && v > 0) declaredCartons = v;
    }
  }
  const qtyMismatches: PackingListControl["qtyMismatches"] = [];
  let lastBoxRow = h;

  type Line = { client: string; reference: string; colorCode: string; raw: Map<number, number>; pieces: number; heightCm: number | null };
  const byBox = new Map<number, Line[]>();
  for (const [i, r] of sheet.slice(h + 1).entries()) {
    if (!r) continue;
    const box = Number(norm(r[boxCol]));
    if (!Number.isInteger(box) || box <= 0) continue; // sous-totaux, TOTAL, récapitulatif, lignes vides
    lastBoxRow = h + 1 + i;
    const raw = rawQuantities(r, sizeCols);
    const pieces = [...raw.values()].reduce((a, b) => a + b, 0);
    const line: Line = {
      client: clientCol >= 0 ? norm(r[clientCol]) : "",
      reference: cleanRef(r[refCol]),
      colorCode: cleanColor(String(r[colorCol] ?? "")),
      raw,
      pieces,
      heightCm: (dimsCol >= 0 ? cartonHeight(r[dimsCol]) : null) ?? defaultHeight,
    };
    const qty = qtyCol >= 0 ? Number(r[qtyCol]) : NaN;
    if (Number.isFinite(qty) && norm(r[qtyCol]) !== "" && qty !== pieces)
      qtyMismatches.push({ box, reference: line.reference, colorCode: line.colorCode, qty, counted: pieces });
    byBox.set(box, [...(byBox.get(box) ?? []), line]);
  }

  // Ligne TOTAL juste après le dernier carton ; le récapitulatif éventuel est en dessous.
  const totalRow = sheet.findIndex((r, i) => i > lastBoxRow && (r ?? []).slice(0, colorCol + 1).some((c) => norm(c) === "TOTAL"));
  const recapRaw = totalRow >= 0 ? readRecap(sheet.slice(totalRow + 1)) : null;

  // Grille de chaque référence : un bas a des quantités dans une colonne sans lettre (38, 40…).
  const mode = opts.sizeMode ?? "auto";
  const numericOnly = (cols: SizeCol[]) => new Set(cols.filter((c) => !c.letter && c.number).map((c) => c.col));
  const numericRefs = new Set<string>();
  const scan = (reference: string, raw: Map<number, number>, only: Set<number>) => {
    for (const col of raw.keys()) if (only.has(col)) numericRefs.add(reference);
  };
  const boxOnly = numericOnly(sizeCols);
  for (const l of [...byBox.values()].flat()) scan(l.reference, l.raw, boxOnly);
  if (recapRaw) {
    const only = numericOnly(recapRaw.cols);
    for (const r of recapRaw.rows) scan(r.reference, r.raw, only);
  }
  // Le catalogue GestLog décide quand il connaît la référence ; sinon, la règle ci-dessus.
  const grids = opts.grids;
  const inNumbers = (reference: string) => {
    const grid = grids?.[reference];
    if (grid?.length) return isNumericGrid(grid);
    return mode === "numbers" || (mode === "auto" && numericRefs.has(reference));
  };
  const sizeOf = (reference: string, c: SizeCol): string => {
    const numbers = inNumbers(reference);
    return (numbers ? (c.number ?? c.letter) : (c.letter ?? c.number))!;
  };
  const toQuantities = (reference: string, raw: Map<number, number>, cols: SizeCol[]) => {
    const quantities: Record<string, number> = {};
    for (const c of cols) {
      const q = raw.get(c.col);
      if (q) quantities[sizeOf(reference, c)] = (quantities[sizeOf(reference, c)] ?? 0) + q;
    }
    return quantities;
  };

  const cartons: Carton[] = [];
  const excluded: ExcludedCarton[] = [];
  for (const [box, rawLines] of [...byBox].sort((a, b) => a[0] - b[0])) {
    const lines = rawLines.map((l) => ({ ...l, quantities: toQuantities(l.reference, l.raw, sizeCols) }));
    const summary = lines.map((l) => ({ reference: l.reference, colorCode: l.colorCode, pieces: l.pieces, quantities: l.quantities }));
    const client = lines.find((l) => l.client)?.client;
    const refs = new Set(lines.map((l) => `${l.reference}|${l.colorCode}`));
    if (client) excluded.push({ box, reason: `préparé pour une boutique (${client})`, lines: summary });
    else if (refs.size > 1) excluded.push({ box, reason: "plusieurs références dans le carton", lines: summary });
    else if (!lines[0].reference || lines.every((l) => l.pieces === 0)) excluded.push({ box, reason: "carton sans référence ou vide", lines: summary });
    else {
      const quantities: Record<string, number> = {};
      for (const l of lines) for (const [s, q] of Object.entries(l.quantities)) quantities[s] = (quantities[s] ?? 0) + q;
      cartons.push({
        box,
        reference: lines[0].reference,
        colorCode: lines[0].colorCode,
        sizes: Object.keys(quantities).sort((a, b) => sizeRank(a) - sizeRank(b)),
        quantities,
        pieces: lines.reduce((s, l) => s + l.pieces, 0),
        heightCm: lines[0].heightCm,
      });
    }
  }
  let declaredPieces: number | null = null;
  if (totalRow >= 0 && qtyCol >= 0) {
    const q = Number(sheet[totalRow][qtyCol]);
    if (q > 0) declaredPieces = q;
  }
  const countedPieces = [...byBox.values()].flat().reduce((s, l) => s + l.pieces, 0);
  return {
    cartons,
    excluded,
    sizeColumns: sizeCols.map((c) => (c.letter ?? c.number)!),
    control: {
      declaredCartons,
      declaredPieces,
      countedPieces,
      qtyMismatches,
      recap: recapRaw
        ? recapRaw.rows.map((r) => ({ reference: r.reference, colorCode: r.colorCode, quantities: toQuantities(r.reference, r.raw, recapRaw.cols) }))
        : null,
    },
    doubleSizeRow: sizeCols.some((c) => c.letter && c.number),
    numericReferences: [...new Set([...byBox.values()].flat().map((l) => l.reference))].filter((r) => r && inNumbers(r)).sort(),
    uncatalogued: grids ? [...new Set([...byBox.values()].flat().map((l) => l.reference))].filter((r) => r && !grids[r]?.length).sort() : [],
  };
}

/**
 * Trame MCS : la ligne des lettres est posée au-dessus des chiffres (TU sur 27, XS sur 28,
 * S sur 29… 4XL sur 36). Sert à remettre dans la bonne grille un placement enregistré avant
 * que les tailles ne viennent du catalogue.
 */
const MCS_LETTER_TO_NUMBER: Record<string, string> = {
  TU: "27", XS: "28", S: "29", M: "30", L: "31", XL: "32", "2XL": "33", "3XL": "34", "4XL": "36",
};
const MCS_NUMBER_TO_LETTER = Object.fromEntries(Object.entries(MCS_LETTER_TO_NUMBER).map(([l, n]) => [n, l]));

/** Taille écrite dans la grille du catalogue (S → 29 pour un bas, 29 → S pour un haut). */
function toGrid(size: string, grid: string[] | undefined): string {
  if (!grid?.length) return size;
  const c = canonSize(size);
  return (isNumericGrid(grid) ? MCS_LETTER_TO_NUMBER[c] : MCS_NUMBER_TO_LETTER[c]) ?? size;
}

function regrid(quantities: Record<string, number>, grid: string[] | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [s, q] of Object.entries(quantities)) out[toGrid(s, grid)] = (out[toGrid(s, grid)] ?? 0) + q;
  return out;
}
const sortedSizes = (q: Record<string, number>) => Object.keys(q).sort((a, b) => sizeRank(a) - sizeRank(b));

/**
 * Remet les tailles d'un placement enregistré dans la grille du catalogue GestLog (ex. un
 * jean lu « L » au lieu de « 31 »). `changed` : au moins une taille a été corrigée.
 */
export function alignSizesToCatalogue<T extends { cartons: Carton[]; excluded: ExcludedCarton[]; control?: PackingListControl | null; placements: Placement[] }>(
  data: T,
  grids: CatalogueGrids
): T & { changed: boolean } {
  let changed = false;
  const fixQ = (reference: string, q: Record<string, number>) => {
    const r = regrid(q, grids[reference]);
    if (Object.keys(r).join() !== Object.keys(q).join()) changed = true;
    return r;
  };
  const cartons = data.cartons.map((c) => {
    if (c.stock) {
      const sizes = c.sizes.map((s) => toGrid(s, grids[c.reference]));
      if (sizes.join() !== c.sizes.join()) changed = true;
      return { ...c, sizes };
    }
    const quantities = fixQ(c.reference, c.quantities);
    return { ...c, quantities, sizes: sortedSizes(quantities) };
  });
  const byBox = new Map(cartons.map((c) => [c.box, c]));
  return {
    ...data,
    cartons,
    excluded: data.excluded.map((e) => ({
      ...e,
      lines: e.lines.map((l) => (l.quantities ? { ...l, quantities: fixQ(l.reference, l.quantities) } : l)),
    })),
    control: data.control
      ? { ...data.control, recap: data.control.recap?.map((r) => ({ ...r, quantities: fixQ(r.reference, r.quantities) })) ?? null }
      : data.control,
    placements: data.placements.map((p) => ({ ...p, sizes: byBox.get(p.box)?.sizes ?? p.sizes })),
    changed,
  };
}

/** Une colonne de tailles : la lettre de la ligne du dessus et le chiffre de la ligne de titres. */
type SizeCol = { col: number; letter: string | null; number: string | null };

/** Pièces par colonne de taille d'une ligne. */
function rawQuantities(r: Cell[], cols: SizeCol[]): Map<number, number> {
  const raw = new Map<number, number>();
  for (const { col } of cols) {
    const q = Number(r[col]);
    if (q > 0) raw.set(col, q);
  }
  return raw;
}

/** Colonnes de tailles : après la couleur, avant la quantité totale (lettre du dessus et chiffre du titre). */
function sizeColumnsOf(header: Cell[], above: Cell[]): SizeCol[] {
  const colorCol = findCol(header, /^(COLOR|COLOUR|COULEUR|COLORIS)/, /DESCR|LIBELLE/);
  const qtyCol = findCol(header, /^(QTY|QTE|QUANTITE|TOTAL)/);
  const last = qtyCol > colorCol ? qtyCol : header.length;
  const cols: SizeCol[] = [];
  for (let j = colorCol + 1; j < last; j++) {
    const letter = isLetterSize(above[j]) ? canonSize(norm(above[j])) : null;
    const number = isSize(header[j]) ? canonSize(norm(header[j])) : null;
    if (letter || number) cols.push({ col: j, letter, number });
  }
  return cols;
}

/**
 * Tableau récapitulatif sous le total (Lizay, Rasen : une ligne par référence-couleur, pièces
 * par taille). Il sert à vérifier, taille par taille, que les cartons contiennent bien tout.
 */
function readRecap(rows: Cell[][]): { cols: SizeCol[]; rows: { reference: string; colorCode: string; raw: Map<number, number> }[] } | null {
  const h = rows.findIndex((r) => findCol(r ?? [], /PRODUCT REF|^REF|^REFERENCE|CODE PRODUIT/) >= 0);
  if (h < 0) return null;
  const header = rows[h];
  const refCol = findCol(header, /PRODUCT REF|^REF|^REFERENCE|CODE PRODUIT/);
  const colorCol = findCol(header, /^(COLOR|COLOUR|COULEUR|COLORIS)/, /DESCR|LIBELLE/);
  if (colorCol < 0) return null;
  const cols = sizeColumnsOf(header, rows[h - 1] ?? []);
  if (!cols.length) return null;
  const byKey = new Map<string, { reference: string; colorCode: string; raw: Map<number, number> }>();
  for (const r of rows.slice(h + 1)) {
    const reference = cleanRef(r?.[refCol]);
    if (!r || !reference || reference === "TOTAL") continue;
    const colorCode = cleanColor(String(r[colorCol] ?? ""));
    const e = byKey.get(`${reference}|${colorCode}`) ?? { reference, colorCode, raw: new Map<number, number>() };
    for (const [col, q] of rawQuantities(r, cols)) e.raw.set(col, (e.raw.get(col) ?? 0) + q);
    byKey.set(`${reference}|${colorCode}`, e);
  }
  return byKey.size ? { cols, rows: [...byKey.values()] } : null;
}

// ─── Le dépôt ───────────────────────────────────────────────────────────────

/** Une allée du plan du dépôt : premier et dernier numéro d'étagère utilisables. */
export interface WarehouseRow {
  row: string;
  start: number;
  end: number;
}

export interface Slot {
  row: string;
  shelf: number;
  position: Position;
  /** Cartons de 20 cm : 1 = en bas de la pile, 2 = au-dessus. null pour les 40 cm. */
  level: 1 | 2 | null;
}

/** Ordre de parcours des allées : A, AA, B, BB… H, HH, I, II. */
export function rowOrder(a: string, b: string): number {
  const A = a.toUpperCase();
  const B = b.toUpperCase();
  return A[0].localeCompare(B[0]) || A.length - B.length || A.localeCompare(B);
}

export const columnOf = (shelf: number) => Math.ceil(shelf / SHELVES_PER_COLUMN);
/** Étage d'une étagère dans sa colonne : 1 = au sol, 5 = en haut. */
export const levelOf = (shelf: number) => ((shelf - 1) % SHELVES_PER_COLUMN) + 1;

/** « H » + numéro sur 2 chiffres : H03, HH12, H101. */
export const shelfLabel = (row: string, shelf: number) => `${row.toUpperCase()}${String(shelf).padStart(2, "0")}`;

/** Casier de la feuille de manutention : H03G, ou H03G-bas / H03G-haut pour les cartons de 20 cm. */
export const slotLabel = (s: Slot) =>
  `${shelfLabel(s.row, s.shelf)}${s.position}${s.level === 1 ? "-bas" : s.level === 2 ? "-haut" : ""}`;

/** « H 12 », « h12 », « MM01 », « H03G », « H03G-haut » → allée, étagère, position, niveau. */
export function parseLocation(input: string): { row: string; shelf: number; position: Position | null; level: 1 | 2 | null } | null {
  const m = norm(input).replace(/\s+/g, "").match(/^([A-Z])(\1?)(\d{1,3})([GMD])?(?:-?(BAS|HAUT))?$/);
  if (!m) return null;
  return {
    row: m[1] + m[2],
    shelf: parseInt(m[3], 10),
    position: (m[4] as Position) ?? null,
    level: m[5] === "BAS" ? 1 : m[5] === "HAUT" ? 2 : null,
  };
}

/** Case d'une étagère, sans le niveau bas / haut : « H03G ». Unité du suivi d'occupation. */
export const positionKey = (s: { row: string; shelf: number; position: Position }) => `${shelfLabel(s.row, s.shelf)}${s.position}`;

/** Colonne d'une place : « H|2 » (allée + n° de colonne). */
export const columnKey = (s: { row: string; shelf: number }) => `${s.row}|${columnOf(s.shelf)}`;

/** Étagères d'une colonne, bornées par le plan : « H06–H10 ». */
export function columnLabel(row: string, col: number, rows: WarehouseRow[]): string {
  const b = rows.find((r) => r.row === row);
  const first = Math.max((col - 1) * SHELVES_PER_COLUMN + 1, b?.start ?? 1);
  const last = Math.min(col * SHELVES_PER_COLUMN, b?.end ?? Infinity);
  return `${shelfLabel(row, first)}–${shelfLabel(row, last)}`;
}

/**
 * Colonnes à remplir, à partir de l'emplacement de départ, en enchaînant les allées
 * dans l'ordre du dépôt. Chaque colonne = liste ordonnée de places : étagère par
 * étagère de bas en haut, puis G, M, D (et bas/haut pour les cartons de 20 cm).
 * Les cases déjà occupées (`occupied`, clés « H03G ») sont sautées ; une colonne
 * entièrement occupée disparaît.
 */
export function columnsFrom(rows: WarehouseRow[], start: string, stack: 1 | 2, occupied?: ReadonlySet<string>): Slot[][] {
  const loc = parseLocation(start);
  if (!loc) throw new Error(`Emplacement de départ illisible : « ${start} » (ex. H01, MM12).`);
  const sorted = [...rows].filter((r) => r.end >= r.start).sort((a, b) => rowOrder(a.row, b.row));
  const first = sorted.findIndex((r) => r.row.toUpperCase() === loc.row);
  if (first < 0) throw new Error(`L'allée ${loc.row} n'est pas dans le plan du dépôt.`);
  const r0 = sorted[first];
  if (loc.shelf < r0.start || loc.shelf > r0.end)
    throw new Error(`${shelfLabel(loc.row, loc.shelf)} est hors de l'allée ${loc.row} (${r0.start} à ${r0.end}).`);

  const columns: Slot[][] = [];
  for (const [i, r] of sorted.slice(first).entries()) {
    let current: Slot[] = [];
    let currentCol = -1;
    for (let n = i === 0 ? loc.shelf : r.start; n <= r.end; n++) {
      if (columnOf(n) !== currentCol) {
        if (current.length) columns.push(current);
        current = [];
        currentCol = columnOf(n);
      }
      for (const position of POSITIONS) {
        if (occupied?.has(positionKey({ row: r.row.toUpperCase(), shelf: n, position }))) continue;
        for (let l = 1; l <= stack; l++) current.push({ row: r.row.toUpperCase(), shelf: n, position, level: stack === 2 ? (l as 1 | 2) : null });
      }
    }
    if (current.length) columns.push(current);
  }
  return columns;
}

// ─── Le placement ───────────────────────────────────────────────────────────

export interface Placement {
  box: number;
  reference: string;
  colorCode: string;
  sizes: string[];
  pieces: number;
  slot: Slot;
  /** Ancien carton (stock restant), voir `Carton.stock`. */
  stock?: boolean;
  /** Carton en plus glissé au milieu : n° des cartons qu'il a poussés d'une case (ils reculent s'il est retiré). */
  shifted?: number[];
}

export interface PlacementOptions {
  /** Emplacement de départ, toujours choisi par l'équipe (H01, H56, MM01…). */
  start: string;
  rows: WarehouseRow[];
  /**
   * Trous tolérés en fin de colonne plutôt que de couper une référence-couleur sur deux
   * colonnes. Défaut 2 (sur le plan Lizay, l'équipe laisse 1 trou en colonne 1).
   */
  maxHolesPerColumn?: number;
  /** Cases déjà occupées par d'autres lots ou du stock plus ancien (clés « H03G »). */
  occupied?: ReadonlySet<string>;
  /** Cartons gardés en rayon par produit-couleur-taille, le reste part au dépôt 2 (défaut 2). */
  maxPerSku?: number;
  /** Cartons déjà en rayon avant cet arrivage, par « REF|COL|TAILLE » (comptent pour le dépôt 2). */
  alreadyInShelf?: ReadonlyMap<string, number>;
  /** Format imposé (sinon : celui de la majorité des cartons). */
  heightCm?: 40 | 20;
}

export interface PlacementResult {
  /** Hauteur des cartons placés (40 ou 20 cm). */
  heightCm: 40 | 20;
  placements: Placement[];
  /** Places laissées vides dans les colonnes remplies (hors dernière colonne entamée). */
  holes: Slot[];
  /** Cartons d'un autre format : à placer à la main. */
  otherFormat: Carton[];
  /** Cartons qui n'ont pas trouvé de place (plan du dépôt épuisé). */
  unplaced: Carton[];
  /** Cartons en surplus (3ᵉ carton et suivants d'un même produit-couleur-taille) : dépôt 2. */
  depot2: Carton[];
  /** Première place libre après le dernier carton : départ suggéré du prochain arrivage. */
  nextFree: Slot | null;
}

/** Cartons gardés en rayon par produit-couleur-taille ; les suivants vont au dépôt 2. */
export const MAX_CARTONS_PER_SKU = 2;

/**
 * Règle du dépôt 2 : au-delà de `max` cartons d'un même produit-couleur-taille (cartons
 * d'une seule taille), les cartons en plus sont rangés au dépôt 2. On garde en rayon les
 * plus petits numéros de colis. Un carton multitaille reste toujours en rayon.
 */
export function splitDepot2(
  cartons: Carton[],
  max = MAX_CARTONS_PER_SKU,
  /** Cartons déjà en rayon par produit-couleur-taille (« REF|COL|TAILLE »), rangés avant cet arrivage. */
  already?: ReadonlyMap<string, number>
): { shelf: Carton[]; depot2: Carton[] } {
  const count = new Map<string, number>(already ?? []);
  const depot2 = new Set<number>();
  for (const c of [...cartons].sort((a, b) => boxOrder(a.box) - boxOrder(b.box))) {
    if (c.sizes.length !== 1) continue;
    const k = skuKey(c);
    const n = (count.get(k) ?? 0) + 1;
    count.set(k, n);
    if (n > max) depot2.add(c.box);
  }
  return { shelf: cartons.filter((c) => !depot2.has(c.box)), depot2: cartons.filter((c) => depot2.has(c.box)) };
}

export const skuKey = (c: { reference: string; colorCode: string; sizes: string[] }) => `${c.reference}|${c.colorCode}|${c.sizes[0]}`;

/** Cartons d'une seule taille par produit-couleur-taille (pour la règle du dépôt 2). */
export function countBySku(cartons: { reference: string; colorCode: string; sizes: string[] }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of cartons) if (c.sizes.length === 1) m.set(skuKey(c), (m.get(skuKey(c)) ?? 0) + 1);
  return m;
}

interface Group {
  key: string;
  cartons: Carton[];
  /** Suite d'une référence-couleur coupée en fin de colonne : à placer en tête de la suivante. */
  continuation: boolean;
}

/**
 * Ordre des cartons d'une référence-couleur : la « suite » d'abord (un carton par taille,
 * de la plus petite à la plus grande ; un carton multitaille compte pour sa plus petite
 * taille, un carton d'une seule taille passe avant), puis les cartons en double.
 * Ex. C006/6 : S/M, M, L, XL, 2XL, 3XL/4XL, puis le 2ᵉ L et le 2ᵉ XL.
 */
export function orderGroupCartons(cartons: Carton[]): Carton[] {
  const key = (c: Carton) => sizeRank(c.sizes[0] ?? "");
  const sorted = [...cartons].sort((a, b) => key(a) - key(b) || a.sizes.length - b.sizes.length || boxOrder(a.box) - boxOrder(b.box));
  const run: Carton[] = [];
  const doubles: Carton[] = [];
  const seen = new Set<number>();
  for (const c of sorted) {
    if (seen.has(key(c))) doubles.push(c);
    else {
      seen.add(key(c));
      run.push(c);
    }
  }
  return [...run, ...doubles];
}

/**
 * Sous-ensemble de groupes dont la somme est la plus proche possible de `target` sans
 * la dépasser, en préférant les groupes les plus tôt dans la liste (déterministe).
 */
function bestSubset(sizes: number[], target: number): number[] {
  const n = sizes.length;
  // reach[i][s] : on peut faire exactement s avec les groupes i..n-1.
  const reach: boolean[][] = Array.from({ length: n + 1 }, () => Array(target + 1).fill(false));
  reach[n][0] = true;
  for (let i = n - 1; i >= 0; i--)
    for (let s = 0; s <= target; s++) reach[i][s] = reach[i + 1][s] || (sizes[i] <= s && reach[i + 1][s - sizes[i]]);
  let t = target;
  while (t > 0 && !reach[0][t]) t--;
  const picked: number[] = [];
  for (let i = 0; i < n && t > 0; i++) {
    if (sizes[i] <= t && reach[i + 1][t - sizes[i]]) {
      picked.push(i);
      t -= sizes[i];
    }
  }
  return picked;
}

/**
 * Calcule le placement : colonne par colonne, on choisit les références-couleurs qui
 * remplissent le mieux les places libres (le « Tetris » de l'équipe), une
 * référence-couleur restant groupée et, autant que possible, dans une seule colonne.
 */
export function computePlacement(all: Carton[], opts: PlacementOptions): PlacementResult {
  const maxHoles = opts.maxHolesPerColumn ?? 2;

  // Dépôt 2 : les cartons en surplus d'une même taille ne vont pas en rayon.
  const { shelf, depot2 } = splitDepot2(all, opts.maxPerSku ?? MAX_CARTONS_PER_SKU, opts.alreadyInShelf);
  const cartons = shelf;

  // Format : celui de la majorité des cartons de la packing list ; les autres sont à placer à la main.
  const heightCm = opts.heightCm ?? majorityHeight(cartons);
  const placeable = cartons.filter((c) => (c.heightCm ?? 40) === heightCm);
  const otherFormat = cartons.filter((c) => (c.heightCm ?? 40) !== heightCm);

  // Groupes référence-couleur, dans l'ordre d'apparition sur la packing list.
  const byKey = new Map<string, Carton[]>();
  for (const c of placeable) {
    const k = `${c.reference}|${c.colorCode}`;
    byKey.set(k, [...(byKey.get(k) ?? []), c]);
  }
  let queue: Group[] = [...byKey].map(([key, cs]) => ({ key, cartons: orderGroupCartons(cs), continuation: false }));

  const columns = columnsFrom(opts.rows, opts.start, heightCm === 20 ? 2 : 1, opts.occupied);
  const placements: Placement[] = [];
  const holes: Slot[] = [];
  let lastColumn = -1;
  let lastSlotIndex = -1;

  const put = (cs: Carton[], slots: Slot[]) =>
    cs.forEach((c, i) =>
      placements.push({
        box: c.box,
        reference: c.reference,
        colorCode: c.colorCode,
        sizes: c.sizes,
        pieces: c.pieces,
        slot: slots[i],
        ...(c.stock ? { stock: true } : {}),
      })
    );

  for (const [ci, column] of columns.entries()) {
    if (!queue.length) break;
    let used = 0;
    const fill = (cs: Carton[]) => {
      put(cs, column.slice(used, used + cs.length));
      used += cs.length;
    };
    // Coupe le premier groupe de la file pour remplir le reste de la colonne.
    const split = (idx: number) => {
      const g = queue[idx];
      const room = column.length - used;
      fill(g.cartons.slice(0, room));
      queue.splice(idx, 1);
      queue.unshift({ key: g.key, cartons: g.cartons.slice(room), continuation: true });
    };

    // 1. La suite d'une référence coupée passe en tête.
    if (queue[0].continuation) {
      const g = queue[0];
      if (g.cartons.length > column.length - used) {
        split(0);
        lastColumn = ci;
        lastSlotIndex = used - 1;
        continue;
      }
      fill(g.cartons);
      queue.shift();
    }

    // 2. Les références qui remplissent le mieux la place restante.
    const room = column.length - used;
    const picked = bestSubset(queue.map((g) => g.cartons.length), room);
    for (const i of picked) fill(queue[i].cartons);
    queue = queue.filter((_, i) => !picked.includes(i));

    // 3. Trop de vide : on commence la référence suivante, elle continuera dans la colonne suivante.
    if (queue.length && column.length - used > maxHoles) split(0);

    if (used > 0) {
      lastColumn = ci;
      lastSlotIndex = used - 1;
    }
    if (queue.length) holes.push(...column.slice(used));
  }

  // Les places vides de la dernière colonne entamée ne sont pas des trous : c'est la suite.
  const lastCol = columns[lastColumn] ?? [];
  const tail = new Set(lastCol.slice(lastSlotIndex + 1));
  const realHoles = holes.filter((s) => !tail.has(s));
  const nextFree =
    lastCol[lastSlotIndex + 1] ?? columns[lastColumn + 1]?.[0] ?? (lastColumn < 0 ? (columns[0]?.[0] ?? null) : null);

  return {
    heightCm,
    placements,
    holes: realHoles,
    otherFormat,
    unplaced: queue.flatMap((g) => g.cartons),
    depot2,
    nextFree,
  };
}

// ─── Corrections manuelles ──────────────────────────────────────────────────

/**
 * Déplace un carton vers un casier (« H12D »). Si le casier est occupé, les deux cartons
 * échangent leurs places (comme les applis sur un téléphone).
 */
export function moveCarton(placements: Placement[], box: number, target: string): Placement[] {
  const loc = parseLocation(target);
  if (!loc || !loc.position) throw new Error(`Casier illisible : « ${target} » (ex. H12G).`);
  const from = placements.find((p) => p.box === box);
  if (!from) throw new Error(`Carton ${box} introuvable.`);
  const to: Slot = { row: loc.row, shelf: loc.shelf, position: loc.position, level: from.slot.level === null ? null : (loc.level ?? from.slot.level) };
  const same = (a: Slot, b: Slot) => a.row === b.row && a.shelf === b.shelf && a.position === b.position && a.level === b.level;
  const occupant = placements.find((p) => p.box !== box && same(p.slot, to));
  return placements.map((p) =>
    p.box === box ? { ...p, slot: to } : occupant && p.box === occupant.box ? { ...p, slot: from.slot } : p
  );
}

// ─── Contrôle du placement ──────────────────────────────────────────────────

export interface PlacementIssue {
  /** error : quelque chose manque ou est faux, à corriger ; warning : à savoir, avec la raison. */
  level: "error" | "warning";
  topic: "colis" | "pieces" | "place" | "groupe";
  message: string;
  /** Référence-couleur concernée (« SMCHML_C006|6 »), pour la mettre en évidence. */
  key?: string;
  boxes?: number[];
}

export interface PlacementCheck {
  issues: PlacementIssue[];
  counts: {
    /** Cartons lus (rangés + mis de côté). */
    boxes: number;
    placed: number;
    excluded: number;
    otherFormat: number;
    unplaced: number;
    /** Cartons en surplus envoyés au dépôt 2. */
    depot2: number;
    piecesRead: number;
    piecesPlaced: number;
    piecesAside: number;
    piecesDepot2: number;
  };
  /** Cartons d'un autre format que celui rangé : à placer à la main. */
  otherFormat: Carton[];
  /** Cartons du bon format sans casier. */
  unplaced: Carton[];
  /** Cartons à ranger au dépôt 2 (3ᵉ carton et suivants d'un même produit-couleur-taille). */
  depot2: Carton[];
  /** Références-couleurs rangées d'un seul bloc, dans une seule colonne. */
  groupsOk: number;
  groups: number;
}

export interface CheckInput {
  cartons: Carton[];
  excluded: ExcludedCarton[];
  control?: PackingListControl | null;
  placements: Placement[];
  heightCm: 40 | 20;
  start: string;
  rows: WarehouseRow[];
  occupied?: ReadonlySet<string>;
  maxHolesPerColumn?: number;
  maxPerSku?: number;
  /** Grilles du catalogue GestLog : une taille lue hors de la grille est une erreur. */
  grids?: CatalogueGrids;
  /** Cartons déjà en rayon avant cet arrivage (dépôt 2), par « REF|COL|TAILLE ». */
  alreadyInShelf?: ReadonlyMap<string, number>;
  /**
   * Réassort rangé à la suite du stock existant (« REF|COL » → explication) : le groupe
   * continue celui d'un autre lot, il n'est pas contrôlé comme un groupe neuf.
   */
  reassort?: ReadonlyMap<string, string>;
}

const refLabel = (reference: string, colorCode: string) => `${reference}/${colorCode}`;
const ctn = (boxes: number[]) => {
  const sorted = [...boxes].sort((a, b) => a - b);
  const own = sorted.filter((b) => b > 0);
  const old = sorted.filter((b) => b < 0).reverse();
  return [own.length ? `CTN ${own.join(", ")}` : "", old.length ? `Stock ${old.map((b) => -b).join(", ")}` : ""].filter(Boolean).join(" + ");
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

/**
 * Vérifie un placement (calculé puis éventuellement corrigé à la main) :
 *  1. tous les colis de la packing list sont traités (rangés, ou mis de côté avec une raison) ;
 *  2. aucune pièce ne manque (colonne Qty, ligne TOTAL, récapitulatif par taille) ;
 *  3. chaque carton a une case à lui, dans le plan, libre ;
 *  4. chaque référence-couleur est d'un seul bloc, dans une seule colonne, tailles dans
 *     l'ordre — sinon un avertissement dit laquelle et pourquoi.
 */
export function checkPlacement(input: CheckInput): PlacementCheck {
  const { cartons, excluded, control, placements, heightCm, rows } = input;
  const issues: PlacementIssue[] = [];
  const stack: 1 | 2 = heightCm === 20 ? 2 : 1;
  const maxHoles = input.maxHolesPerColumn ?? 2;

  // ── 1. Colis ──
  const placedBoxes = new Map<number, Placement[]>();
  for (const p of placements) placedBoxes.set(p.box, [...(placedBoxes.get(p.box) ?? []), p]);
  const cartonByBox = new Map(cartons.map((c) => [c.box, c]));
  const maxPerSku = input.maxPerSku ?? MAX_CARTONS_PER_SKU;
  const toDepot2 = new Set(splitDepot2(cartons, maxPerSku, input.alreadyInShelf).depot2.map((c) => c.box));
  const depot2 = cartons.filter((c) => !placedBoxes.has(c.box) && toDepot2.has(c.box));
  const aside = cartons.filter((c) => !placedBoxes.has(c.box) && !toDepot2.has(c.box));
  const otherFormat = aside.filter((c) => (c.heightCm ?? 40) !== heightCm);
  const unplaced = aside.filter((c) => (c.heightCm ?? 40) === heightCm);
  // Les anciens cartons (stock restant) ne sont pas dans la packing list.
  const fromList = cartons.filter((c) => !c.stock);
  const allBoxes = [...new Set([...fromList.map((c) => c.box), ...excluded.map((e) => e.box)])].sort((a, b) => a - b);

  if (control?.declaredCartons && control.declaredCartons !== allBoxes.length)
    issues.push({
      level: "error",
      topic: "colis",
      message: `La packing list annonce ${control.declaredCartons} cartons, GestLog en a lu ${allBoxes.length}. Vérifiez qu'aucune ligne n'a été oubliée.`,
    });
  const max = allBoxes.at(-1) ?? 0;
  if (max > 0 && max <= 5000) {
    const have = new Set(allBoxes);
    const missing: number[] = [];
    for (let b = 1; b <= max; b++) if (!have.has(b)) missing.push(b);
    if (missing.length)
      issues.push({
        level: "warning",
        topic: "colis",
        message: `Numéros de colis absents de la packing list : ${missing.slice(0, 20).join(", ")}${missing.length > 20 ? "…" : ""}. À vérifier avec le fournisseur.`,
        boxes: missing,
      });
  }
  const unplacedOld = unplaced.filter((c) => c.stock);
  const unplacedNew = unplaced.filter((c) => !c.stock);
  if (unplacedNew.length)
    issues.push({
      level: "error",
      topic: "colis",
      message: `${plural(unplacedNew.length, "carton")} sans casier (${ctn(unplacedNew.map((c) => c.box))}) : plus de place dans le plan du dépôt à partir du départ choisi.`,
      boxes: unplacedNew.map((c) => c.box),
    });
  if (unplacedOld.length)
    issues.push({
      level: "error",
      topic: "colis",
      message: `${plural(unplacedOld.length, "ancien carton", "anciens cartons")} sans casier (${ctn(unplacedOld.map((c) => c.box))}) : clique sur Recalculer, ou glisse-les sur une case libre.`,
      boxes: unplacedOld.map((c) => c.box),
    });
  if (otherFormat.length)
    issues.push({
      level: "warning",
      topic: "colis",
      message: `${plural(otherFormat.length, "carton")} d'un autre format que ${heightCm} cm (${ctn(otherFormat.map((c) => c.box))}) : à ranger à la main.`,
      boxes: otherFormat.map((c) => c.box),
    });
  for (const [box, ps] of placedBoxes) {
    const c = cartonByBox.get(box);
    if (!c)
      issues.push({ level: "error", topic: "colis", message: `CTN ${box} est rangé mais n'est pas dans la packing list.`, boxes: [box] });
    else if (ps.length > 1)
      issues.push({ level: "error", topic: "colis", message: `CTN ${box} est rangé ${ps.length} fois (${ps.map((p) => slotLabel(p.slot)).join(", ")}).`, boxes: [box] });
    else if (ps[0].reference !== c.reference || ps[0].colorCode !== c.colorCode || ps[0].pieces !== c.pieces)
      issues.push({ level: "error", topic: "colis", message: `CTN ${box} : le placement ne correspond plus à la packing list (référence ou pièces).`, boxes: [box] });
  }

  // ── 2. Pièces ──
  const piecesOf = (cs: { pieces: number }[]) => cs.reduce((s, c) => s + c.pieces, 0);
  const piecesExcluded = excluded.reduce((s, e) => s + piecesOf(e.lines), 0);
  const piecesRead = piecesOf(fromList) + piecesExcluded;
  const piecesPlaced = piecesOf(placements.filter((p) => cartonByBox.has(p.box)));
  const piecesAside = piecesOf(otherFormat) + piecesOf(unplaced) + piecesExcluded;
  const piecesDepot2 = piecesOf(depot2);
  if (piecesPlaced + piecesAside + piecesDepot2 !== piecesRead)
    issues.push({
      level: "error",
      topic: "pieces",
      message: `${piecesRead} pièces lues, mais ${piecesPlaced} rangées + ${piecesDepot2} au dépôt 2 + ${piecesAside} mises de côté = ${piecesPlaced + piecesDepot2 + piecesAside}.`,
    });
  for (const m of control?.qtyMismatches ?? [])
    issues.push({
      level: "error",
      topic: "pieces",
      message: `CTN ${m.box} (${refLabel(m.reference, m.colorCode)}) : la colonne Qty indique ${m.qty} pièces, les tailles lues en donnent ${m.counted}. Une colonne de taille n'a peut-être pas été reconnue.`,
      key: `${m.reference}|${m.colorCode}`,
      boxes: [m.box],
    });
  if (control?.declaredPieces != null && control.declaredPieces !== control.countedPieces)
    issues.push({
      level: "error",
      topic: "pieces",
      message: `Ligne TOTAL de la packing list : ${control.declaredPieces} pièces ; GestLog en a lu ${control.countedPieces} (écart ${control.countedPieces - control.declaredPieces}).`,
    });
  if (control?.recap) {
    // Quantités par référence-couleur et par taille dans les cartons (rangés et mis de côté).
    const got = new Map<string, Record<string, number>>();
    const add = (k: string, qs: Record<string, number>) => {
      const e = got.get(k) ?? {};
      for (const [size, q] of Object.entries(qs)) e[size] = (e[size] ?? 0) + q;
      got.set(k, e);
    };
    for (const c of fromList) add(`${c.reference}|${c.colorCode}`, c.quantities);
    for (const e of excluded) for (const l of e.lines) add(`${l.reference}|${l.colorCode}`, l.quantities ?? {});
    const recapKeys = new Set<string>();
    for (const r of control.recap) {
      const k = `${r.reference}|${r.colorCode}`;
      recapKeys.add(k);
      const have = got.get(k) ?? {};
      const diffs = [...new Set([...Object.keys(r.quantities), ...Object.keys(have)])]
        .sort((a, b) => sizeRank(a) - sizeRank(b))
        .filter((size) => (r.quantities[size] ?? 0) !== (have[size] ?? 0))
        .map((size) => `${size} : ${have[size] ?? 0} au lieu de ${r.quantities[size] ?? 0}`);
      if (diffs.length)
        issues.push({
          level: "error",
          topic: "pieces",
          message: `${refLabel(r.reference, r.colorCode)} : les cartons ne correspondent pas au récapitulatif (${diffs.join(" ; ")}).`,
          key: k,
        });
    }
    for (const k of got.keys())
      if (!recapKeys.has(k))
        issues.push({
          level: "error",
          topic: "pieces",
          message: `${refLabel(...(k.split("|") as [string, string]))} est dans les cartons mais pas dans le récapitulatif de la packing list.`,
          key: k,
        });
  }

  // Tailles : celles du catalogue GestLog, sinon la packing list a été mal lue.
  if (input.grids) {
    const bad = new Map<string, Set<string>>();
    const look = (reference: string, colorCode: string, sizes: string[]) => {
      const grid = input.grids![reference];
      if (!grid?.length) return;
      const ok = new Set(grid.map((g) => canonSize(g.trim())));
      for (const s of sizes)
        if (!ok.has(canonSize(s))) {
          const k = `${reference}|${colorCode}`;
          bad.set(k, (bad.get(k) ?? new Set()).add(s));
        }
    };
    for (const c of cartons) look(c.reference, c.colorCode, c.sizes);
    for (const e of excluded) for (const l of e.lines) look(l.reference, l.colorCode, Object.keys(l.quantities ?? {}));
    for (const [k, sizes] of bad) {
      const [reference, colorCode] = k.split("|");
      issues.push({
        level: "error",
        topic: "pieces",
        message: `${refLabel(reference, colorCode)} : taille${sizes.size > 1 ? "s" : ""} ${[...sizes].sort((a, b) => sizeRank(a) - sizeRank(b)).join(", ")} absente${sizes.size > 1 ? "s" : ""} de la grille GestLog (${input.grids[reference].join(", ")}).`,
        key: k,
      });
    }
  }

  // ── 3. Cases ──
  const bySlot = new Map<string, Placement[]>();
  for (const p of placements) bySlot.set(slotLabel(p.slot), [...(bySlot.get(slotLabel(p.slot)) ?? []), p]);
  for (const [label, ps] of bySlot)
    if (ps.length > 1)
      issues.push({ level: "error", topic: "place", message: `${label} contient ${ps.length} cartons (${ctn(ps.map((p) => p.box))}).`, boxes: ps.map((p) => p.box) });
  for (const p of placements) {
    const b = rows.find((r) => r.row === p.slot.row);
    if (!b || p.slot.shelf < b.start || p.slot.shelf > b.end)
      issues.push({ level: "error", topic: "place", message: `CTN ${p.box} est en ${slotLabel(p.slot)}, qui n'existe pas dans le plan du dépôt.`, boxes: [p.box] });
    else if (input.occupied?.has(positionKey(p.slot)))
      issues.push({ level: "error", topic: "place", message: `CTN ${p.box} est en ${slotLabel(p.slot)}, une case déjà occupée par un autre lot.`, boxes: [p.box] });
  }

  // Règle du dépôt 2 : pas plus de `maxPerSku` cartons d'une même taille en rayon.
  const inShelf = new Map<string, number[]>();
  for (const p of placements) {
    const c = cartonByBox.get(p.box);
    if (c && c.sizes.length === 1) inShelf.set(skuKey(c), [...(inShelf.get(skuKey(c)) ?? []), c.box]);
  }
  for (const [k, boxes] of inShelf) {
    const before = input.alreadyInShelf?.get(k) ?? 0;
    if (boxes.length + before > maxPerSku) {
      const [reference, colorCode, size] = k.split("|");
      issues.push({
        level: "warning",
        topic: "place",
        message: `${refLabel(reference, colorCode)} taille ${size} : ${boxes.length + before} cartons en rayon (${ctn(boxes)}${before ? ` + ${before} déjà rangé${before > 1 ? "s" : ""}` : ""}), la règle en garde ${maxPerSku} ; les autres vont au dépôt 2.`,
        key: `${reference}|${colorCode}`,
        boxes,
      });
    }
  }

  // ── 4. Regroupement ──
  let walk: Slot[] = [];
  let natural: Slot[][] = [];
  try {
    walk = columnsFrom(rows, input.start, stack, input.occupied).flat();
    natural = columnsFrom(rows, input.start, stack);
  } catch {
    /* départ illisible : le contrôle de regroupement se contente des colonnes */
  }
  const walkIndex = new Map(walk.map((s, i) => [slotLabel(s), i]));
  const naturalSize = new Map(natural.map((c) => [columnKey(c[0]), c.length]));
  const fullColumn = SHELVES_PER_COLUMN * POSITIONS.length * stack;
  const freeIn = (key: string) => walk.filter((s) => columnKey(s) === key).length;
  const occupantAt = new Map(placements.map((p) => [slotLabel(p.slot), p]));

  const groups = new Map<string, Placement[]>();
  for (const p of placements) {
    if (!cartonByBox.has(p.box)) continue;
    const k = `${p.reference}|${p.colorCode}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  let groupsOk = 0;
  for (const [k, ps] of groups) {
    const [reference, colorCode] = k.split("|");
    const name = refLabel(reference, colorCode);
    const boxes = ps.map((p) => p.box);
    const note = input.reassort?.get(k);
    if (note) {
      // Réassort : le groupe prolonge celui d'un arrivage précédent, rangé ailleurs que le départ.
      issues.push({ level: "warning", topic: "groupe", message: `${name} : ${note}`, key: k, boxes });
      groupsOk++;
      continue;
    }
    let ok = true;
    const warn = (message: string) => {
      ok = false;
      issues.push({ level: "warning", topic: "groupe", message: `${name} : ${message}`, key: k, boxes });
    };

    // Cartons de la référence restés hors des étagères.
    const left = [...otherFormat, ...unplaced].filter((c) => `${c.reference}|${c.colorCode}` === k);
    if (left.length)
      warn(
        `${plural(left.length, "carton")} (${ctn(left.map((c) => c.box))}) ne ${left.length > 1 ? "sont" : "est"} pas rangé${left.length > 1 ? "s" : ""} avec les autres : ${
          left.every((c) => (c.heightCm ?? 40) !== heightCm) ? "autre format de carton" : "plus de place dans le plan"
        }.`
      );

    const idx = ps.map((p) => walkIndex.get(slotLabel(p.slot)));
    const outside = ps.filter((_, i) => idx[i] === undefined);
    if (outside.length)
      warn(`${ctn(outside.map((p) => p.box))} hors du parcours de rangement (avant le départ ${input.start} ou dans une case occupée) : déplacé à la main.`);
    else if (walk.length) {
      // Un seul bloc : entre le premier et le dernier carton, ni autre référence ni case vide.
      const lo = Math.min(...(idx as number[]));
      const hi = Math.max(...(idx as number[]));
      const intruders = new Set<number>();
      let gaps = 0;
      for (let i = lo; i <= hi; i++) {
        const o = occupantAt.get(slotLabel(walk[i]));
        if (!o) gaps++;
        else if (`${o.reference}|${o.colorCode}` !== k) intruders.add(o.box);
      }
      if (intruders.size)
        warn(`pas d'un seul bloc, ${ctn([...intruders])} d'une autre référence ${intruders.size > 1 ? "sont" : "est"} au milieu : déplacé à la main.`);
      else if (gaps)
        warn(`${plural(gaps, "case vide", "cases vides")} au milieu de la référence : déplacé à la main.`);
      else {
        // Tailles dans l'ordre (la suite, puis les doubles).
        const expected = orderGroupCartons(ps.map((p) => cartonByBox.get(p.box)!)).map((c) => c.box);
        const actual = [...ps].sort((a, b) => walkIndex.get(slotLabel(a.slot))! - walkIndex.get(slotLabel(b.slot))!).map((p) => p.box);
        if (expected.join() !== actual.join()) warn("tailles pas dans l'ordre habituel (la suite S → 4XL, puis les doubles) : déplacé à la main.");
      }
    }

    // Une seule colonne, ou pourquoi plusieurs.
    const cols = [...new Set([...ps].sort((a, b) => rowOrder(a.slot.row, b.slot.row) || a.slot.shelf - b.slot.shelf).map((p) => columnKey(p.slot)))];
    if (cols.length > 1) {
      const firstRow = cols[0].split("|")[0];
      const labels = cols.map((c) => {
        const [r, n] = c.split("|");
        return columnLabel(r, Number(n), rows);
      });
      const nat = naturalSize.get(cols[0]) ?? fullColumn;
      const free = walk.length ? freeIn(cols[0]) : nat;
      const rowsUsed = new Set(cols.map((c) => c.split("|")[0]));
      const reason =
        ps.length > fullColumn
          ? `${ps.length} cartons, c'est plus qu'une colonne (${fullColumn} places)`
          : free < nat
            ? `la colonne ${labels[0]} est en partie occupée par un autre lot (${plural(free, "place libre", "places libres")} sur ${nat})`
            : nat < fullColumn
              ? `le départ ${input.start} tombe au milieu de la colonne ${labels[0]} (${plural(nat, "place")} seulement)`
              : rowsUsed.size > 1
                ? `la référence arrive en fin d'allée ${firstRow}, la suite est en ${labels[1]}`
                : `aucune autre combinaison de références ne remplissait la colonne ${labels[0]} sans laisser plus de ${plural(maxHoles, "place vide", "places vides")}`;
      warn(`sur ${cols.length} colonnes (${labels.join(" puis ")}), parce que ${reason}.`);
    }
    if (ok) groupsOk++;
  }

  const order = { error: 0, warning: 1 } as const;
  const topics = { colis: 0, pieces: 1, place: 2, groupe: 3 } as const;
  issues.sort((a, b) => order[a.level] - order[b.level] || topics[a.topic] - topics[b.topic]);
  return {
    issues,
    counts: {
      boxes: allBoxes.length,
      placed: placements.length,
      excluded: excluded.length,
      otherFormat: otherFormat.length,
      unplaced: unplaced.length,
      depot2: depot2.length,
      piecesRead,
      piecesPlaced,
      piecesAside,
      piecesDepot2,
    },
    otherFormat,
    unplaced,
    depot2,
    groupsOk,
    groups: groups.size,
  };
}

// ─── Occupation du dépôt ────────────────────────────────────────────────────

/**
 * Après une correction d'un lot déjà enregistré : les cartons qui ont changé de case
 * (ou qui sont nouveaux) reprennent leur place, même s'ils avaient été libérés.
 */
export function releasedAfterEdit(before: Placement[], after: Placement[], released: number[]): number[] {
  const prev = new Map(before.map((p) => [p.box, slotLabel(p.slot)]));
  const boxes = new Set(after.map((p) => p.box));
  return released.filter((b) => boxes.has(b) && prev.get(b) === slotLabel(after.find((p) => p.box === b)!.slot));
}

/** Étagères d'une plage saisie à l'écran : « H01-H20 », « H », « HH12 ». */
export function parseShelfRange(input: string, rows: WarehouseRow[]): { row: string; from: number; to: number } | null {
  const t = norm(input).replace(/\s+/g, "");
  const whole = t.match(/^([A-Z])(\1?)$/);
  if (whole) {
    const b = rows.find((r) => r.row === t);
    return b ? { row: b.row, from: b.start, to: b.end } : null;
  }
  const m = t.match(/^([A-Z])(\1?)(\d{1,3})(?:[-–A]+(?:\1\2)?(\d{1,3}))?$/);
  if (!m) return null;
  const row = m[1] + m[2];
  const b = rows.find((r) => r.row === row);
  const a = parseInt(m[3], 10);
  const z = m[4] ? parseInt(m[4], 10) : a;
  if (!b) return null;
  const from = Math.max(Math.min(a, z), b.start);
  const to = Math.min(Math.max(a, z), b.end);
  return from <= to ? { row, from, to } : null;
}

/** Première étagère entièrement libre, dans l'ordre du dépôt : départ conseillé. */
export function firstFreeShelf(rows: WarehouseRow[], occupied: ReadonlySet<string>, from?: string): string | null {
  const sorted = [...rows].sort((a, b) => rowOrder(a.row, b.row));
  const loc = from ? parseLocation(from) : null;
  for (const r of sorted) {
    if (loc && rowOrder(r.row, loc.row) < 0) continue;
    for (let n = r.start; n <= r.end; n++) {
      if (loc && r.row === loc.row && n < loc.shelf) continue;
      if (POSITIONS.every((position) => !occupied.has(positionKey({ row: r.row, shelf: n, position })))) return shelfLabel(r.row, n);
    }
  }
  return null;
}

// ─── Exports ────────────────────────────────────────────────────────────────

/** Feuille de manutention : n° de colis → casier (ou « DÉPÔT 2 »), triée par n° de colis. */
export function handlingSheet(placements: Placement[], depot2: { box: number }[] = []): { box: number; location: string }[] {
  return [
    ...placements.map((p) => ({ box: p.box, location: slotLabel(p.slot) })),
    ...depot2.map((c) => ({ box: c.box, location: DEPOT2_LABEL })),
  ]
    .filter((l) => l.box > 0)
    .sort((a, b) => a.box - b.box);
}

/**
 * Anciens cartons à aller chercher et à ranger avec l'arrivage : référence, couleur, taille
 * et casier (ou « DÉPÔT 2 »), dans l'ordre du dépôt.
 */
export function stockMoves(
  placements: Placement[],
  depot2: Carton[] = []
): { box: number; reference: string; colorCode: string; size: string; location: string }[] {
  const placed = placements
    .filter((p) => p.box < 0)
    .sort((a, b) => rowOrder(a.slot.row, b.slot.row) || a.slot.shelf - b.slot.shelf || POSITIONS.indexOf(a.slot.position) - POSITIONS.indexOf(b.slot.position))
    .map((p) => ({ box: p.box, reference: p.reference, colorCode: p.colorCode, size: p.sizes.join("/"), location: slotLabel(p.slot) }));
  const aside = depot2
    .filter((c) => c.box < 0)
    .map((c) => ({ box: c.box, reference: c.reference, colorCode: c.colorCode, size: c.sizes.join("/"), location: DEPOT2_LABEL }));
  return [...placed, ...aside];
}

export const DEPOT2_LABEL = "DÉPÔT 2";

/**
 * Emplacements pour Texas : une ligne par référence-couleur, étagères complètes séparées
 * par « / » (H01/H02/H03), sans G / M / D. Ordre : celui du dépôt.
 */
export function texasLocations(placements: Placement[]): { reference: string; colorCode: string; location: string }[] {
  const byKey = new Map<string, { reference: string; colorCode: string; shelves: Slot[] }>();
  for (const p of placements) {
    const k = `${p.reference}|${p.colorCode}`;
    const e = byKey.get(k) ?? { reference: p.reference, colorCode: p.colorCode, shelves: [] };
    if (!e.shelves.some((s) => s.row === p.slot.row && s.shelf === p.slot.shelf)) e.shelves.push(p.slot);
    byKey.set(k, e);
  }
  const first = (e: { shelves: Slot[] }) => e.shelves[0];
  return [...byKey.values()]
    .map((e) => ({ ...e, shelves: [...e.shelves].sort((a, b) => rowOrder(a.row, b.row) || a.shelf - b.shelf) }))
    .sort((a, b) => rowOrder(first(a).row, first(b).row) || first(a).shelf - first(b).shelf)
    .map((e) => ({ reference: e.reference, colorCode: e.colorCode, location: e.shelves.map((s) => shelfLabel(s.row, s.shelf)).join("/") }));
}

/** Saison écrite dans EmpStk.csv : toujours 000 pour les emplacements Texas (Quentin, 21/12/2026). */
export const EMPSTK_SEASON = "000";

/**
 * Lignes EmpStk.csv (format de l'écran Emplacement stock) pour Texas. `joined` : une ligne
 * par référence-couleur avec `H01/H02/H03` (décision de l'atelier) ; sinon une ligne par
 * étagère — à choisir selon ce que l'import Texas accepte (question 8 de la spec).
 */
export function placementEmpStkLines(
  placements: Placement[],
  opts: { depot: string; joined: boolean }
): EmpStkLine[] {
  const depot = cleanCode(opts.depot);
  const season = EMPSTK_SEASON;
  return texasLocations(placements).flatMap((t) =>
    (opts.joined ? [t.location] : t.location.split("/")).map((location) => ({
      depot,
      product: `${season}${t.reference}`,
      colorCode: t.colorCode,
      location,
    }))
  );
}

/**
 * Saison Texas devinée d'un texte : titre de la packing list, nom du fichier ou référence.
 * « MCS S27 LIZAY », « 27SS RASEN », « PE27 », « CCPE27_JE12 » → S27 ; « FW26 », « AH26 » → W26.
 */
function seasonIn(text: string): string | null {
  const code = (kind: string, year: string) => `${["SS", "S", "PE"].includes(kind) ? "S" : "W"}${year}`;
  const before = text.match(/\b(SS|FW|AW|AH|PE|S|W)(\d{2})\b/); // S27, FW26, PE27
  if (before) return code(before[1], before[2]);
  const after = text.match(/\b(\d{2})(SS|FW|AW|AH|PE)\b/); // 27SS
  if (after) return code(after[2], after[1]);
  const ref = text.match(/^[A-Z]{2}(PE|AH)(\d{2})_/); // référence du catalogue : CCPE27_JE12
  return ref ? code(ref[1], ref[2]) : null;
}

/** Saison Texas devinée d'après le haut de la packing list (titre, cellules). */
export function guessSeason(sheet: Cell[][]): string | null {
  for (const r of sheet.slice(0, 25)) for (const c of r ?? []) {
    const s = seasonIn(norm(c));
    if (s) return s;
  }
  return null;
}

// ─── Plan du dépôt ──────────────────────────────────────────────────────────

/**
 * Plan du dépôt de Sorbiers relevé à la main par l'équipe le 16/12/2026 : dernier numéro
 * d'étagère de chaque allée (35 = 7 colonnes de 5 étagères ; 30 = 6 colonnes, poteaux).
 * Utilisé tant qu'aucun plan n'est importé à l'écran (table WarehouseLocationRow).
 * ❓ K : « 35 » écrit par-dessus un autre chiffre sur la feuille.
 */
const SORBIERS_PLAN_ENDS: Record<string, number> = {
  A: 30, AA: 35, B: 35, BB: 35, C: 35, CC: 35, D: 35, DD: 35, E: 35, EE: 35,
  F: 30, FF: 30, G: 30, GG: 35, H: 35, HH: 35, I: 35, II: 35, J: 35, JJ: 35,
  K: 35, KK: 30, L: 35, LL: 35, M: 35, MM: 35, N: 35, NN: 35, O: 35, OO: 35,
  P: 35, PP: 35, Q: 35, QQ: 35,
};
export const DEFAULT_WAREHOUSE_PLAN: WarehouseRow[] = Object.entries(SORBIERS_PLAN_ENDS)
  .map(([row, end]) => ({ row, start: 1, end }))
  .sort((a, b) => rowOrder(a.row, b.row));

/**
 * Lit le plan du dépôt (modèle docs/modele-plan-depot-sorbiers.xlsx) : colonnes
 * Rangée | Début | Fin. Les lignes « EXEMPLE » sont ignorées.
 */
export function parseWarehousePlan(sheet: Cell[][]): { rows: WarehouseRow[]; errors: string[] } {
  const h = sheet.findIndex((r) => findCol(r ?? [], /^(RANGEE|ALLEE)/) >= 0);
  if (h < 0) return { rows: [], errors: ["Colonne « Rangée » introuvable."] };
  const head = sheet[h];
  const rc = findCol(head, /^(RANGEE|ALLEE)/);
  const sc = findCol(head, /^(DEBUT|DE)\b/);
  const ec = findCol(head, /^(FIN|A)\b/);
  if (sc < 0 || ec < 0) return { rows: [], errors: ["Colonnes « Début » et « Fin » introuvables."] };
  const rows: WarehouseRow[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  sheet.slice(h + 1).forEach((r, i) => {
    if (!r || r.every((c) => norm(c) === "")) return;
    if (r.some((c) => /EXEMPLE/.test(norm(c)))) return;
    const row = norm(r[rc]).replace(/\s/g, "");
    const start = Number(r[sc]);
    const end = Number(r[ec]);
    const line = h + i + 2;
    if (!/^([A-Z])\1?$/.test(row)) return void errors.push(`Ligne ${line} : rangée « ${r[rc] ?? ""} » illisible.`);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start)
      return void errors.push(`Ligne ${line} : bornes ${row} incorrectes.`);
    if (seen.has(row)) return void errors.push(`Ligne ${line} : rangée ${row} en double.`);
    seen.add(row);
    rows.push({ row, start, end });
  });
  return { rows: rows.sort((a, b) => rowOrder(a.row, b.row)), errors };
}
