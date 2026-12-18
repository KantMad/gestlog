import { describe, it, expect } from "vitest";
import { buildByStoreSheets, type ByStoreLine } from "./by-store";

const line = (o: Partial<ByStoreLine>): ByStoreLine => ({
  clientName: "Boutique A",
  clientCode: "A",
  productReference: "REF1",
  productColor: "001",
  productColorLabel: "Noir",
  productId: "p1",
  allocated: {},
  status: "LIVRABLE",
  ...o,
});

describe("buildByStoreSheets", () => {
  it("récapitulatif puis un onglet par boutique, tailles en colonnes dans l'ordre d'habillage", () => {
    const res = buildByStoreSheets([
      line({ clientName: "Zèbre", clientCode: "Z", allocated: { L: 1, S: 2 } }),
      line({ clientName: "Alpha", clientCode: "AL", productReference: "REF2", allocated: { M: 3 } }),
      line({ clientName: "Alpha", clientCode: "AL", allocated: { XL: 1, S: 1 } }),
    ]);
    expect(res.sheets.map((s) => s.name)).toEqual(["Récapitulatif", "Alpha", "Zèbre"]);
    expect(res.total).toBe(8);
    expect(res.storeCount).toBe(2);
    expect(res.sheets[1].aoa).toEqual([
      ["Référence", "Couleur", "Libellé couleur", "S", "M", "XL", "Total"],
      ["REF1", "001", "Noir", 1, "", 1, 2],
      ["REF2", "001", "Noir", "", 3, "", 3],
      ["TOTAL", "", "", 1, 3, 1, 5],
    ]);
    expect(res.sheets[0].aoa.at(-1)).toEqual(["TOTAL", "", "", 8]);
  });

  it("tailles numériques après les colonnes fixes et triées", () => {
    const res = buildByStoreSheets([line({ allocated: { "40": 1, "38": 2 } })]);
    expect(res.sheets[1].aoa[0]).toEqual(["Référence", "Couleur", "Libellé couleur", "38", "40", "Total"]);
  });

  it("ignore les lignes annulées ou à zéro, et nettoie les noms d'onglet", () => {
    const res = buildByStoreSheets([
      line({ clientName: "A/B: Paris", allocated: { S: 1 } }),
      line({ clientName: "Annulée", clientCode: "X", status: "ANNULE", allocated: { S: 5 } }),
      line({ clientName: "Vide", clientCode: "V", allocated: { S: 0 } }),
    ]);
    expect(res.sheets.map((s) => s.name)).toEqual(["Récapitulatif", "A-B- Paris"]);
    expect(res.total).toBe(1);
  });
});
