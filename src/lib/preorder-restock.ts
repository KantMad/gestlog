// Précommande / Réassort (commandes TIO) — logique PURE, testée (preorder-restock.test.ts).
//
// Précommande = commandes TIO d'une saison de collection, hors ventes sur stock (`IS-…`).
// Réassort    = commandes TIO `IS-…` passées PENDANT la période de réassort de la saison :
//   hiver (AH) : 1er août → 31 janvier ; été (PE) : 1er février → 31 juillet.
// Un réassort ne porte pas le catalogue d'origine du produit : filtrer sur un catalogue
// signifie « les produits précommandés dans ce catalogue », avec TOUT leur réassort.

import { canonSize, sizeRank } from "@/lib/size-order";

export type SizeQty = Record<string, number>;

/** Un produit × coloris, avec ses quantités par taille. */
export interface PrItem {
  reference: string;
  label: string;
  color: string; // code TIO
  colorLabel: string | null;
  category: string;
  subCategory: string;
  pre: Record<string, SizeQty>; // précommande, par catalogue
  restock: SizeQty; // catalogues « Réassort »
  otherStock: SizeQty; // autres ventes sur stock : offres, promotions, déstockage…
}

export type PrLevel = "category" | "subCategory" | "product" | "color" | "size";
export const PR_LEVEL_LABELS: Record<PrLevel, string> = {
  category: "Catégorie",
  subCategory: "Sous-catégorie",
  product: "Produit",
  color: "Produit × couleur",
  size: "Produit × couleur × taille",
};
export const PR_LEVELS = Object.keys(PR_LEVEL_LABELS) as PrLevel[];

export interface PrOptions {
  catalogs: Set<string>; // catalogues de précommande retenus
  includeOtherStock: boolean; // compter aussi les offres / promotions
  includeNotPreordered: boolean; // garder les produits réassortis mais non précommandés
}

export interface PrRow {
  key: string;
  category: string;
  subCategory: string;
  reference: string;
  label: string;
  color: string;
  colorLabel: string | null;
  size: string;
  preQty: number;
  restockQty: number;
  ratio: number | null; // réassort en % de la précommande (null si rien en précommande)
  gap: number | null; // écart en % : (réassort − précommande) ÷ précommande
  preShare: number; // part de la ligne dans toute la précommande affichée
  restockShare: number; // part de la ligne dans tout le réassort affiché
}

/** Période de réassort d'une saison : [from, to[ en AAAA-MM-JJ (borne de fin exclue). */
export function restockPeriod(type: string, year: number): { from: string; to: string } {
  return type === "AH"
    ? { from: `${year}-08-01`, to: `${year + 1}-02-01` }
    : { from: `${year}-02-01`, to: `${year}-08-01` };
}

/** Quantités par taille lues en base : tailles canoniques, zéros et valeurs illisibles retirés. */
export function parseSizes(json: string): SizeQty {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return {};
  }
  const out: SizeQty = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [size, v] of Object.entries(raw)) {
    const n = Number(v);
    if (n) addTo(out, canonSize(size), n);
  }
  return out;
}

export function addTo(target: SizeQty, size: string, qty: number): void {
  target[size] = (target[size] ?? 0) + qty;
}

const sum = (q: SizeQty) => Object.values(q).reduce((s, n) => s + n, 0);
const pct = (part: number, total: number) => Math.round((part / total) * 1000) / 10;

function selected(item: PrItem, o: PrOptions): { pre: SizeQty; re: SizeQty } {
  const pre: SizeQty = {};
  for (const [catalog, sizes] of Object.entries(item.pre)) {
    if (o.catalogs.has(catalog)) for (const [s, n] of Object.entries(sizes)) addTo(pre, s, n);
  }
  const re: SizeQty = { ...item.restock };
  if (o.includeOtherStock) for (const [s, n] of Object.entries(item.otherStock)) addTo(re, s, n);
  return { pre, re };
}

function keyOf(i: PrItem, level: PrLevel, size: string): string {
  switch (level) {
    case "category":
      return i.category;
    case "subCategory":
      return `${i.category}|${i.subCategory}`;
    case "product":
      return i.reference;
    case "color":
      return `${i.reference}|${i.color}`;
    default:
      return `${i.reference}|${i.color}|${size}`;
  }
}

/** Lignes au niveau voulu, les plus précommandées d'abord (tailles dans l'ordre d'habillage). */
export function buildPrRows(items: PrItem[], level: PrLevel, o: PrOptions): PrRow[] {
  const rows = new Map<string, PrRow>();
  const colorTotal = new Map<string, number>();
  let preTotal = 0;
  let restockTotal = 0;
  for (const i of items) {
    const { pre, re } = selected(i, o);
    const preQty = sum(pre);
    if (preQty <= 0 && !o.includeNotPreordered) continue;
    colorTotal.set(`${i.reference}|${i.color}`, preQty);
    const sizes = level === "size" ? [...new Set([...Object.keys(pre), ...Object.keys(re)])] : [""];
    for (const size of sizes) {
      const p = level === "size" ? (pre[size] ?? 0) : preQty;
      const r = level === "size" ? (re[size] ?? 0) : sum(re);
      if (!p && !r) continue;
      preTotal += p;
      restockTotal += r;
      const key = keyOf(i, level, size);
      const row = rows.get(key);
      if (row) {
        row.preQty += p;
        row.restockQty += r;
      } else {
        rows.set(key, {
          key,
          category: i.category,
          subCategory: i.subCategory,
          reference: i.reference,
          label: i.label,
          color: i.color,
          colorLabel: i.colorLabel,
          size,
          preQty: p,
          restockQty: r,
          ratio: null,
          gap: null,
          preShare: 0,
          restockShare: 0,
        });
      }
    }
  }
  const out = [...rows.values()];
  for (const r of out) {
    r.ratio = r.preQty > 0 ? pct(r.restockQty, r.preQty) : null;
    r.gap = r.preQty > 0 ? pct(r.restockQty - r.preQty, r.preQty) : null;
    r.preShare = preTotal > 0 ? pct(r.preQty, preTotal) : 0;
    r.restockShare = restockTotal > 0 ? pct(r.restockQty, restockTotal) : 0;
  }
  const colorKey = (r: PrRow) => `${r.reference}|${r.color}`;
  return out.sort((a, b) =>
    level === "size"
      ? (colorTotal.get(colorKey(b)) ?? 0) - (colorTotal.get(colorKey(a)) ?? 0) ||
        colorKey(a).localeCompare(colorKey(b)) ||
        sizeRank(a.size) - sizeRank(b.size)
      : b.preQty - a.preQty || b.restockQty - a.restockQty || a.key.localeCompare(b.key)
  );
}

export interface PrTotals {
  preQty: number;
  restockQty: number;
  ratio: number | null;
  gap: number | null;
}

export function prTotals(rows: Pick<PrRow, "preQty" | "restockQty">[]): PrTotals {
  const preQty = rows.reduce((s, r) => s + r.preQty, 0);
  const restockQty = rows.reduce((s, r) => s + r.restockQty, 0);
  return {
    preQty,
    restockQty,
    ratio: preQty > 0 ? pct(restockQty, preQty) : null,
    gap: preQty > 0 ? pct(restockQty - preQty, preQty) : null,
  };
}
