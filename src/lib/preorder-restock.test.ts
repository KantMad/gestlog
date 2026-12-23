import { describe, expect, it } from "vitest";
import { buildPrRows, itemsOfRow, nextSort, parseSizes, prClients, prTotals, restockPeriod, sortPr, type PrItem, type PrOptions } from "./preorder-restock";

const item = (o: Partial<PrItem>): PrItem => ({
  reference: "PULL",
  label: "Pull",
  color: "752",
  colorLabel: "Marine",
  category: "Maille",
  subCategory: "Pulls",
  pre: {},
  restock: {},
  otherStock: {},
  clients: [],
  ...o,
});
const items = [
  item({ pre: { homme: { M: 60, L: 20 }, tdh: { M: 20 } }, restock: { M: 10, XL: 10 }, otherStock: { L: 5 }, clients: [[0, "homme", 80], [1, "tdh", 20], [1, "R", 15], [2, "R", 5], [3, "S", 5]] }),
  item({ color: "999", pre: { tdh: { S: 50 } }, restock: { S: 25 }, clients: [[1, "tdh", 50], [0, "R", 25]] }),
  item({ reference: "VIEUX", category: "Denim", subCategory: "201", restock: { "32": 40 }, clients: [[4, "R", 40]] }),
];
const opts = (o: Partial<PrOptions> = {}): PrOptions => ({
  catalogs: new Set(["homme", "tdh"]),
  includeOtherStock: false,
  includeNotPreordered: false,
  ...o,
});

describe("restockPeriod", () => {
  it("hiver = août → fin janvier, été = février → fin juillet (fin exclue)", () => {
    expect(restockPeriod("AH", 2025)).toEqual({ from: "2025-08-01", to: "2026-02-01" });
    expect(restockPeriod("PE", 2026)).toEqual({ from: "2026-02-01", to: "2026-08-01" });
  });
});

describe("parseSizes", () => {
  it("fusionne XXL et 2XL, ignore les zéros et le JSON illisible", () => {
    expect(parseSizes('{"XXL":2,"2XL":1,"S":0}')).toEqual({ "2XL": 3 });
    expect(parseSizes("oups")).toEqual({});
  });
});

describe("clients", () => {
  it("compte les clients différents, en précommande et en réassort", () => {
    expect(buildPrRows(items, "category", opts())[0]).toMatchObject({ clients: 3, preClients: 2, restockClients: 3 });
  });
  it("détaille les pièces par client, au total de la ligne", () => {
    const rows = prClients(items, opts());
    expect(rows).toEqual([
      { client: 0, preQty: 80, restockQty: 25, ratio: 31.3 },
      { client: 1, preQty: 70, restockQty: 15, ratio: 21.4 },
      { client: 2, preQty: 0, restockQty: 5, ratio: null },
    ]);
    expect(prTotals(rows)).toEqual(prTotals(buildPrRows(items, "category", opts())));
  });
  it("suit le filtre catalogue et les offres", () => {
    expect(prClients(items, opts({ catalogs: new Set(["homme"]) })).map((c) => c.client)).toEqual([0, 1, 2]);
    expect(prClients(items, opts({ includeOtherStock: true })).map((c) => c.client)).toContain(3);
  });
});

describe("dépliage", () => {
  it("les lignes dépliées redonnent la ligne parente, avec des parts sur tout le tableau", () => {
    const all = opts({ includeNotPreordered: true });
    const parents = buildPrRows(items, "category", all);
    const maille = parents.find((r) => r.category === "Maille")!;
    const children = buildPrRows(itemsOfRow(items, "category", maille), "color", all, prTotals(parents));
    expect(prTotals(children)).toEqual(prTotals([maille]));
    expect(children.reduce((s, r) => s + r.restockShare, 0)).toBeCloseTo(maille.restockShare, 0);
    expect(maille.restockShare).toBeLessThan(100);
  });
});

describe("buildPrRows", () => {
  it("catégorie : pourcentages sur les seuls produits précommandés", () => {
    const rows = buildPrRows(items, "category", opts());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ preQty: 150, restockQty: 45, ratio: 30, gap: -70, preShare: 100 });
  });
  it("filtre catalogue : précommande du catalogue, réassort complet du produit", () => {
    const rows = buildPrRows(items, "color", opts({ catalogs: new Set(["homme"]) }));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ color: "752", preQty: 80, restockQty: 20, ratio: 25 });
  });
  it("taille : ordre d'habillage, taille jamais précommandée sans pourcentage", () => {
    const rows = buildPrRows(items, "size", opts()).filter((r) => r.color === "752");
    expect(rows.map((r) => r.size)).toEqual(["M", "L", "XL"]);
    expect(rows[2]).toMatchObject({ preQty: 0, restockQty: 10, ratio: null, gap: null });
  });
  it("options : offres et produits non précommandés", () => {
    const rows = buildPrRows(items, "category", opts({ includeOtherStock: true, includeNotPreordered: true }));
    expect(rows.map((r) => [r.category, r.preQty, r.restockQty, r.ratio])).toEqual([
      ["Maille", 150, 50, 33.3],
      ["Denim", 0, 40, null],
    ]);
  });
  it("le total est le même à tous les niveaux", () => {
    for (const level of ["category", "subCategory", "product", "color", "size"] as const) {
      expect(prTotals(buildPrRows(items, level, opts()))).toEqual({ preQty: 150, restockQty: 45, ratio: 30, gap: -70 });
    }
  });
});

describe("tri", () => {
  const rows = [{ n: "b", v: 1 }, { n: "a", v: null }, { n: "c", v: 5 }, { n: "d", v: 1 }];
  const value = (r: (typeof rows)[number], k: string) => (k === "name" ? r.n : r.v);
  const names = (sort: Parameters<typeof sortPr>[1]) => sortPr(rows, sort, value).map((r) => r.n).join("");
  it("premier clic : du plus grand au plus petit, second clic : l'inverse", () => {
    const first = nextSort(null, "restockQty");
    expect(first).toEqual({ key: "restockQty", dir: "desc" });
    expect(nextSort(first, "restockQty").dir).toBe("asc");
    expect(nextSort(first, "name")).toEqual({ key: "name", dir: "asc" });
  });
  it("valeurs absentes toujours en bas, ex æquo dans l'ordre d'origine", () => {
    expect(names({ key: "ratio", dir: "desc" })).toBe("cbda");
    expect(names({ key: "ratio", dir: "asc" })).toBe("bdca");
    expect(names({ key: "name", dir: "asc" })).toBe("abcd");
    expect(names(null)).toBe("bacd");
  });
});
