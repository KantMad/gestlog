import { describe, expect, it } from "vitest";
import { buildIndex, normalize, parseQuery, search, stem } from "./aide-recherche";
import { searchHelp } from "./aide-recherche-fiches";

describe("moteur", () => {
  it("normalise et réduit les mots à leur racine", () => {
    expect(normalize("Où sont les CHEMISES fabriquées ?")).toBe("ou sont les chemises fabriquees");
    expect(stem("fabriquees")).toBe("fabriqu");
    expect(stem("chemises")).toBe("chemis");
    expect(stem("bl")).toBe("bl");
  });

  it("écarte les petits mots d'une phrase et ajoute les synonymes", () => {
    const t = parseQuery("où je vois les chemises fabriquées ?");
    expect(t.map((x) => x.word)).toEqual(["chemises", "fabriquees"]);
    expect(t[1].stems).toContain("usin");
  });

  it("garde les petits mots si la recherche n'a que ça", () => {
    expect(parseQuery("où").map((x) => x.word)).toEqual(["ou"]);
  });

  it("classe le titre avant le texte, et n'exige pas tous les mots", () => {
    const idx = buildIndex([
      { item: "A", title: "Livraisons", where: "", keywords: "", body: "les chemises" },
      { item: "B", title: "Chemises", where: "", keywords: "", body: "" },
      { item: "C", title: "Pulls", where: "", keywords: "", body: "" },
    ]);
    expect(search(idx, "chemise").map((r) => r.item)).toEqual(["B", "A"]);
    // 2 mots, un seul trouvé : la moitié suffit.
    expect(search(idx, "chemise bleue").map((r) => r.item)).toEqual(["B", "A"]);
    expect(search(idx, "")).toEqual([]);
  });

  it("trouve par synonyme", () => {
    const idx = buildIndex([{ item: "R", title: "Réceptions", where: "", keywords: "", body: "" }]);
    expect(search(idx, "arrivage").map((r) => r.item)).toEqual(["R"]);
  });
});

// Phrases réelles : la 1re réponse doit mener au bon écran. À enrichir quand une recherche
// de l'équipe ne trouve pas.
describe("centre d'aide : des phrases trouvent le bon écran", () => {
  const first = (q: string) => searchHelp(q, 3).map((r) => r.item.article.screen);
  it.each([
    ["où je vois les chemises fabriquées", "/analyse-offre"],
    ["combien de modèles montrés ont été produits", "/analyse-offre"],
    ["je veux renommer les photos", "/photos-etiquettes"],
    ["comment donner accès à un écran à quelqu'un", "/users"],
    ["où je trouve les ruptures de stock du site", "/ruptures"],
    ["créer les produits dans texas", "/texas-creation"],
    ["importer une réception", "/import"],
    ["chercher un code barre", "/recherche-ean"],
  ])("« %s » → %s", (q, screen) => {
    expect(first(q)).toContain(screen);
  });
});
