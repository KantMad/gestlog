import { describe, expect, it } from "vitest";
import { buildPrRows, parseSizes, prTotals, restockPeriod, type PrItem, type PrOptions } from "./preorder-restock";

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
  ...o,
});
const items = [
  item({ pre: { homme: { M: 60, L: 20 }, tdh: { M: 20 } }, restock: { M: 10, XL: 10 }, otherStock: { L: 5 } }),
  item({ color: "999", pre: { tdh: { S: 50 } }, restock: { S: 25 } }),
  item({ reference: "VIEUX", category: "Denim", subCategory: "201", restock: { "32": 40 } }),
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
