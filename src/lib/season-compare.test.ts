import { describe, expect, it } from "vitest";
import {
  buildScRows,
  catalogFamily,
  cumulativeRestock,
  LINE_OTHER_STOCK,
  LINE_RESTOCK,
  linesOfRow,
  periodDay,
  scChange,
  scTotals,
  scValue,
  selectLines,
  type ScLine,
  type ScOptions,
  type ScProduct,
} from "@/lib/season-compare";

const product = (reference: string, color: string, category: string): ScProduct => ({
  reference, label: reference, color, colorLabel: null, category, subCategory: `${category} 1`,
});
const products = [product("P1", "001", "Maille"), product("P1", "002", "Maille"), product("C1", "001", "Chemise")];
const catalogs = [
  { season: 0, name: "MCS Homme W25", family: "Homme" },
  { season: 1, name: "MCS Homme W26", family: "Homme" },
  { season: 1, name: "Territoire d'homme W26", family: "Territoire d'homme" },
];
const lines: ScLine[] = [
  [0, 0, 0, 0, 0, 1000, [["S", 10], ["M", 30]]],
  [0, 0, 0, LINE_RESTOCK, 110, 100, [["M", 4]]],
  [0, 0, 1, LINE_RESTOCK, 520, 200, [["M", 8]]], // janvier
  [0, 2, 1, LINE_RESTOCK, 5, 50, [["M", 2]]], // chemise jamais précommandée
  [1, 0, 0, 1, 0, 800, [["S", 20]]],
  [1, 2, 1, 2, 0, 300, [["M", 10]]],
  [1, 0, 1, LINE_RESTOCK, 120, 80, [["S", 2]]],
  [1, 0, 1, LINE_OTHER_STOCK, 130, 40, [["S", 1]]],
];
const options = (o: Partial<ScOptions> = {}): ScOptions => ({
  seasons: [0, 1], families: new Set(), includeOtherStock: false, includeNotPreordered: true,
  untilDay: null, keepProduct: () => true, ...o,
});
const select = (o: Partial<ScOptions> = {}) => selectLines(lines, products, catalogs, options(o));

describe("periodDay", () => {
  it("suit l'ordre de la période, janvier après décembre", () => {
    expect(periodDay("AH", "2025-08-01")).toBe(1);
    expect(periodDay("AH", "2025-12-23")).toBe(423);
    expect(periodDay("AH", "2026-01-31")).toBe(531);
    expect(periodDay("PE", "2026-02-01")).toBe(1);
    expect(periodDay("PE", "2026-07-31")).toBe(531);
  });
});

describe("catalogFamily", () => {
  it("rapproche les catalogues d'une saison à l'autre", () => {
    for (const n of ["Archive homme W24", "MCS Homme W25", "Homme W24", "Archive Homme S23"]) expect(catalogFamily(n)).toBe("Homme");
    expect(catalogFamily("Country Classic AH24")).toBe(catalogFamily("MCS Country classic W25"));
    expect(catalogFamily("Territoire d'homme W26")).toBe("Territoire d'homme");
  });
});

describe("selectLines + scTotals", () => {
  it("compte tout le réassort par défaut", () => {
    const [a, b] = scTotals(select(), [0, 1]);
    expect(a).toEqual({ preQty: 40, restockQty: 14, preAmount: 1000, restockAmount: 350, clients: 2 });
    expect(b).toEqual({ preQty: 30, restockQty: 2, preAmount: 1100, restockAmount: 80, clients: 2 });
  });
  it("à date égale, arrête le réassort au même jour mais pas la précommande", () => {
    const [a, b] = scTotals(select({ untilDay: 423 }), [0, 1]);
    expect(a.restockQty).toBe(6);
    expect(a.preQty).toBe(40);
    expect(b.restockQty).toBe(2);
  });
  it("écarte sur demande les produits non précommandés dans la saison", () => {
    expect(scTotals(select({ includeNotPreordered: false }), [0])[0].restockQty).toBe(12);
  });
  it("avec un catalogue choisi, ne garde que le réassort de ses produits", () => {
    const [a, b] = scTotals(select({ families: new Set(["Homme"]) }), [0, 1]);
    expect(a.restockQty).toBe(12);
    expect(b.preQty).toBe(20);
  });
  it("ajoute les offres sur demande", () => {
    expect(scTotals(select({ includeOtherStock: true }), [1])[0].restockQty).toBe(3);
  });
  it("renvoie des zéros sans aucune ligne", () => {
    expect(scTotals([], [0, 1])).toHaveLength(2);
  });
});

describe("buildScRows", () => {
  it("aligne les saisons par ligne, zéros compris", () => {
    const rows = buildScRows(select(), products, [0, 1], "category");
    expect(rows.map((r) => r.key)).toEqual(["Maille", "Chemise"]);
    expect(rows[1].cells.map((c) => c.preQty)).toEqual([0, 10]);
  });
  it("répartit le montant entre les tailles sans rien perdre", () => {
    const rows = buildScRows(select(), products, [0, 1], "size");
    expect(rows.find((r) => r.key === "P1|001|S")!.cells[0].preAmount).toBe(250);
    expect(rows.reduce((s, r) => s + r.cells[0].preAmount, 0)).toBe(1000);
  });
  it("les lignes dépliées redonnent le parent", () => {
    const own = linesOfRow(select(), products, "category", "Maille");
    const sum = buildScRows(own, products, [0, 1], "client").reduce((s, r) => s + r.cells[0].restockQty, 0);
    expect(sum).toBe(12);
  });
});

describe("évolution", () => {
  const cell = (preAmount: number, restockAmount: number) => ({ preQty: 0, restockQty: 0, preAmount, restockAmount, clients: 0 });
  it("en % pour un montant, en points pour un pourcentage", () => {
    expect(scChange(cell(100, 20), cell(80, 10), "total", "amount")).toEqual({ diff: -30, pct: -25 });
    expect(scChange(cell(100, 20), cell(80, 10), "ratio", "amount")).toEqual({ diff: -7.5, pct: null });
  });
  it("sans base, pas de pourcentage inventé", () => {
    expect(scChange(cell(0, 0), cell(80, 0), "total", "amount")).toEqual({ diff: 80, pct: null });
    expect(scValue(cell(0, 5), "ratio", "amount")).toBeNull();
  });
});

describe("cumulativeRestock", () => {
  it("cumule et s'arrête au dernier jour connu de la saison en cours", () => {
    const pts = cumulativeRestock(select(), [0, 1], "AH", "amount", [null, 423]);
    expect(pts).toHaveLength(184);
    expect(pts.at(-1)!.values).toEqual([350, null]);
    expect(pts.find((p) => p.day === 423)!.values).toEqual([150, 80]);
  });
});
