import { describe, it, expect } from "vitest";
import { buildByStoreSheets, type ByStoreLine } from "./by-store";

const line = (o: Partial<ByStoreLine>): ByStoreLine => ({
  clientName: "Boutique A",
  clientCode: "A",
  productReference: "REF1",
  productColor: "001",
  productColorLabel: "Noir",
  productId: "p1",
  sizeScale: ["S", "M", "L"],
  allocated: {},
  status: "LIVRABLE",
  ...o,
});

describe("buildByStoreSheets", () => {
  it("un récapitulatif puis un onglet par boutique, tailles dans l'ordre de la grille", () => {
    const res = buildByStoreSheets(
      [
        line({ clientName: "Zèbre", clientCode: "Z", allocated: { L: 1, S: 2 } }),
        line({ clientName: "Alpha", clientCode: "AL", productReference: "REF2", productId: "p2", allocated: { M: 3 } }),
        line({ clientName: "Alpha", clientCode: "AL", allocated: { S: 1 } }),
      ],
      { p1: { S: "111", M: "112", L: "113" } }
    );
    expect(res.sheets.map((s) => s.name)).toEqual(["Récapitulatif", "Alpha", "Zèbre"]);
    expect(res.total).toBe(7);
    expect(res.storeCount).toBe(2);
    const alpha = res.sheets[1].rows;
    expect(alpha.map((r) => r.Référence)).toEqual(["REF1", "REF2", "TOTAL"]);
    expect(alpha[2].Quantité).toBe(4);
    expect(res.sheets[2].rows.map((r) => r.Taille)).toEqual(["S", "L", ""]);
    expect(res.missingEans).toBe(1); // REF2 sans EAN
    expect(res.sheets[0].rows.at(-1)).toMatchObject({ Boutique: "TOTAL", Pièces: 7 });
  });

  it("ignore les lignes annulées ou à zéro, et nettoie les noms d'onglet", () => {
    const res = buildByStoreSheets(
      [
        line({ clientName: "A/B: Paris", allocated: { S: 1 } }),
        line({ clientName: "Annulée", clientCode: "X", status: "ANNULE", allocated: { S: 5 } }),
        line({ clientName: "Vide", clientCode: "V", allocated: { S: 0 } }),
      ],
      {}
    );
    expect(res.sheets.map((s) => s.name)).toEqual(["Récapitulatif", "A-B- Paris"]);
    expect(res.total).toBe(1);
  });
});
