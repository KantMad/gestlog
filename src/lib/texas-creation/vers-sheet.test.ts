import { describe, expect, it } from "vitest";
import { parseCollection } from "./collection";
import type { TexasRow } from "./controle";
import { DEFAULT_TARIFS, type TexasLine } from "./deduction";
import { clipboardText, sheetProductRows, versSheet } from "./vers-sheet";

const HEADER = [null, " Références MCS", "désignation TEXAS", "COULEURS MCS", "NBRE REF/CO", "contexture", "TAILLES", "poids en GR", "Fournisseurs", "Saisie TEXAS",
  "PAHT dollars FOB", "PAHT € FOB/CIF/DDU", "PAHT RENDU", "prix whosale détaillant", "PVTTC détaillant", "PAHT whosale EU", "PVTTC  conseillé EU",
  "Description produits FR", "Description produits ANG", "Care label"];
const COL = "Coloris spécifique (Code1-Libellé1 §§ Code2-Libellé2 §§ ...)";
const row = (code: string, tarif: string, p: string[], over: TexasRow = {}): TexasRow => ({
  "Code saison": "W27", "Code produit": code, "Libellé 1": "Pull col rond", "Gamme de taille": "HAU", "Taille début": "1", "Taille fin": "3",
  "Code famille stat": "KNI", "Code composition": "00056", Poids: "0.25", "Code fournisseur": "ARE", "Tarif-Saison tarif": tarif,
  "Prix 1ère taille": p[0], "Prix 2ème taille": p[1], "Prix 3ème taille": p[2], [COL]: "752-Bleu marine§§213-Chocolat§§", ...over,
});
const ok = (value: string) => ({ value, status: "ok" });
const known = {
  type: "PULL", source: { category: "Knitwear", supplier: "ARETEX", composition: "" },
  fields: { famStat: ok("KNI"), fournisseur: ok("ARE"), composition: ok("") },
  colors: [{ raw: "Marine 752", code: "752", label: "Bleu marine", status: "ok" }],
} as unknown as TexasLine;
const base = {
  header: HEADER, sheetBrand: "MCS" as const, season: "W27", lines: [known], tarifs: DEFAULT_TARIFS,
  lists: {
    GTAILLE: [{ code: "HAU", label: "Hauts", sizes: ["S", "M", "L"] }], COMPOSIT: [{ code: "00056", label: "100% laine" }],
    COLORIS: [{ code: "213", label: "Chocolat" }],
  },
};

describe("Texas → lignes de la sheet", () => {
  const items = versSheet({
    ...base,
    codes: ["TMPULL_W050", "TMPULL_W051"],
    products: [
      row("TMPULL_W050", "000-W27", ["36.33", "36.33", "36.33"]), row("TMPULL_W050", "001-W27", ["109", "109", "109"]), row("TMPULL_W050", "ACH-W27", ["20", "20", "23.5"]),
      row("TMPULL_W051", "ACH-W27", ["12", "12", "12"]), row("TMPULL_W051", "ACD-W27", ["12", "12", "12"]),
    ],
    descriptions: [{ "Code Produit": "W27TMPULL_W050", "Code Langue": "FRA", Description: '"Pull en laine\nCol ""rond"""' }],
  });

  it("relu par GestLog, le collage redonne les produits Texas", () => {
    const rows = sheetProductRows(items);
    expect(rows.every((r) => r.length === HEADER.length)).toBe(true);
    const [a, b, ...rest] = parseCollection([HEADER, ...rows]);
    expect(rest).toEqual([]);
    expect(a).toMatchObject({
      category: "Knitwear", reference: "TMPULL_W050", designation: "Pull col rond", colors: ["Marine 752", "Chocolat 213"], composition: "100% laine",
      sizes: "S au L", weightGrams: 250, supplier: "ARETEX", descriptionFr: 'Pull en laine\nCol "rond"',
    });
    expect(a.values).toMatchObject({ "prix whosale detaillant": "36.33", "pvttc detaillant": "109", "paht € fob/cif/ddu": "20" });
    expect(a.sizeRows.map((s) => [s.sizes, s.values["paht € fob/cif/ddu"]])).toEqual([["S au L", "20"], ["L au L", "23.5"]]);
    // Achat identique au tarif en dollars : seulement dans la colonne dollars.
    expect(b.values["paht dollars fob"]).toBe("12");
    expect(b.values["paht € fob/cif/ddu"]).toBeUndefined();
  });

  it("signale ce qui est à compléter", () => {
    expect(items[0].notes).toEqual(["prix d'achat mis dans « PAHT € FOB/CIF/DDU », à vérifier"]);
    expect(items[1].notes).toEqual(["description FR absente"]);
  });

  it("texte à coller : guillemets, retours à la ligne, décimales sans ambiguïté", () => {
    expect(clipboardText([["a", 36.33, 109, ""], ['x\n"y"', "=B2", "", 1]])).toBe('a\t=3633/100\t109\t\n"x\n""y"""\t\'=B2\t\t1');
  });
});
