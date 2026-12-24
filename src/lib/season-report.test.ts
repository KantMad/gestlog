import { describe, expect, it } from "vitest";
import { catalogFamily, LINE_RESTOCK, type ScLine } from "@/lib/season-compare";
import type { NextSeason, ScData } from "@/lib/season-compare-db";
import { buildSeasonReport } from "@/lib/season-report";
import { FULL_SCOPE, reportFigures } from "@/lib/season-report-figures";

const product = (reference: string, category: string) => ({
  reference, label: reference, color: "001", colorLabel: null, category, subCategory: "Sans sous-catégorie",
});
// Clients 0-1 fidèles, 2 parti, 3 nouveau, 4-6 BHV, 10-21 Galeries Lafayette.
const clients = Array.from({ length: 22 }, (_, i) => ({
  code: `C${i}`,
  name: i >= 10 ? `Galeries Lafayette ${i}` : i >= 4 && i <= 6 ? `BHV ${i}` : i === 0 ? "Chez <b>Léo</b>" : `Boutique ${i}`,
}));
const pre = (season: number, p: number, client: number, catalog: number, amount: number): ScLine => [season, p, client, catalog, 0, amount, [["M", amount / 10]]];
const re = (season: number, client: number, day: number, amount: number): ScLine => [season, 0, client, LINE_RESTOCK, day, amount, [["M", amount / 10]]];

