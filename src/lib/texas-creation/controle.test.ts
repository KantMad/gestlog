import { describe, expect, it } from "vitest";
import { controle, controleSheets, colorCodes, exportKind, exportRows } from "./controle";
import type { TexasLine } from "./deduction";

const f = (value: string, status: "ok" | "guess" | "missing" = "ok") => ({ value, status });
function line(code: string, over: Partial<Record<string, ReturnType<typeof f>>> = {}): TexasLine {
  return {
    key: `2:${code}`,
    source: {} as TexasLine["source"],
    type: "PULL",
    fields: {
      code: f(code), libelle: f("Pull col rond"), famStat: f("KNI"), sFamStat: f("PUL"), famCpta: f("028"),
      ncee: f("029"), gamme: f("HAU"), tailleDebut: f("1"), tailleFin: f("3"), composition: f("00056"),
      fournisseur: f("ARETEX"), origine: f("IT"), poids: f("0.25"), ...over,
    },
    colors: [{ raw: "Marine 752", code: "752", label: "Bleu marine", status: "ok" }],
    prices: [
      { tarif: "000", value: "36.33", status: "ok" },
      { tarif: "ACH", value: "20", status: "ok", bySize: ["20", "20", "23"], split: "S–M 20 · L 23" },
    ],
    descriptionFr: "Pull en laine.\nCol rond.",
    descriptionEn: "",
    existsIn: [],
    status: "ok",
  };
}

const H = ["Code saison", "Code produit", "Libellé 1", "Libellé 2", "Code marque", "Gamme de taille", "Taille début", "Taille fin",
  "Code famille compta", "Code famille stat", "Code sous famille stat", "Code composition", "Code interne NCEE", "Code origine",
  "Poids", "Code fournisseur", "Tarif-Saison tarif", "Prix 1ère taille", "Prix 2ème taille", "Prix 3ème taille",
  "Coloris spécifique (Code1-Libellé1 §§ Code2-Libellé2 §§ ...)"];
const tex = (code: string, tarif: string, p: string[], o: Partial<Record<string, string>> = {}) => {
  const base: Record<string, string> = {
    "Code saison": "W27", "Code produit": code, "Libellé 1": "Pull col rond", "Libellé 2": "W27", "Code marque": "000",
    "Gamme de taille": "HAU", "Taille début": "1", "Taille fin": "3", "Code famille compta": "028", "Code famille stat": "KNI",
    "Code sous famille stat": "PUL", "Code composition": "00056", "Code interne NCEE": "029", "Code origine": "IT", "Poids": "0.25",
    "Code fournisseur": "ARETEX", "Tarif-Saison tarif": tarif, "Prix 1ère taille": p[0], "Prix 2ème taille": p[1], "Prix 3ème taille": p[2],
    "Coloris spécifique (Code1-Libellé1 §§ Code2-Libellé2 §§ ...)": "752-Bleu marine§§", ...o,
  };
  return H.map((h) => base[h] ?? " ");
};

