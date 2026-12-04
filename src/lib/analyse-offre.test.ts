import { describe, expect, it } from "vitest";
import {
  analysisName,
  buildOfferAnalysis,
  CHEMISE_GROUPS,
  defaultGroups,
  EXCLUDED,
  groupKeyFromLabel,
  hasKeyword,
  inFamily,
  listCategories,
  matchGroup,
  NO_SUBCATEGORY,
  normalize,
  offerStatus,
  overridesForSubCategoryView,
  parseKeywords,
  TO_CLASSIFY,
  variationKey,
  type VariationInput,
} from "./analyse-offre";

const v = (o: Partial<VariationInput> & { key: string }): VariationInput => ({
  reference: "SMCHML_C001",
  colorCode: "001",
  colorLabel: null,
  label: "Chemise ml",
  category: "Chemise",
  subCategory: null,
  inCatalog: true,
  removedFromCatalog: false,
  clientPieces: 0,
  factoryPieces: 0,
  ...o,
});

describe("mots-clés", () => {
  it("normalise accents, majuscules et séparateurs", () => {
    expect(normalize("Chemise RAYÉE_bleu")).toBe("chemise rayee bleu");
    expect(parseKeywords("Rayé, stripe ;  ; RAYÉ")).toEqual(["raye", "stripe"]);
  });
  it("cherche des mots entiers, accords compris", () => {
    expect(hasKeyword("chemise unie", "uni")).toBe(true);
    expect(hasKeyword("chemise unies", "uni")).toBe(true);
    expect(hasKeyword("chemise unicolore", "uni")).toBe(false);
    expect(hasKeyword("chemise a carreaux", "carreau")).toBe(true);
    expect(hasKeyword("chemise pied de poule", "pied de poule")).toBe(true);
    expect(hasKeyword("chemise", "")).toBe(false);
  });
});

describe("motifs par défaut des chemises", () => {
  const m = (p: Parameters<typeof matchGroup>[0]) => matchGroup(p, CHEMISE_GROUPS);
  it("classe d'après le libellé", () => {
    expect(m({ label: "Chemise ml rayure" })).toBe("RAYURES");
    expect(m({ label: "Chemise rayée" })).toBe("RAYURES");
    expect(m({ label: "Chemise ml lin unie" })).toBe("UNI");
    expect(m({ label: "Chemise à carreaux" })).toBe("CARREAUX");
    expect(m({ label: "Chemise vichy" })).toBe("CARREAUX");
    expect(m({ label: "Chemise micro imprimé" })).toBe("MICRO_MOTIF");
    expect(m({ label: "Chemise à pois" })).toBe("MICRO_MOTIF");
  });
  it("surchemise d'abord, y compris par la catégorie", () => {
    expect(m({ label: "Surchemise à carreaux" })).toBe("SURCHEMISE");
    expect(m({ category: "Surchemise", label: "Veste chemise" })).toBe("SURCHEMISE");
  });
  it("lit la couleur (même modèle uni et rayé)", () => {
    expect(m({ label: "Chemise oxford unie", colorLabel: "Bleu rayé" })).toBe("RAYURES");
    expect(m({ label: "Chemise oxford unie", colorLabel: "Bleu ciel" })).toBe("UNI");
  });
  it("rien de reconnu → à classer", () => {
    expect(m({ label: "Chemise ml voile" })).toBe(TO_CLASSIFY);
    expect(m({ label: "Chemise unicolore" })).toBe(TO_CLASSIFY);
  });
  it("seules les chemises ont des regroupements par défaut", () => {
    expect(defaultGroups("Chemises")).toBe(CHEMISE_GROUPS);
    expect(defaultGroups("Pull")).toEqual([]);
  });
});

describe("outils", () => {
  it("famille : « Chemise » englobe « Surchemise », pas « Pull »", () => {
    expect(inFamily("Surchemise", "Chemise")).toBe(true);
    expect(inFamily("Pull", "Chemise")).toBe(false);
    expect(inFamily(null, "Chemise")).toBe(false);
  });
  it("clés", () => {
    expect(variationKey("3119_53", "R", "001")).toBe("3119_53");
    expect(variationKey(null, "R", "001")).toBe("REF:R|001");
    expect(analysisName("Pantalon")).toBe("GROUPE:pantalon");
    expect(groupKeyFromLabel("Micro-motif", new Set())).toBe("MICRO_MOTIF");
    expect(groupKeyFromLabel("Uni", new Set(["UNI"]))).toBe("UNI_2");
    expect(groupKeyFromLabel("À classer", new Set())).toBe("A_CLASSER_2");
  });
  it("liste les catégories, les plus fournies d'abord", () => {
    expect(listCategories([v({ key: "a", category: "Pull" }), v({ key: "b" }), v({ key: "c" }), v({ key: "c" })])).toEqual([
      { name: "Chemise", colors: 2 },
      { name: "Pull", colors: 1 },
    ]);
  });
});

