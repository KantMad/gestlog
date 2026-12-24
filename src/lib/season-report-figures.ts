// Chiffres du document pour la direction (season-report.ts les met en page) — PUR, testé.
// Mêmes règles que lib/season-compare.ts, plus trois lectures propres au document :
//  - les marques à part, qu'on ne mélange pas à MCS ;
//  - les enseignes qui arrivent d'un coup et cachent l'évolution des autres boutiques ;
//  - les commandes groupées d'une enseigne, dont l'absence se verrait trop tard.

import { buildScRows, productFilter, scTotals, selectLines, type ScCell, type ScLine, type ScOptions } from "@/lib/season-compare";
import type { ScData } from "@/lib/season-compare-db";

/** Marques présentées à part de MCS (début du nom de famille de catalogue). */
export const SEPARATE_BRAND = "Territoire d'homme";
/** Enseignes à plusieurs magasins, reconnues au nom du client. */
export const CHAINS = [
  { label: "BHV", match: /\bBHV\b/i },
  { label: "Galeries Lafayette", match: /galeries lafayette/i },
];
/** Une enseigne est isolée si elle a au moins doublé et pèse plus de 5 % de la précommande précédente. */
const CHAIN_MIN_SHARE = 0.05;
/** Commande groupée : au moins 10 magasins d'une enseigne en réassort le même jour. */
const GROUP_ORDER_MIN = 10;
const MAX_SEASONS = 3;

export const pct = (a: number, b: number): number | null => (a > 0 ? ((b - a) / a) * 100 : null);
const add = (list: number[]) => list.reduce((s, n) => s + n, 0);
export const isSeparate = (family: string) => family.startsWith(SEPARATE_BRAND);

/** Filtres de l'écran repris par le document (vides = toute l'activité). */
export interface ReportScope {
  category: string;
  subCategory: string;
  search: string;
  families: string[]; // familles de catalogues
}
export const FULL_SCOPE: ReportScope = { category: "", subCategory: "", search: "", families: [] };
export const scopeParts = (s: ReportScope): string[] =>
  [[s.category, s.subCategory].filter(Boolean).join(" › "), s.search.trim() && `contient « ${s.search.trim()} »`, s.families.join(", ")].filter(
    (x): x is string => !!x
  );
/** Territoire d'homme n'est mis à part que si autre chose est affiché à côté. */
export const splitsBrand = (s: ReportScope) => !s.families.length || s.families.some((f) => !isSeparate(f));

/** Niveau du détail : un cran sous le filtre. */
export type BreakdownLevel = "category" | "subCategory" | "product";
export interface NamedCells {
  name: string;
  cells: ScCell[];
}

export interface GroupOrder {
  chain: string;
  previous: { day: number; shops: number; amount: number };
  missing: boolean; // rien de comparable cette saison, alors que la date est passée
  restockChangeWithout: number | null; // évolution du réassort sans cette commande
}

export interface Bridge {
  loyal: { shops: number; down: number; diff: number; pct: number | null; pctWithBrand: number | null; brandAmount: number };
  lost: { shops: number; amount: number };
  fresh: { shops: number; amount: number };
  chains: { label: string; diff: number }[];
  brand: number;
}

export interface ReportFigures {
  type: string;
  names: string[]; // codes des saisons, de la plus ancienne à la plus récente
  inProgress: boolean;
  untilDay: number | null;
  fullLines: ScLine[]; // mêmes filtres, période entière : pour la courbe
  indexes: number[];
  total: ScCell[];
  brand: ScCell[];
  chains: { label: string; cells: ScCell[] }[]; // enseignes isolées seulement
  core: ScCell[]; // ni marque à part, ni enseigne isolée
  preShops: number[];
  restockShops: number[];
  families: { name: string; amounts: number[] }[];
  level: BreakdownLevel;
  breakdown: NamedCells[]; // hors marque à part
  categories: NamedCells[]; // idem
  subCategories: (NamedCells & { category: string })[]; // idem
  bridge: Bridge;
  groupOrder: GroupOrder | null;
  falling: { name: string; prev: ScCell; last: ScCell; diff: number }[];
}