describe("contrôle Texas après import", () => {
  it("reconnaît les exports et lit les couleurs", () => {
    expect(exportKind([H])).toBe("PRODUITS");
    expect(exportKind([["Code Produit", "Code Langue", "Description"]])).toBe("DESCRIPTIONS");
    expect(colorCodes("001-Blanc§§752-Bleu marine§§")).toEqual(["001", "752"]);
  });

  it("produit conforme : aucune remarque", () => {
    const products = exportRows([H, tex("TMPULL_W001", "000-W27", ["36.33", "36.33", "36.33"]), tex("TMPULL_W001", "ACH-W27", ["20", "20", "23"])]);
    const r = controle({ lines: [line("TMPULL_W001")], season: "W27", collection: "W27", brand: "000", products });
    expect(r.findings).toEqual([]);
    expect([r.checked, r.found, r.clean, r.texasCount, r.hasPrices]).toEqual([1, 1, 1, 1, true]);
  });

  it("signale absents, écarts, vides, couleurs, prix, en trop et descriptions", () => {
    const products = exportRows([
      H,
      tex("TMPULL_W001", "000-W27", ["36.33", "36.33", "30"], { "Code famille stat": "CHE", "Code interne NCEE": "000", "Code origine": " ", "Coloris spécifique (Code1-Libellé1 §§ Code2-Libellé2 §§ ...)": "752-Bleu marine§§213-Chocolat§§" }),
      tex("TMAUTRE_W009", "000-W27", ["10", "10", "10"]),
      tex("TMAUTRE_W009", "ACH-W27", ["5", "5", "5"]),
    ]);
    const descriptions = exportRows([["Code Produit", "Code Langue", "Description"], ["W27TMPULL_W001", "FRA", '"Pull en laine.\nCol V."']]);
    const r = controle({
      lines: [line("TMPULL_W001", { composition: f("", "missing") }), line("TMPARK_C001")],
      season: "W27", collection: "W27", brand: "000", products, descriptions,
    });
    const got = r.findings.map((x) => [x.code, x.level, x.what]);
    expect(got).toEqual(expect.arrayContaining([
      ["TMPARK_C001", "produit", "Produit"],
      ["TMPULL_W001", "absent", "Prix manquant : ACH"],
      ["TMPULL_W001", "ecart", "Famille stat"],
      ["TMPULL_W001", "ecart", "Couleurs"],
      ["TMPULL_W001", "ecart", "Prix 000"],
      ["TMPULL_W001", "ecart", "Description FR"],
      ["TMPULL_W001", "vide", "Code douane (NCEE)"],
      ["TMPULL_W001", "vide", "Origine"],
      ["TMAUTRE_W009", "info", "Produit"],
    ]));
    // Composition inconnue de GestLog mais remplie dans Texas : pas d'écart.
    expect(got.some(([, , w]) => w === "Composition")).toBe(false);
    expect(r.findings.find((x) => x.what === "Prix 000")?.texas).toBe("30 au lieu de 36.33 (taille 3)");
    expect(r.findings[0].level).toBe("produit");
    expect(controleSheets(r).map((s) => s.name)).toEqual(["Produits absents", "Par produit", "Détail"]);
    const [missing, byProduct] = controleSheets(r);
    expect(missing.rows.slice(1).map((x) => x[0])).toEqual(["TMPARK_C001"]);
    expect(byProduct.rows.slice(1).map((x) => x[0])).toEqual(["TMPULL_W001", "TMAUTRE_W009"]);
  });

  it("tarif absent de tout l'export : dit une fois, pas signalé manquant sur chaque produit", () => {
    const products = exportRows([H, tex("TMPULL_W001", "000-W27", ["36.33", "36.33", "36.33"])]);
    const r = controle({ lines: [line("TMPULL_W001")], season: "W27", collection: "W27", brand: "000", products });
    expect(r.findings).toEqual([]);
    expect([r.exportTarifs, r.uncheckedTarifs]).toEqual([["000"], ["ACH"]]);
  });

  it("produit barré dans la sheet : hors comparaison, même présent dans Texas", () => {
    const products = exportRows([H, tex("TMPULL_C001", "000-W27", ["10", "10", "10"]), tex("TMAUTRE_W009", "000-W27", ["10", "10", "10"])]);
    const r = controle({ lines: [], season: "W27", collection: "W27", brand: "000", struck: ["TMPULL_ C001"], products });
    expect(r.findings.map((x) => x.code)).toEqual(["TMAUTRE_W009"]);
    expect([r.struckInTexas, r.texasCount]).toEqual([["TMPULL_C001"], 1]);
  });

  it("TDH : saison TDH, collection en libellé 2 ; un produit d'une autre saison est une information", () => {
    const products = exportRows([H, tex("THTPULL_901", "", ["", "", ""], { "Code saison": "TDH", "Libellé 2": "W26", "Code marque": "W26" }), tex("THTPULL_902", "", ["", "", ""])]);
    const r = controle({ lines: [line("THTPULL_901"), line("THTPULL_902")], season: "TDH", collection: "W27", brand: "W27", products });
    expect(r.hasPrices).toBe(false);
    expect(r.findings.filter((x) => x.code === "THTPULL_901").map((x) => [x.what, x.texas])).toEqual([["Libellé 2 (collection)", "W26"], ["Marque", "W26"]]);
    expect(r.findings.find((x) => x.code === "THTPULL_902")).toMatchObject({ level: "info", texas: "saison W27" });
  });
});