describe("buildOfferAnalysis — regroupements personnalisés (chemises)", () => {
  const data: VariationInput[] = [
    // Rayures : 1 modèle, 2 coloris montrés, 1 commandé et fabriqué.
    v({ key: "1_1", reference: "A", label: "Chemise rayée", colorCode: "001" }),
    v({ key: "1_1", inCatalog: false, clientPieces: 30 }),
    v({ key: "1_1", inCatalog: false, factoryPieces: 40 }),
    v({ key: "1_2", reference: "A", label: "Chemise rayée", colorCode: "002", removedFromCatalog: true }),
    // Uni : montré, jamais fabriqué ; un autre fabriqué hors catalogue.
    v({ key: "2_1", reference: "B", label: "Chemise unie" }),
    v({ key: "REF:C|003", reference: "C", label: "Chemise unie", inCatalog: false, factoryPieces: 20 }),
    // Non reconnu.
    v({ key: "3_1", reference: "D", label: "Chemise ml voile" }),
    // Autre catégorie : ignoré.
    v({ key: "9_1", reference: "P", label: "Pull col rond", category: "Pull", factoryPieces: 100 }),
  ];

  it("compte modèles et coloris par regroupement", () => {
    const { mode, rows, total, details } = buildOfferAnalysis(data, "Chemise", CHEMISE_GROUPS, new Map());
    expect(mode).toBe("custom");
    const ray = rows.find((r) => r.group === "RAYURES")!;
    expect(ray.shown).toEqual({ models: 1, colors: 2 });
    expect(ray.made).toEqual({ models: 1, colors: 1 });
    expect(ray.madeRate).toEqual({ models: 100, colors: 50 });
    expect(ray).toMatchObject({ clientPieces: 30, factoryPieces: 40, piecesRate: 75 });
    const uni = rows.find((r) => r.group === "UNI")!;
    expect(uni.made.colors).toBe(0);
    expect(uni.madeOutsideCatalog.colors).toBe(1);
    expect(uni.factoryPieces).toBe(20);
    expect(rows.find((r) => r.group === TO_CLASSIFY)!.shown.colors).toBe(1);
    expect(total.shown).toEqual({ models: 3, colors: 4 });
    expect(details.some((d) => d.reference === "P")).toBe(false);
    // Les regroupements vides restent affichés, dans l'ordre de priorité.
    expect(rows.map((r) => r.group)).toEqual(["SURCHEMISE", "CARREAUX", "RAYURES", "MICRO_MOTIF", "UNI", TO_CLASSIFY]);
  });

  it("garde « retiré » seulement si retiré partout", () => {
    const { details } = buildOfferAnalysis([v({ key: "1_1", removedFromCatalog: true }), v({ key: "1_1" })], "Chemise", CHEMISE_GROUPS, new Map());
    expect(details[0].removedFromCatalog).toBe(false);
  });

  it("le classement manuel l'emporte ; « hors analyse » sort des comptes", () => {
    const { rows, total, details } = buildOfferAnalysis(
      data,
      "Chemise",
      CHEMISE_GROUPS,
      new Map([
        ["3_1", "MICRO_MOTIF"],
        ["2_1", EXCLUDED],
        ["9_1", "UNI"], // un pull rangé à la main entre dans l'analyse
        ["1_2", "INCONNU"], // regroupement supprimé : ignoré
      ])
    );
    expect(rows.find((r) => r.group === "MICRO_MOTIF")!.shown.colors).toBe(1);
    expect(rows.some((r) => r.group === TO_CLASSIFY)).toBe(false);
    expect(details.find((d) => d.key === "2_1")!.group).toBe(EXCLUDED);
    expect(details.find((d) => d.key === "1_2")).toMatchObject({ group: "RAYURES", manual: false });
    expect(details.find((d) => d.key === "3_1")).toMatchObject({ manual: true, auto: TO_CLASSIFY });
    expect(total.shown.colors).toBe(4); // 4 − B hors analyse + le pull
  });
});

