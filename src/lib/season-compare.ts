// Comparaison entre saisons (onglet de l'écran Précommande / Réassort) — logique PURE, testée
// (season-compare.test.ts). Mêmes définitions que lib/preorder-restock.ts, avec les montants.
//
// « À date égale » : quand une saison comparée est en cours, le réassort des autres est arrêté
// au même jour de la période. Sans cela, la saison en cours semblerait toujours en baisse.

import { sizeRank } from "@/lib/size-order";

export const LINE_RESTOCK = -1;
export const LINE_OTHER_STOCK = -2;

/** Ligne de commande : saison, produit, client et catalogue sont des rangs dans leurs listes. */
export type ScLine = [
  season: number,
  product: number,
  client: number,
  origin: number, // rang du catalogue de précommande, ou LINE_RESTOCK / LINE_OTHER_STOCK
  day: number, // jour dans la période de réassort (periodDay) ; 0 pour une précommande
  amount: number, // € net
  sizes: [size: string, qty: number][],
];

export interface ScProduct {
  reference: string;
  label: string;
  color: string;
  colorLabel: string | null;
  category: string;
  subCategory: string;
}
export interface ScCatalog {
  season: number;
  name: string;
  family: string;
}

export type ScLevel = "category" | "subCategory" | "product" | "color" | "size" | "client";
export const SC_LEVEL_LABELS: Record<ScLevel, string> = {
  category: "Catégorie",
  subCategory: "Sous-catégorie",
  product: "Produit",
  color: "Produit × couleur",
  size: "Produit × couleur × taille",
  client: "Client",
};
export const SC_LEVELS = Object.keys(SC_LEVEL_LABELS) as ScLevel[];
export const SC_NEXT_LEVEL: Partial<Record<ScLevel, ScLevel>> = {
  category: "subCategory",
  subCategory: "product",
  product: "color",
  color: "client",
  client: "category",
};

export type ScSumUnit = "amount" | "qty";
export type ScUnit = ScSumUnit | "price"; // price : prix moyen net d'une pièce
export type ScMeasure = "total" | "pre" | "restock" | "ratio";
export const SC_MEASURE_LABELS: Record<ScMeasure, string> = {
  total: "Total (préco + réassort)",
  pre: "Précommande",
  restock: "Réassort",
  ratio: "Réassort en % de la précommande",
};

export interface ScCell {
  preQty: number;
  restockQty: number;
  preAmount: number;
  restockAmount: number;
  clients: number;
}
export interface ScRow {
  key: string;
  product: number; // premier produit rencontré : porte les libellés de la ligne
  client: number;
  size: string;
  cells: ScCell[]; // une par saison comparée, dans l'ordre demandé
}

/** Position d'un jour dans la période : rang du mois × 100 + jour (1er août → 1, 23 déc. → 423). */
export function periodDay(type: string, iso: string): number {
  const start = type === "AH" ? 8 : 2;
  return ((Number(iso.slice(5, 7)) - start + 12) % 12) * 100 + Number(iso.slice(8, 10));
}

/**
 * Famille d'un catalogue, sans la saison ni les mots qui changent d'une année à l'autre :
 * « Archive homme W24 », « MCS Homme W25 » et « Homme W24 » → « Homme ».
 */
