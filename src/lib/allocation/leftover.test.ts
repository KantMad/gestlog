import { describe, it, expect } from "vitest";
import { buildLeftoverRows, summarizeLeftover } from "./leftover";

const products = {
  p1: { reference: "CCPE27_CH01", color: "717", colorLabel: "Bleu", sizeScale: "S,M,L,XL" },
  p2: { reference: "CCPE27_CH04", color: "752", colorLabel: null, sizeScale: "S,M,L" },
  p3: { reference: "AAA", color: "001", colorLabel: "Noir", sizeScale: "TU" },
};

describe("pièces non réparties (laissées au fournisseur)", () => {
  const base = {
    available: {
      p1: { S: 5, M: 10, L: 10, XL: 2 },
      p2: { S: 3, M: 3, L: 3 },
      p3: { TU: 4 }, // reçu, commandé par personne
    },
    allocatedByProduct: {
      p1: { S: 5, M: 7, L: 10 },
      p2: { S: 3, M: 3, L: 3 },
    },
    products,
    eansByProduct: { p1: { M: "3700000000017" } },
    supplierNamesByProduct: { p1: ["APPARELSTUDIO"], p2: ["APPARELSTUDIO"], p3: ["ZETA"] },
  };

  it("disponible − réparti, taille par taille, dans l'ordre de la grille ; rien si tout est réparti", () => {
    const rows = buildLeftoverRows(base);
    expect(rows.map((r) => [r.supplier, r.reference, r.size, r.available, r.allocated, r.leftover, r.ean])).toEqual([
      ["APPARELSTUDIO", "CCPE27_CH01", "M", 10, 7, 3, "3700000000017"],
      ["APPARELSTUDIO", "CCPE27_CH01", "XL", 2, 0, 2, ""],
      ["ZETA", "AAA", "TU", 4, 0, 4, ""],
    ]);
  });

  it("filtre fournisseur de l'export", () => {
    const rows = buildLeftoverRows({ ...base, keepProduct: (pid) => pid !== "p3" });
    expect(rows.every((r) => r.supplier === "APPARELSTUDIO")).toBe(true);
    expect(rows.reduce((a, r) => a + r.leftover, 0)).toBe(5);
  });

  it("jamais négatif (réparti au-delà du disponible) et fournisseur inconnu = « — »", () => {
    const rows = buildLeftoverRows({
      ...base,
      available: { p2: { S: 1, M: 4 } },
      allocatedByProduct: { p2: { S: 3 } },
      supplierNamesByProduct: {},
    });
    expect(rows).toEqual([
      expect.objectContaining({ supplier: "—", size: "M", leftover: 4 }),
    ]);
  });

  it("synthèse par produit", () => {
    const s = summarizeLeftover(buildLeftoverRows(base));
    expect(s.map((p) => [p.reference, p.bySize, p.total])).toEqual([
      ["CCPE27_CH01", { M: 3, XL: 2 }, 5],
      ["AAA", { TU: 4 }, 4],
    ]);
  });
});
