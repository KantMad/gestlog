import { describe, it, expect } from "vitest";
import {
  parseProductionSheet,
  matchSizeToScale,
  reconcileProductionTakeover,
  classifyProductionGap,
} from "./production";
import { sumQuantities, type SizeQuantities } from "@/lib/utils";
import type { AllocationDemand, ClientConfig } from "./types";

const SCALE = ["S", "M", "L", "XL", "2XL"];
const cfg = (ranking = 1, minDeliveryThreshold = 0): ClientConfig => ({
  ranking,
  maxReductionOrder: 100,
  maxReductionLine: 100,
  minDeliveryThreshold,
  rotationScore: 0,
});
const demand = (clientId: string, requested: Record<string, number>, productId = "P", order = `o_${clientId}`): AllocationDemand => ({
  clientId,
  clientOrderId: order,
  productId,
  sizeScale: SCALE,
  requested,
});

describe("parseProductionSheet — fichier QUANTITES PROD", () => {
  const header = ["Référence", "Libellé 1", "Catégorie", "Coloris", "Libellé coloris", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "Total"];

  it("lit le format fournisseur (tailles entre Libellé coloris et Total)", () => {
    const r = parseProductionSheet([
      header,
      ["CCPE27_CH01", "Chemise ml gaze unie", "Chemise", "001", "Blanc", 7, 35, 55, 56, 37, 12, 7, 209],
      ["CCPE27_CH04", "Chemise mc gaze unie", "Chemise", "754", "Bleu indigo", 2, 4, 7, 7, 4, 2, 2, 28],
    ]);
    expect(r.errors).toEqual([]);
    expect(r.sizes).toEqual(["S", "M", "L", "XL", "2XL", "3XL", "4XL"]);
    expect(r.lines).toHaveLength(2);
    expect(r.lines[0]).toMatchObject({ reference: "CCPE27_CH01", color: "001", colorLabel: "Blanc" });
    expect(sumQuantities(r.lines[0].quantities)).toBe(209); // jamais la colonne Total
  });

  it("remet les zéros d'un coloris lu comme nombre et ignore les lignes vides", () => {
    const r = parseProductionSheet([header, ["X", "", "", 1, "Blanc", 1, 0, 0, 0, 0, 0, 0, 1], ["Y", "", "", "002", "", 0, 0, 0, 0, 0, 0, 0, 0], []]);
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0].color).toBe("001");
  });

  it("signale un fichier sans colonne Référence", () => {
    expect(parseProductionSheet([["a", "b"]]).errors[0]).toMatch(/Référence/);
  });
});

describe("matchSizeToScale", () => {
  it("rapproche XXL du 2XL de la base", () => {
    expect(matchSizeToScale("XXL", ["S", "M", "2XL"])).toBe("2XL");
    expect(matchSizeToScale("m", ["S", "M"])).toBe("M");
    expect(matchSizeToScale("5XL", ["S", "M"])).toBeNull();
  });
});