export function catalogFamily(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/(^|\s)(w|s|ah|pe)\d{2,4}(?=\s|$)/g, " ")
    .replace(/(^|\s)(mcs|archive)(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return s ? s[0].toUpperCase() + s.slice(1) : name;
}

export interface ScOptions {
  seasons: number[];
  families: Set<string>; // vide = tous les catalogues
  includeOtherStock: boolean;
  includeNotPreordered: boolean; // sans effet si des familles sont choisies
  untilDay: number | null; // dernier jour de période compté pour le réassort
  keepProduct: (p: ScProduct) => boolean;
}

/** Filtre produit de l'écran : catégorie, sous-catégorie et texte cherché (vides = tout garder). */
export function productFilter({ category, subCategory, search }: { category: string; subCategory: string; search: string }) {
  const q = search.trim().toLowerCase();
  return (p: ScProduct) =>
    (!category || p.category === category) &&
    (!subCategory || p.subCategory === subCategory) &&
    (!q || `${p.label} ${p.reference} ${p.color} ${p.colorLabel ?? ""} ${p.category} ${p.subCategory}`.toLowerCase().includes(q));
}

/** Lignes retenues par les réglages. */
export function selectLines(lines: ScLine[], products: ScProduct[], catalogs: ScCatalog[], o: ScOptions): ScLine[] {
  const seasons = new Set(o.seasons);
  const okProduct = products.map(o.keepProduct);
  const okCatalog = catalogs.map((c) => !o.families.size || o.families.has(c.family));
  const mine = lines.filter((l) => seasons.has(l[0]) && okProduct[l[1]] && (l[3] < 0 || okCatalog[l[3]]));
  // Un réassort ne dit pas son catalogue : avec un filtre, on garde celui des produits qui y
  // sont précommandés, dans la MÊME saison.
  const onlyPreordered = o.families.size > 0 || !o.includeNotPreordered;
  const preordered = new Set(mine.filter((l) => l[3] >= 0).map((l) => `${l[0]}|${l[1]}`));
  return mine.filter((l) => {
    if (l[3] >= 0) return true;
    if (l[3] === LINE_OTHER_STOCK && !o.includeOtherStock) return false;
    if (o.untilDay != null && l[4] > o.untilDay) return false;
    return !onlyPreordered || preordered.has(`${l[0]}|${l[1]}`);
  });
}

const emptyCell = (): ScCell => ({ preQty: 0, restockQty: 0, preAmount: 0, restockAmount: 0, clients: 0 });

function rowKey(p: ScProduct, client: number, level: ScLevel, size: string): string {
  switch (level) {
    case "category":
      return p.category;
    case "subCategory":
      return `${p.category}|${p.subCategory}`;
    case "product":
      return p.reference;
    case "color":
      return `${p.reference}|${p.color}`;
    case "size":
      return `${p.reference}|${p.color}|${size}`;
    default:
      return String(client);
  }
}

/** Lignes de commande qui composent une ligne du tableau (niveaux dépliables : pas la taille). */
export function linesOfRow(lines: ScLine[], products: ScProduct[], level: ScLevel, key: string): ScLine[] {
  return lines.filter((l) => rowKey(products[l[1]], l[2], level, "") === key);
}

/** Regroupe au niveau voulu, une colonne par saison ; les plus gros montants d'abord. */
export function buildScRows(lines: ScLine[], products: ScProduct[], seasons: number[], level: ScLevel): ScRow[] {
  const column = new Map(seasons.map((s, i) => [s, i]));
  const rows = new Map<string, ScRow>();
  const clients = new Map<string, Set<number>>();
  for (const [season, product, client, origin, , amount, sizes] of lines) {
    const col = column.get(season);
    if (col == null) continue;
    const qty = sizes.reduce((s, x) => s + x[1], 0);
    // Au niveau taille, le montant de la ligne est réparti selon les pièces.
    const parts: [string, number][] = level === "size" ? sizes : [["", qty]];
    for (const [size, n] of parts) {
      const key = rowKey(products[product], client, level, size);
      let row = rows.get(key);
      if (!row) rows.set(key, (row = { key, product, client, size, cells: seasons.map(emptyCell) }));
      const cell = row.cells[col];
      const euros = level === "size" ? (qty ? (amount * n) / qty : 0) : amount;
      if (origin >= 0) {
        cell.preQty += n;
        cell.preAmount += euros;
      } else {
        cell.restockQty += n;
        cell.restockAmount += euros;
      }
      const ck = `${col}|${key}`;
      const set = clients.get(ck);
      if (set) set.add(client);
      else clients.set(ck, new Set([client]));
    }
  }
  const out = [...rows.values()];
  for (const r of out) r.cells.forEach((c, i) => (c.clients = clients.get(`${i}|${r.key}`)?.size ?? 0));
  const weight = (r: ScRow) => r.cells.reduce((s, c) => s + c.preAmount + c.restockAmount, 0);
  return out.sort((a, b) => weight(b) - weight(a) || sizeRank(a.size) - sizeRank(b.size) || a.key.localeCompare(b.key));
}

/** Total par saison (clients comptés une seule fois). */
export function scTotals(lines: ScLine[], seasons: number[]): ScCell[] {
  const everything: ScProduct = { reference: "", label: "", color: "", colorLabel: null, category: "", subCategory: "" };
  const products = new Proxy([] as ScProduct[], { get: () => everything });
  return buildScRows(lines, products, seasons, "category")[0]?.cells ?? seasons.map(emptyCell);
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Valeur affichée ; null quand le pourcentage n'a pas de sens (rien en précommande). */
export function scValue(c: ScCell, measure: ScMeasure, unit: ScUnit): number | null {
  if (unit === "price" && measure !== "ratio") {
    const qty = scValue(c, measure, "qty")!;
    return qty > 0 ? scValue(c, measure, "amount")! / qty : null;
  }
  const pre = unit === "qty" ? c.preQty : c.preAmount;
  const restock = unit === "qty" ? c.restockQty : c.restockAmount;
  if (measure === "pre") return pre;
  if (measure === "restock") return restock;
  if (measure === "total") return pre + restock;
  return pre > 0 ? round1((restock / pre) * 100) : null;
}

export interface ScChange {
  diff: number | null; // même unité que la mesure (points pour un pourcentage)
  pct: number | null; // évolution en % ; null sans base, ou pour un pourcentage
}

/** Évolution de `from` vers `to`. */
export function scChange(from: ScCell, to: ScCell, measure: ScMeasure, unit: ScUnit): ScChange {
  const a = scValue(from, measure, unit);
  const b = scValue(to, measure, unit);
  if (a == null || b == null) return { diff: null, pct: null };
  if (measure === "ratio") return { diff: round1(b - a), pct: null };
  return { diff: b - a, pct: a > 0 ? round1(((b - a) / a) * 100) : null };
}

const MONTH_DAYS: Record<string, number[]> = { AH: [31, 30, 31, 30, 31, 31], PE: [29, 31, 30, 31, 30, 31] };
export const PERIOD_MONTHS: Record<string, string[]> = {
  AH: ["août", "sept.", "oct.", "nov.", "déc.", "janv."],
  PE: ["févr.", "mars", "avr.", "mai", "juin", "juil."],
};

export interface CumulPoint {
  x: number; // position en mois depuis le début de la période (0 → 6)
  day: number; // periodDay
  values: (number | null)[]; // cumul par saison ; null après le dernier jour connu
}

/** Réassort cumulé jour après jour. `stops` : dernier jour connu par saison (null = finie). */
export function cumulativeRestock(
  lines: ScLine[],
  seasons: number[],
  type: string,
  unit: ScSumUnit,
  stops: (number | null)[]
): CumulPoint[] {
  const perDay = seasons.map(() => new Map<number, number>());
  for (const l of lines) {
    const col = seasons.indexOf(l[0]);
    if (col < 0 || l[3] >= 0) continue;
    const v = unit === "amount" ? l[5] : l[6].reduce((s, x) => s + x[1], 0);
    perDay[col].set(l[4], (perDay[col].get(l[4]) ?? 0) + v);
  }
  const sums = seasons.map(() => 0);
  const out: CumulPoint[] = [];
  MONTH_DAYS[type].forEach((days, m) => {
    for (let d = 1; d <= days; d++) {
      const day = m * 100 + d;
      const values = seasons.map((_, i) => {
        sums[i] += perDay[i].get(day) ?? 0;
        const stop = stops[i];
        return stop != null && day > stop ? null : sums[i];
      });
      out.push({ x: m + d / days, day, values });
    }
  });
  return out;
}