export function reportFigures(d: ScData, scope: ReportScope = FULL_SCOPE): ReportFigures | null {
  const kept = d.seasons.map((s, i) => ({ ...s, i })).filter((s) => !s.partialHistory).slice(-MAX_SEASONS);
  if (kept.length < 2) return null;
  const indexes = kept.map((s) => s.i);
  const last = indexes.length - 1;
  const [ip, il] = [indexes[last - 1], indexes[last]];
  const options: ScOptions = {
    seasons: indexes,
    families: new Set(scope.families),
    includeOtherStock: false,
    includeNotPreordered: true,
    untilDay: d.untilDay,
    keepProduct: productFilter(scope),
  };
  const lines = selectLines(d.lines, d.products, d.catalogs, options);
  const cells = (f: (l: ScLine) => boolean) => scTotals(lines.filter(f), indexes);
  const family = (l: ScLine) => (l[3] >= 0 ? d.catalogs[l[3]].family : "");
  const split = splitsBrand(scope);
  const brandRefs = new Set(lines.filter((l) => split && isSeparate(family(l))).map((l) => d.products[l[1]].reference));
  const isBrand = (l: ScLine) => brandRefs.has(d.products[l[1]].reference);
  const total = cells(() => true);
  // Rien de précommandé dans ce filtre : pas de document pour ces saisons (ex. bermudas en hiver).
  if (!total[last].preAmount && !total[last - 1].preAmount) return null;

  const chainOf = d.clients.map((c) => CHAINS.find((g) => g.match.test(c.name))?.label ?? null);
  const chains = CHAINS.map((g) => ({ label: g.label, cells: cells((l) => chainOf[l[2]] === g.label && !isBrand(l)) })).filter(
    ({ cells: c }) =>
      c[last].preAmount >= 2 * c[last - 1].preAmount &&
      c[last].preAmount - c[last - 1].preAmount > CHAIN_MIN_SHARE * total[last - 1].preAmount
  );
  const isolated = new Set(chains.map((c) => c.label));
  const isCore = (l: ScLine) => !isBrand(l) && !isolated.has(chainOf[l[2]] ?? "");
  const coreLines = lines.filter(isCore);
  const shops = (restock: boolean) =>
    indexes.map((i) => new Set(lines.filter((l) => l[0] === i && l[3] < 0 === restock).map((l) => l[2])).size);

  // D'où vient l'écart de précommande entre les deux dernières saisons.
  const perClient = buildScRows(coreLines, d.products, [ip, il], "client");
  const both = perClient.filter((r) => r.cells[0].preAmount > 0 && r.cells[1].preAmount > 0);
  const lost = perClient.filter((r) => r.cells[0].preAmount > 0 && !(r.cells[1].preAmount > 0));
  const fresh = perClient.filter((r) => !(r.cells[0].preAmount > 0) && r.cells[1].preAmount > 0);
  const base = add(both.map((r) => r.cells[0].preAmount));
  const now = add(both.map((r) => r.cells[1].preAmount));
  const loyalIds = new Set(both.map((r) => r.client));
  const loyalBrand = [ip, il].map((i) =>
    add(lines.filter((l) => l[0] === i && l[3] >= 0 && loyalIds.has(l[2]) && isBrand(l)).map((l) => l[5]))
  );
  const brand = cells(isBrand);

  const mcs = lines.filter((l) => !isBrand(l));
  const named = (by: BreakdownLevel) =>
    buildScRows(mcs, d.products, indexes, by).map((r) => {
      const p = d.products[r.product];
      return { category: p.category, name: by === "product" ? p.label : p[by], cells: r.cells };
    });
  const level: BreakdownLevel = scope.subCategory ? "product" : scope.category ? "subCategory" : "category";
  const categories = named("category");
  const subCategories = named("subCategory");
  const names = [...new Set(d.catalogs.map((c) => (split && isSeparate(c.family) ? SEPARATE_BRAND : c.family)))];
  const families = names
    .map((name) => ({
      name,
      amounts: cells((l) => l[3] >= 0 && (split && name === SEPARATE_BRAND ? isSeparate(family(l)) : family(l) === name)).map((c) => c.preAmount),
    }))
    .filter((f) => f.amounts.some((a) => a > 0))
    .sort((a, b) => Math.max(...b.amounts) - Math.max(...a.amounts));

  const falling = perClient
    .map((r) => ({
      name: d.clients[r.client].name,
      prev: r.cells[0],
      last: r.cells[1],
      diff: r.cells[1].preAmount + r.cells[1].restockAmount - r.cells[0].preAmount - r.cells[0].restockAmount,
    }))
    .filter((r) => r.diff < 0)
    .sort((a, b) => a.diff - b.diff)
    .slice(0, 10);

  return {
    type: d.type,
    names: kept.map((s) => s.name),
    inProgress: kept[last].inProgress,
    untilDay: d.untilDay,
    fullLines: selectLines(d.lines, d.products, d.catalogs, { ...options, untilDay: null }),
    indexes,
    total,
    brand,
    chains,
    core: scTotals(coreLines, indexes),
    preShops: shops(false),
    restockShops: shops(true),
    families,
    level,
    breakdown: level === "category" ? categories : level === "subCategory" ? subCategories : named("product"),
    categories,
    subCategories,
    bridge: {
      loyal: {
        shops: both.length,
        down: both.filter((r) => r.cells[1].preAmount < r.cells[0].preAmount).length,
        diff: now - base,
        pct: pct(base, now),
        pctWithBrand: pct(base + loyalBrand[0], now + loyalBrand[1]),
        brandAmount: loyalBrand[1],
      },
      lost: { shops: lost.length, amount: add(lost.map((r) => r.cells[0].preAmount)) },
      fresh: { shops: fresh.length, amount: add(fresh.map((r) => r.cells[1].preAmount)) },
      chains: chains.map((c) => ({ label: c.label, diff: c.cells[last].preAmount - c.cells[last - 1].preAmount })),
      brand: brand[last].preAmount - brand[last - 1].preAmount,
    },
    groupOrder: groupOrder(lines, chainOf, [ip, il], total[last - 1].restockAmount, total[last].restockAmount),
    falling,
  };
}