describe("reconcileProductionTakeover — reprise de la répartition prod", () => {
  const configs = new Map([
    ["A", cfg(1)],
    ["B", cfg(2)],
  ]);

  it("réception identique à la prod : le travail est repris tel quel (ajustements compris)", () => {
    const r = reconcileProductionTakeover({
      demands: [demand("A", { M: 5, L: 5 }), demand("B", { M: 5, L: 5 })],
      // A a été coupée à la main sur L dans la prod
      prodAllocByKey: new Map([["A__P", { M: 5, L: 3 }], ["B__P", { M: 5, L: 5 }]]),
      prodManualKeys: new Set(["A__P"]),
      available: new Map([["P", { M: 10, L: 8 }]]),
      clientConfigs: configs,
    });
    const a = r.lines.find((l) => l.clientId === "A")!;
    expect(a.allocated).toEqual({ M: 5, L: 3 });
    expect(a.isManualAdjustment).toBe(true);
    expect(r.stats.get("P")).toEqual({ removed: {}, capped: 0 });
  });

  it("réception PLUS forte : rien n'est ajouté d'office (le surplus reste à répartir)", () => {
    const r = reconcileProductionTakeover({
      demands: [demand("A", { M: 5 })],
      prodAllocByKey: new Map([["A__P", { M: 3 }]]),
      available: new Map([["P", { M: 9 }]]),
      clientConfigs: configs,
    });
    expect(r.lines[0].allocated).toEqual({ M: 3 });
  });

  it("réception PLUS faible : on reprend à la boutique la mieux servie, jamais plus que le reçu", () => {
    const r = reconcileProductionTakeover({
      demands: [demand("A", { M: 4 }), demand("B", { M: 4 })],
      prodAllocByKey: new Map([["A__P", { M: 4 }], ["B__P", { M: 2 }]]),
      available: new Map([["P", { M: 4 }]]),
      clientConfigs: configs,
    });
    const a = r.lines.find((l) => l.clientId === "A")!;
    const b = r.lines.find((l) => l.clientId === "B")!;
    expect(a.allocated).toEqual({ M: 2 }); // A était servie à 100 %, B à 50 %
    expect(b.allocated).toEqual({ M: 2 });
    expect(a.prodAllocated).toEqual({ M: 4 });
    expect(r.stats.get("P")!.removed).toEqual({ M: 2 });
  });

  it("à service égal, la boutique la moins bien classée perd la pièce", () => {
    const r = reconcileProductionTakeover({
      demands: [demand("A", { M: 2 }), demand("B", { M: 2 })],
      prodAllocByKey: new Map([["A__P", { M: 2 }], ["B__P", { M: 2 }]]),
      available: new Map([["P", { M: 3 }]]),
      clientConfigs: configs,
    });
    expect(r.lines.find((l) => l.clientId === "B")!.allocated).toEqual({ M: 1 });
  });

  it("évite de créer un trou de taille quand une autre boutique peut céder", () => {
    // A : S/M/L à 1 chacun (retirer son M ferait un trou) ; B : M=2.
    const r = reconcileProductionTakeover({
      demands: [demand("A", { S: 1, M: 1, L: 1 }), demand("B", { M: 2 })],
      prodAllocByKey: new Map<string, SizeQuantities>([["A__P", { S: 1, M: 1, L: 1 }], ["B__P", { M: 2 }]]),
      available: new Map([["P", { S: 1, M: 2, L: 1 }]]),
      clientConfigs: new Map([["A", cfg(1)], ["B", cfg(1)]]),
    });
    expect(r.lines.find((l) => l.clientId === "A")!.allocated).toEqual({ S: 1, M: 1, L: 1 });
    expect(r.lines.find((l) => l.clientId === "B")!.allocated).toEqual({ M: 1 });
  });

  it("trou inévitable : le plus petit bloc part, jamais de taille inventée", () => {
    const r = reconcileProductionTakeover({
      demands: [demand("A", { S: 1, M: 1, L: 2 })],
      prodAllocByKey: new Map([["A__P", { S: 1, M: 1, L: 2 }]]),
      available: new Map([["P", { S: 1, L: 2 }]]), // aucun M reçu
      clientConfigs: configs,
    });
    expect(r.lines[0].allocated).toEqual({ L: 2 });
    expect(r.stats.get("P")!.removed).toEqual({ M: 1, S: 1 });
  });

  it("commande baissée depuis la prod : plafonnée à la nouvelle commande", () => {
    const r = reconcileProductionTakeover({
      demands: [demand("A", { M: 3 })],
      prodAllocByKey: new Map([["A__P", { M: 5 }]]),
      prodOriginalByKey: new Map([["A__P", { M: 5 }]]),
      available: new Map([["P", { M: 10 }]]),
      clientConfigs: configs,
    });
    expect(r.lines[0].allocated).toEqual({ M: 3 });
    expect(r.stats.get("P")!.capped).toBe(2);
  });

  it("le surplus volontairement ajouté dans la prod est repris", () => {
    const r = reconcileProductionTakeover({
      demands: [demand("A", { M: 5 })],
      prodAllocByKey: new Map([["A__P", { M: 7 }]]), // +2 au-delà de la commande
      prodOriginalByKey: new Map([["A__P", { M: 5 }]]),
      available: new Map([["P", { M: 10 }]]),
      clientConfigs: configs,
    });
    expect(r.lines[0].allocated).toEqual({ M: 7 });
    expect(r.stats.get("P")!.capped).toBe(0);
  });

  it("boutique sans commande en face : ses pièces prod sont abandonnées", () => {
    const r = reconcileProductionTakeover({
      demands: [demand("A", { M: 2 })],
      prodAllocByKey: new Map([["A__P", { M: 2 }], ["C__P", { M: 4 }]]),
      available: new Map([["P", { M: 10 }]]),
      clientConfigs: configs,
    });
    expect(r.lines).toHaveLength(1);
    expect(r.stats.get("P")!.capped).toBe(4);
  });

  it("nouvelle boutique (pas dans la prod) : ligne créée à 0, à servir par le surplus", () => {
    const r = reconcileProductionTakeover({
      demands: [demand("A", { M: 2 }), demand("B", { M: 2 })],
      prodAllocByKey: new Map([["A__P", { M: 2 }]]),
      available: new Map([["P", { M: 4 }]]),
      clientConfigs: configs,
    });
    const b = r.lines.find((l) => l.clientId === "B")!;
    expect(b.allocated).toEqual({});
    expect(b.status).toBe("ANNULE");
  });

  it("plusieurs commandes d'une même boutique : l'alloué prod se répartit dans l'ordre", () => {
    const r = reconcileProductionTakeover({
      demands: [demand("A", { M: 2 }, "P", "o1"), demand("A", { M: 3 }, "P", "o2")],
      prodAllocByKey: new Map([["A__P", { M: 4 }]]),
      available: new Map([["P", { M: 10 }]]),
      clientConfigs: configs,
    });
    expect(r.lines.map((l) => l.allocated.M)).toEqual([2, 2]);
  });
});

describe("classifyProductionGap", () => {
  it("qualifie l'écart prod ↔ réception", () => {
    expect(classifyProductionGap({ M: 2 }, { M: 2 })).toBe("IDENTIQUE");
    expect(classifyProductionGap({ M: 2 }, { M: 3 })).toBe("PLUS");
    expect(classifyProductionGap({ M: 2 }, { M: 1 })).toBe("MOINS");
    expect(classifyProductionGap({ M: 2, L: 1 }, { M: 1, L: 2 })).toBe("MIXTE");
    expect(classifyProductionGap({}, { M: 1 })).toBe("NOUVEAU");
    expect(classifyProductionGap({ M: 1 }, {})).toBe("NON_RECU");
  });
});