describe("buildOfferAnalysis — par sous-catégorie (sans regroupement)", () => {
  const data: VariationInput[] = [
    v({ key: "1", reference: "A", category: "Pantalon", subCategory: "Chino", factoryPieces: 10 }),
    v({ key: "2", reference: "A", category: "Pantalon", subCategory: "Chino" }),
    v({ key: "3", reference: "B", category: "Pantalon", subCategory: "5 poches" }),
    v({ key: "4", reference: "C", category: "Pantalon", subCategory: null }),
  ];
  it("range par sous-catégorie, la plus fournie d'abord", () => {
    const { mode, rows } = buildOfferAnalysis(data, "Pantalon", [], new Map());
    expect(mode).toBe("subCategory");
    expect(rows.map((r) => r.label)).toEqual(["Chino", "5 poches", NO_SUBCATEGORY]);
    expect(rows[0].made).toEqual({ models: 1, colors: 1 });
  });
  it("accepte un rangement manuel dans une autre sous-catégorie", () => {
    const { rows } = buildOfferAnalysis(data, "Pantalon", [], new Map([["4", "Chino"]]));
    expect(rows.find((r) => r.group === "Chino")!.shown.colors).toBe(3);
  });
});

describe("montrés mais pas fabriqués", () => {
  const data: VariationInput[] = [
    // Modèle A : un coloris fabriqué, un commandé non fabriqué, un jamais commandé.
    v({ key: "a1", reference: "A", subCategory: "Chemise ML", clientPieces: 30, factoryPieces: 40 }),
    v({ key: "a2", reference: "A", subCategory: "Chemise ML", clientPieces: 4 }),
    v({ key: "a3", reference: "A", subCategory: "Chemise ML" }),
    // Modèle B : rien de fabriqué, un coloris commandé.
    v({ key: "b1", reference: "B", subCategory: "Chemise ML", clientPieces: 6 }),
    v({ key: "b2", reference: "B", subCategory: "Chemise ML" }),
    // Modèle C : rien de fabriqué, rien de commandé.
    v({ key: "c1", reference: "C", subCategory: "Chemise MC" }),
    // Hors catalogue : ne compte pas dans les montrés.
    v({ key: "d1", reference: "D", subCategory: "Chemise MC", inCatalog: false, clientPieces: 9 }),
  ];
  const { rows, total, details } = buildOfferAnalysis(data, "Chemise", [], new Map());

  it("coupe les non fabriqués en jamais commandés / commandés, en coloris", () => {
    expect(total.shown.colors).toBe(6);
    expect(total.made.colors).toBe(1);
    expect(total.notMadeNeverOrdered.colors).toBe(3); // a3, b2, c1
    expect(total.notMadeOrdered.colors).toBe(2); // a2, b1
    expect(total.notMadeOrderedPieces).toBe(10);
    expect(total.made.colors + total.notMadeNeverOrdered.colors + total.notMadeOrdered.colors).toBe(total.shown.colors);
  });

  it("en modèles : un modèle avec un coloris fabriqué n'est pas « non fabriqué »", () => {
    expect(total.made.models).toBe(1); // A
    expect(total.notMadeOrdered.models).toBe(1); // B
    expect(total.notMadeNeverOrdered.models).toBe(1); // C
    expect(total.made.models + total.notMadeNeverOrdered.models + total.notMadeOrdered.models).toBe(total.shown.models);
  });

  it("par sous-catégorie", () => {
    const ml = rows.find((r) => r.group === "Chemise ML")!;
    expect(ml.notMadeOrdered).toEqual({ models: 1, colors: 2 });
    expect(ml.notMadeNeverOrdered).toEqual({ models: 0, colors: 2 });
  });

  it("donne l'état de chaque coloris", () => {
    const st = Object.fromEntries(details.map((d) => [d.key, offerStatus(d)]));
    expect(st).toMatchObject({ a1: "MADE", a2: "ORDERED_NOT_MADE", a3: "NEVER_ORDERED", d1: "OUTSIDE_CATALOG" });
  });
});

describe("vue par sous-catégorie d'une catégorie à regroupements", () => {
  it("ne garde que les classements manuels qui ne sont pas des regroupements", () => {
    const o = overridesForSubCategoryView(new Map([["a", "RAYURES"], ["b", EXCLUDED], ["c", "Chemise ML"]]), CHEMISE_GROUPS);
    expect([...o]).toEqual([["b", EXCLUDED], ["c", "Chemise ML"]]);
  });
});
