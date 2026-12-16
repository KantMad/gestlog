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
}

export interface ExcludedCarton {
  box: number;
  reason: string;
  lines: { reference: string; colorCode: string; pieces: number }[];
}

export interface PackingListCartons {
  cartons: Carton[];
  /** Cartons à placer à la main : préparés pour une boutique, mélangés, vides. */
  excluded: ExcludedCarton[];
  /** Tailles des colonnes, dans l'ordre de la feuille. */
  sizeColumns: string[];
}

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
 * Format reconnu (Lizay) : ligne de titres `Box number | Client | FULL MCS PRODUCT REF |
 * COLOR CODE | … | Qty | … | Dimensions`, tailles en colonnes. Quand la ligne du dessus
 * porte les tailles lettres (S, M, L…) au-dessus des tailles de col (29, 30…), ce sont
 * les lettres qui sont gardées. Les lignes de sous-total (sans n° de carton) sont ignorées.
 */
export function parsePackingListCartons(sheet: Cell[][]): PackingListCartons {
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

  // Colonnes de tailles : après la couleur, avant la quantité totale.
  const last = qtyCol > colorCol ? qtyCol : header.length;
  const sizeCols: { col: number; size: string }[] = [];
  for (let j = colorCol + 1; j < last; j++) {
    if (isLetterSize(above[j])) sizeCols.push({ col: j, size: canonSize(norm(above[j])) });
    else if (isSize(header[j])) sizeCols.push({ col: j, size: canonSize(norm(header[j])) });
  }
  if (!sizeCols.length) throw new Error("Packing list : aucune colonne de taille reconnue.");

  // Format par défaut : « Carton dimension | | 60*40*40 » au-dessus du tableau.
  let defaultHeight: number | null = null;
  for (const r of sheet.slice(0, h)) {
    const c = findCol(r ?? [], /^CARTON DIMENSION/);
    if (c >= 0) defaultHeight = cartonHeight((r ?? []).slice(c + 1).find((v) => norm(v) !== ""));
  }

  type Line = { client: string; reference: string; colorCode: string; quantities: Record<string, number>; pieces: number; heightCm: number | null };
  const byBox = new Map<number, Line[]>();
  for (const r of sheet.slice(h + 1)) {
    if (!r) continue;
    const box = Number(norm(r[boxCol]));
    if (!Number.isInteger(box) || box <= 0) continue; // sous-totaux, TOTAL, lignes vides
    const quantities: Record<string, number> = {};
    let pieces = 0;
    for (const { col, size } of sizeCols) {
      const q = Number(r[col]);
      if (q > 0) {
        quantities[size] = (quantities[size] ?? 0) + q;
        pieces += q;
      }
    }
    const line: Line = {
      client: clientCol >= 0 ? norm(r[clientCol]) : "",
      reference: cleanRef(r[refCol]),
      colorCode: cleanColor(String(r[colorCol] ?? "")),
      quantities,
      pieces,
      heightCm: (dimsCol >= 0 ? cartonHeight(r[dimsCol]) : null) ?? defaultHeight,
    };
    byBox.set(box, [...(byBox.get(box) ?? []), line]);
  }

  const cartons: Carton[] = [];
  const excluded: ExcludedCarton[] = [];
  for (const [box, lines] of [...byBox].sort((a, b) => a[0] - b[0])) {
    const summary = lines.map((l) => ({ reference: l.reference, colorCode: l.colorCode, pieces: l.pieces }));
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
  return { cartons, excluded, sizeColumns: sizeCols.map((s) => s.size) };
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

/**
 * Colonnes à remplir, à partir de l'emplacement de départ, en enchaînant les allées
 * dans l'ordre du dépôt. Chaque colonne = liste ordonnée de places : étagère par
 * étagère de bas en haut, puis G, M, D (et bas/haut pour les cartons de 20 cm).
 */
export function columnsFrom(rows: WarehouseRow[], start: string, stack: 1 | 2): Slot[][] {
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
      for (const position of POSITIONS)
        for (let l = 1; l <= stack; l++) current.push({ row: r.row.toUpperCase(), shelf: n, position, level: stack === 2 ? (l as 1 | 2) : null });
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
  /** Première place libre après le dernier carton : départ suggéré du prochain arrivage. */
  nextFree: Slot | null;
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
  const sorted = [...cartons].sort((a, b) => key(a) - key(b) || a.sizes.length - b.sizes.length || a.box - b.box);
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
export function computePlacement(cartons: Carton[], opts: PlacementOptions): PlacementResult {
  const maxHoles = opts.maxHolesPerColumn ?? 2;

  // Format : celui de la majorité des cartons ; les autres sont à placer à la main.
  const count = (h: number) => cartons.filter((c) => (c.heightCm ?? 40) === h).length;
  const heightCm: 40 | 20 = count(20) > count(40) ? 20 : 40;
  const placeable = cartons.filter((c) => (c.heightCm ?? 40) === heightCm);
  const otherFormat = cartons.filter((c) => (c.heightCm ?? 40) !== heightCm);

  // Groupes référence-couleur, dans l'ordre d'apparition sur la packing list.
  const byKey = new Map<string, Carton[]>();
  for (const c of placeable) {
    const k = `${c.reference}|${c.colorCode}`;
    byKey.set(k, [...(byKey.get(k) ?? []), c]);
  }
  let queue: Group[] = [...byKey].map(([key, cs]) => ({ key, cartons: orderGroupCartons(cs), continuation: false }));

  const columns = columnsFrom(opts.rows, opts.start, heightCm === 20 ? 2 : 1);
  const placements: Placement[] = [];
  const holes: Slot[] = [];
  let lastColumn = -1;
  let lastSlotIndex = -1;

  const put = (cs: Carton[], slots: Slot[]) =>
    cs.forEach((c, i) =>
      placements.push({ box: c.box, reference: c.reference, colorCode: c.colorCode, sizes: c.sizes, pieces: c.pieces, slot: slots[i] })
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

// ─── Exports ────────────────────────────────────────────────────────────────

/** Feuille de manutention : n° de colis → casier, triée par n° de colis. */
export function handlingSheet(placements: Placement[]): { box: number; location: string }[] {
  return [...placements].sort((a, b) => a.box - b.box).map((p) => ({ box: p.box, location: slotLabel(p.slot) }));
}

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

/**
 * Lignes EmpStk.csv (format de l'écran Emplacement stock) pour Texas. `joined` : une ligne
 * par référence-couleur avec `H01/H02/H03` (décision de l'atelier) ; sinon une ligne par
 * étagère — à choisir selon ce que l'import Texas accepte (question 8 de la spec).
 */
export function placementEmpStkLines(
  placements: Placement[],
  opts: { depot: string; season: string; joined: boolean }
): EmpStkLine[] {
  const depot = cleanCode(opts.depot);
  const season = cleanCode(opts.season);
  return texasLocations(placements).flatMap((t) =>
    (opts.joined ? [t.location] : t.location.split("/")).map((location) => ({
      depot,
      product: `${season}${t.reference}`,
      colorCode: t.colorCode,
      location,
    }))
  );
}

/** Saison Texas devinée d'après le titre de la packing list : « MCS S27 LIZAY » → S27. */
export function guessSeason(sheet: Cell[][]): string | null {
  for (const r of sheet.slice(0, 25)) for (const c of r ?? []) {
    const m = norm(c).match(/\b(SS|FW|AW|S|W)(\d{2})\b/);
    if (m) return `${m[1] === "SS" || m[1] === "S" ? "S" : "W"}${m[2]}`;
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
