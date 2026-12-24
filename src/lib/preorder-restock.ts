// Précommande / Réassort (commandes TIO) — logique PURE, testée (preorder-restock.test.ts).
//
// Précommande = commandes TIO d'une saison de collection, hors ventes sur stock (`IS-…`).
// Réassort    = commandes TIO `IS-…` passées PENDANT la période de réassort de la saison :
//   hiver (AH) : 1er août → 31 janvier ; été (PE) : 1er février → 31 juillet.
// Un réassort ne porte pas le catalogue d'origine du produit : filtrer sur un catalogue
// signifie « les produits précommandés dans ce catalogue », avec TOUT leur réassort.

import { canonSize, sizeRank } from "@/lib/size-order";

export type SizeQty = Record<string, number>;

/** Pièces d'un client sur un produit × coloris : [rang du client, provenance, pièces]. */
export type ClientQty = [client: number, from: string, qty: number];
/** Provenances autres qu'un catalogue de précommande (sinon : id du catalogue). */
export const FROM_RESTOCK = "R";
export const FROM_OTHER_STOCK = "S";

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
  clients: ClientQty[];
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
  clients: number; // clients différents, précommande et réassort confondus
  preClients: number;
  restockClients: number;
}

/** Ce qu'un client a commandé sur un ensemble de produits. */
export interface PrClientRow {
  client: number;
  preQty: number;
  restockQty: number;
  ratio: number | null;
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

/** Produits retenus par les réglages (par défaut : seulement les précommandés). */
function kept(items: PrItem[], o: PrOptions) {
  return items
    .map((item) => ({ item, ...selected(item, o) }))
    .filter((k) => o.includeNotPreordered || sum(k.pre) > 0);
}

/** Clients ayant commandé ces produits, les plus gros en précommande d'abord. */
export function prClients(items: PrItem[], o: PrOptions): PrClientRow[] {
  const rows = new Map<number, PrClientRow>();
  for (const { item } of kept(items, o)) {
    for (const [client, from, qty] of item.clients) {
      const isRestock = from === FROM_RESTOCK || (from === FROM_OTHER_STOCK && o.includeOtherStock);
      if (!isRestock && !o.catalogs.has(from)) continue;
      let row = rows.get(client);
      if (!row) rows.set(client, (row = { client, preQty: 0, restockQty: 0, ratio: null }));
      if (isRestock) row.restockQty += qty;
      else row.preQty += qty;
    }
  }
  const out = [...rows.values()].filter((r) => r.preQty || r.restockQty);
  for (const r of out) r.ratio = r.preQty > 0 ? pct(r.restockQty, r.preQty) : null;
  return out.sort((a, b) => b.preQty - a.preQty || b.restockQty - a.restockQty || a.client - b.client);
}

/** Niveau affiché quand on déplie une ligne (la couleur se déplie sur ses clients). */
export const PR_NEXT_LEVEL: Partial<Record<PrLevel, PrLevel>> = {
  category: "subCategory",
  subCategory: "product",
  product: "color",
};

/** Produits × coloris qui composent une ligne. */
export function itemsOfRow(items: PrItem[], level: PrLevel, row: PrRow): PrItem[] {
  return items.filter((i) => keyOf(i, level, row.size) === row.key);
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

/**
 * Lignes au niveau voulu, les plus précommandées d'abord (tailles dans l'ordre d'habillage).
 * `base` : totaux servant au calcul des parts (lignes dépliées : ceux de tout le tableau).
 */
export function buildPrRows(
  items: PrItem[],
  level: PrLevel,
  o: PrOptions,
  base?: Pick<PrTotals, "preQty" | "restockQty">
): PrRow[] {
  const rows = new Map<string, PrRow>();
  const colorTotal = new Map<string, number>();
  let preTotal = 0;
  let restockTotal = 0;
  const itemsByKey = new Map<string, PrItem[]>();
  for (const { item: i, pre, re } of kept(items, o)) {
    const preQty = sum(pre);
    if (level !== "size") {
      const k = keyOf(i, level, "");
      const group = itemsByKey.get(k);
      if (group) group.push(i);
      else itemsByKey.set(k, [i]);
    }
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
          clients: 0,
          preClients: 0,
          restockClients: 0,
        });
      }
    }
  }
  if (base) {
    preTotal = base.preQty;
    restockTotal = base.restockQty;
  }
  const out = [...rows.values()];
  for (const r of out) {
    const clients = prClients(itemsByKey.get(r.key) ?? [], o);
    r.clients = clients.length;
    r.preClients = clients.filter((c) => c.preQty > 0).length;
    r.restockClients = clients.filter((c) => c.restockQty > 0).length;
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

export type PrSortKey = "name" | "preQty" | "restockQty" | "ratio" | "gap" | "preShare" | "restockShare" | "clients";
export interface Sort<K extends string> {
  key: K;
  dir: "asc" | "desc";
}

export type PrSort = Sort<PrSortKey>;

/** Clic sur un titre de colonne : du plus grand au plus petit (noms : de A à Z), puis l'inverse. */
export function nextSort<K extends string>(current: Sort<K> | null, key: K): Sort<K> {
  if (current?.key === key) return { key, dir: current.dir === "desc" ? "asc" : "desc" };
  return { key, dir: key === "name" ? "asc" : "desc" };
}

/**
 * Trie sans modifier la liste reçue. Les valeurs absentes (« — ») restent en bas dans les deux
 * sens, et les ex æquo gardent leur ordre d'origine. `sort` null = ordre d'origine.
 */
export function sortPr<T, K extends string>(
  rows: T[],
  sort: Sort<K> | null,
  value: (row: T, key: K) => string | number | null
): T[] {
  if (!sort) return rows;
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = value(a, sort.key);
    const y = value(b, sort.key);
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    return sign * (typeof x === "string" || typeof y === "string" ? String(x).localeCompare(String(y), "fr") : x - y);
  });
}