function data(over: Partial<ScData> = {}): ScData {
  const catalogs = [
    { season: 0, name: "MCS Homme W25" },
    { season: 1, name: "MCS Homme W26" },
    { season: 1, name: "Territoire d'homme W26" },
  ].map((c) => ({ ...c, family: catalogFamily(c.name) }));
  return {
    type: "AH",
    seasons: [
      { name: "AH25", from: "2025-08-01", to: "2026-01-31", inProgress: false, partialHistory: false },
      { name: "AH26", from: "2026-08-01", to: "2027-01-31", inProgress: true, partialHistory: false },
    ],
    untilDay: 423,
    products: [product("P1", "Maille"), product("T1", "Maille")],
    clients,
    catalogs,
    lines: [
      pre(0, 0, 0, 0, 50000), pre(0, 0, 1, 0, 30000), pre(0, 0, 2, 0, 20000), pre(0, 0, 4, 0, 5000),
      pre(1, 0, 0, 1, 40000), pre(1, 0, 1, 1, 32000), pre(1, 0, 3, 1, 10000),
      ...[4, 5, 6].map((c) => pre(1, 0, c, 1, 10000)),
      pre(1, 1, 0, 2, 9000),
      ...clients.slice(10).map((_, i) => re(0, 10 + i, 416, 1000)),
      re(0, 0, 100, 5000), re(0, 0, 510, 7000), re(1, 0, 100, 6000),
    ],
    ...over,
  } as ScData;
}
const next: NextSeason = {
  name: "PE27", previous: "PE26",
  rows: [
    { season: 0, family: "Homme", amount: 100000, qty: 5000, late: 4000, product: product("P1", "Maille") },
    { season: 1, family: "Homme", amount: 80000, qty: 4000, late: 0, product: product("P1", "Maille") },
    { season: 1, family: "Territoire d'homme", amount: 15000, qty: 500, late: 0, product: product("T1", "Maille") },
  ],
};
const report = (d: ScData, n: NextSeason | null = next) => buildSeasonReport({ today: "2026-12-24", winter: d, summer: data({ type: "PE", seasons: [], lines: [] }), next: n });
const text = (html: string) => html.replace(/<style>[^<]*<\/style>/, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("reportFigures", () => {
  const f = reportFigures(data())!;
  it("isole la marque à part et l'enseigne qui arrive d'un coup", () => {
    expect(f.total.map((c) => c.preAmount)).toEqual([105000, 121000]);
    expect(f.brand[1].preAmount).toBe(9000);
    expect(f.chains.map((c) => c.label)).toEqual(["BHV"]);
    expect(f.core.map((c) => c.preAmount)).toEqual([100000, 82000]);
  });
  it("explique tout l'écart de précommande", () => {
    const b = f.bridge;
    expect(b.loyal).toMatchObject({ shops: 2, down: 1, diff: -8000, brandAmount: 9000 });
    expect([b.lost.amount, b.fresh.amount, b.chains[0].diff, b.brand]).toEqual([20000, 10000, 25000, 9000]);
    expect(b.loyal.diff - b.lost.amount + b.fresh.amount + b.chains[0].diff + b.brand).toBe(121000 - 105000);
  });
  it("repère la commande groupée qui manque", () => {
    expect(f.groupOrder).toMatchObject({ chain: "Galeries Lafayette", previous: { day: 416, shops: 12, amount: 12000 }, missing: true });
    expect(f.groupOrder!.restockChangeWithout).toBeCloseTo(20);
  });
  it("demande deux saisons complètes", () => {
    const d = data();
    d.seasons[0].partialHistory = true;
    expect(reportFigures(d)).toBeNull();
  });
});

describe("document filtré", () => {
  const sub = (reference: string, category: string, subCategory: string) => ({ ...product(reference, category), subCategory });
  const d = data({
    products: [sub("P1", "Maille", "Pulls"), sub("P2", "Maille", "Gilets"), sub("C1", "Chemise", "Chemise ML")],
    lines: [
      pre(0, 0, 0, 0, 10000), pre(0, 1, 0, 0, 7000), pre(0, 2, 1, 0, 50000),
      pre(1, 0, 0, 1, 8000), pre(1, 1, 0, 1, 7000), pre(1, 2, 1, 1, 90000),
    ],
  } as Partial<ScData>);
  const run = (scope: Partial<typeof FULL_SCOPE>) =>
    buildSeasonReport({ today: "2026-12-24", winter: d, summer: data({ seasons: [], lines: [] }), next }, { ...FULL_SCOPE, ...scope });
  it("ne compte que la catégorie, et détaille ses sous-catégories", () => {
    const f = reportFigures(d, { ...FULL_SCOPE, category: "Maille" })!;
    expect(f.total.map((c) => c.preAmount)).toEqual([17000, 15000]);
    expect(f.breakdown.map((r) => r.name)).toEqual(["Pulls", "Gilets"]);
    const r = run({ category: "Maille" })!;
    expect(r.title).toBe("MCS - Précommandes et réassorts - Maille - 24-12-2026");
    expect(text(r.html)).toContain("Document filtré : Maille.");
    expect(text(r.html)).not.toMatch(/Chemise|NaN|undefined|null/);
  });
  it("filtre aussi la courbe du réassort", () => {
    const withRestock = { ...d, lines: [...d.lines, [0, 0, 0, LINE_RESTOCK, 100, 500, [["M", 5]]], [0, 2, 1, LINE_RESTOCK, 510, 9000, [["M", 90]]]] } as ScData;
    const f = reportFigures(withRestock, { ...FULL_SCOPE, category: "Maille" })!;
    expect(f.fullLines.filter((l) => l[3] === LINE_RESTOCK).map((l) => l[5])).toEqual([500]);
    expect(reportFigures(withRestock)!.fullLines.filter((l) => l[3] === LINE_RESTOCK)).toHaveLength(2);
  });
  it("va jusqu'à la sous-catégorie, avec les produits", () => {
    const f = reportFigures(d, { ...FULL_SCOPE, category: "Maille", subCategory: "Pulls" })!;
    expect(f.total.map((c) => c.preAmount)).toEqual([10000, 8000]);
    expect(f.breakdown.map((r) => r.name)).toEqual(["P1"]);
    const r = run({ category: "Maille", subCategory: "Pulls" })!;
    expect(r.title).toContain("Maille Pulls");
    expect(text(r.html)).not.toMatch(/Gilets|NaN|undefined|null/);
  });
  it("parle de nouveauté, pas de stabilité, quand rien n'existait avant", () => {
    const t = text(buildSeasonReport({ today: "2026-12-24", winter: data(), summer: data({ seasons: [], lines: [] }), next: null }, { ...FULL_SCOPE, families: ["Territoire d'homme"] })!.html);
    expect(t).toContain("Une nouveauté de cette saison");
    expect(t).not.toMatch(/activité est stable|d’où vient la différence|NaN|undefined|null/);
  });
  it("suit aussi les catalogues et la recherche, et renvoie null sans précommande", () => {
    expect(reportFigures(data(), { ...FULL_SCOPE, families: ["Homme"] })!.total[1].preAmount).toBe(112000);
    expect(reportFigures(data(), { ...FULL_SCOPE, families: ["Territoire d'homme"] })!.brand[1].preAmount).toBe(0);
    expect(run({ search: "gilets" })).not.toBeNull();
    expect(run({ category: "Bermudas" })).toBeNull();
  });
});

describe("buildSeasonReport", () => {
  it("donne le prix moyen par catégorie, sans la marque à part", () => {
    const d = data();
    d.lines = [
      [0, 0, 0, 0, 0, 5000, [["M", 100]]], [1, 0, 0, 1, 0, 6000, [["M", 100]]],
      [1, 1, 0, 2, 0, 90000, [["M", 100]]], [1, 0, 0, LINE_RESTOCK, 100, 200, [["M", 5]]],
    ];
    const t = text(report(d, null)!.html);
    expect(t).toMatch(/Maille 50,00 € 60,00 € ▲ \+20,0 % — 40,00 € —/);
  });
  it("rédige les conclusions vraies, sans valeur cassée, et protège les noms", () => {
    const { html, title } = report(data())!;
    const t = text(html);
    expect(title).toBe("MCS - Précommandes et réassorts - 24-12-2026");
    expect(t).toContain("des nouveautés la cachent");
    expect(t).toContain("Appeler les boutiques fidèles");
    expect(t).toContain("Ne pas dépendre de BHV");
    expect(t).toContain("Relancer les précommandes de l’été 27");
    expect(t).not.toMatch(/NaN|undefined|null|Infinity/);
    expect(html).not.toContain("<b>Léo</b>");
  });
  it("n'écrit pas les alertes quand tout monte", () => {
    const d = data({ lines: [pre(0, 0, 0, 0, 50000), re(0, 0, 100, 5000), pre(1, 0, 0, 1, 60000), re(1, 0, 100, 9000)] });
    const t = text(report(d, null)!.html);
    expect(t).toContain("Nos boutiques commandent plus");
    expect(t).toContain("Aucun point d’alerte");
    expect(t).not.toMatch(/BHV|Galeries|Territoire|Relancer|NaN|undefined|null|Infinity/);
  });
  it("tient sans aucun réassort (début de saison) et renvoie null sans données", () => {
    const d = data({ lines: [pre(0, 0, 0, 0, 50000), pre(1, 0, 0, 1, 40000)] });
    expect(text(report(d, null)!.html)).not.toMatch(/NaN|undefined|null|Infinity/);
    expect(report(data({ seasons: [] }))).toBeNull();
  });
});
