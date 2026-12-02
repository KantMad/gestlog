import { describe, expect, it } from "vitest";
import { autoMotif, buildChemisesAnalysis, EXCLUDED, isShirt, normalize, TO_CLASSIFY, variationKey, type VariationInput } from "./chemises-motifs";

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

describe("normalize / isShirt", () => {
  it("retire accents et séparateurs", () => {
    expect(normalize("Chemise RAYÉE_bleu")).toBe("chemise rayee bleu");
  });
  it("reconnaît chemises et surchemises, pas le reste", () => {
    expect(isShirt({ category: "Chemise" })).toBe(true);
    expect(isShirt({ category: "Outerwear", label: "Surchemise doublée" })).toBe(true);
    expect(isShirt({ category: "Pull", label: "Pull col rond uni" })).toBe(false);
    expect(isShirt({ category: "Jersey", label: "Tee-shirt rayé" })).toBe(false);
  });
});

describe("autoMotif", () => {
  it("classe d'après le libellé", () => {
    expect(autoMotif({ label: "Chemise ml rayure" })).toBe("RAYURES");
    expect(autoMotif({ label: "Chemise rayée" })).toBe("RAYURES");
    expect(autoMotif({ label: "Chemise ml lin unie" })).toBe("UNI");
    expect(autoMotif({ label: "Chemise à carreaux" })).toBe("CARREAUX");
    expect(autoMotif({ label: "Chemise vichy" })).toBe("CARREAUX");
    expect(autoMotif({ label: "Chemise micro imprimé" })).toBe("MICRO_MOTIF");
    expect(autoMotif({ label: "Chemise à pois" })).toBe("MICRO_MOTIF");
  });
  it("la surchemise l'emporte sur tout motif", () => {
    expect(autoMotif({ label: "Surchemise à carreaux" })).toBe("SURCHEMISE");
    expect(autoMotif({ subCategory: "Surchemise", label: "Chemise ml" })).toBe("SURCHEMISE");
  });
  it("la couleur passe avant le libellé (même modèle uni et rayé)", () => {
    expect(autoMotif({ label: "Chemise oxford unie", colorLabel: "Bleu rayé" })).toBe("RAYURES");
    expect(autoMotif({ label: "Chemise oxford unie", colorLabel: "Bleu ciel" })).toBe("UNI");
  });
  it("carreaux avant rayures dans un même texte", () => {
    expect(autoMotif({ label: "Chemise carreaux à fines rayures" })).toBe("CARREAUX");
  });
  it("ne se laisse pas piéger par des mots proches", () => {
    expect(autoMotif({ label: "Chemise ml voile" })).toBe(TO_CLASSIFY);
    expect(autoMotif({ label: "Chemise unicolore" })).toBe(TO_CLASSIFY);
  });
});

describe("variationKey", () => {
  it("prend l'id TIO, sinon référence + couleur", () => {
    expect(variationKey("3119_53", "R", "001")).toBe("3119_53");
    expect(variationKey(null, "R", "001")).toBe("REF:R|001");
  });
});

describe("buildChemisesAnalysis", () => {
  const data: VariationInput[] = [
    // Rayures : 1 modèle, 2 coloris proposés, 1 commandé et produit.
    v({ key: "1_1", reference: "A", label: "Chemise rayée", colorCode: "001" }),
    v({ key: "1_1", inCatalog: false, clientPieces: 30 }), // commandes clients (même clé)
    v({ key: "1_1", inCatalog: false, factoryPieces: 40 }), // commande fournisseur
    v({ key: "1_2", reference: "A", label: "Chemise rayée", colorCode: "002", removedFromCatalog: true }),
    // Uni : proposé, jamais produit.
    v({ key: "2_1", reference: "B", label: "Chemise unie", clientPieces: 0 }),
    // Uni produit hors catalogue.
    v({ key: "REF:C|003", reference: "C", label: "Chemise unie", inCatalog: false, factoryPieces: 20 }),
    // Non reconnu.
    v({ key: "3_1", reference: "D", label: "Chemise ml voile" }),
    // Pas une chemise : ignoré.
    v({ key: "9_1", reference: "P", label: "Pull col rond", category: "Pull", factoryPieces: 100 }),
  ];

  it("compte modèles et coloris par motif", () => {
    const { rows, total, details } = buildChemisesAnalysis(data, new Map());
    const ray = rows.find((r) => r.motif === "RAYURES")!;
    expect(ray).toMatchObject({ proposedRefs: 1, proposedColors: 2, orderedColors: 1, producedRefs: 1, producedColors: 1, productionRate: 50, clientPieces: 30, factoryPieces: 40, piecesRatio: 75 });
    const uni = rows.find((r) => r.motif === "UNI")!;
    expect(uni).toMatchObject({ proposedColors: 1, producedColors: 0, producedOutsideCatalogColors: 1, productionRate: 0, factoryPieces: 20 });
    expect(rows.find((r) => r.motif === TO_CLASSIFY)!.proposedColors).toBe(1);
    expect(total).toMatchObject({ proposedRefs: 3, proposedColors: 4, producedColors: 1, factoryPieces: 60 });
    expect(details.some((d) => d.reference === "P")).toBe(false);
    // Les motifs sans aucune chemise restent affichés (à 0) pour garder le tableau complet.
    expect(rows.find((r) => r.motif === "SURCHEMISE")!.proposedColors).toBe(0);
  });

  it("garde « retiré » seulement si retiré partout", () => {
    const { details } = buildChemisesAnalysis(
      [v({ key: "1_1", removedFromCatalog: true }), v({ key: "1_1", removedFromCatalog: false })],
      new Map()
    );
    expect(details[0].removedFromCatalog).toBe(false);
  });

  it("la correction manuelle l'emporte, et « Pas une chemise » sort des comptes", () => {
    const { rows, total, details } = buildChemisesAnalysis(
      data,
      new Map([
        ["3_1", "MICRO_MOTIF"],
        ["2_1", EXCLUDED],
        ["9_1", "UNI"], // un pull classé à la main entre dans l'analyse
        ["1_2", "n'importe quoi"], // valeur inconnue : ignorée
      ])
    );
    expect(rows.find((r) => r.motif === "MICRO_MOTIF")!.proposedColors).toBe(1);
    expect(rows.some((r) => r.motif === TO_CLASSIFY)).toBe(false);
    expect(details.find((d) => d.key === "2_1")!.motif).toBe(EXCLUDED);
    expect(details.find((d) => d.key === "1_2")).toMatchObject({ motif: "RAYURES", manual: false });
    expect(total.proposedColors).toBe(4); // 4 − B exclu + pull (proposé)
    expect(details.find((d) => d.key === "3_1")).toMatchObject({ manual: true, auto: TO_CLASSIFY });
  });
});