/** Plus grosse commande groupée d'une enseigne la saison précédente, et son équivalent cette saison. */
function groupOrder(
  lines: ScLine[],
  chainOf: (string | null)[],
  [prev, last]: number[],
  prevRestock: number,
  lastRestock: number
): GroupOrder | null {
  const days = new Map<string, { season: number; chain: string; day: number; shops: Set<number>; amount: number }>();
  for (const l of lines) {
    const chain = chainOf[l[2]];
    if (l[3] >= 0 || !chain || (l[0] !== prev && l[0] !== last)) continue;
    const key = `${l[0]}|${chain}|${l[4]}`;
    let g = days.get(key);
    if (!g) days.set(key, (g = { season: l[0], chain, day: l[4], shops: new Set(), amount: 0 }));
    g.shops.add(l[2]);
    g.amount += l[5];
  }
  const groups = [...days.values()].filter((g) => g.shops.size >= GROUP_ORDER_MIN).sort((a, b) => b.amount - a.amount);
  const before = groups.find((g) => g.season === prev);
  if (!before) return null;
  return {
    chain: before.chain,
    previous: { day: before.day, shops: before.shops.size, amount: before.amount },
    missing: !groups.some((g) => g.season === last && g.chain === before.chain),
    restockChangeWithout: pct(prevRestock - before.amount, lastRestock),
  };
}
