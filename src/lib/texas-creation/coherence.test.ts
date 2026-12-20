import { describe, expect, it } from "vitest";
import { coherence, coherenceBase, coherenceSheet, titleWords } from "./coherence";
import type { TexasLine } from "./deduction";

const f = (value: string) => ({ value, status: "ok" as const });
let row = 2;
function line(code: string, title: string, o: { fam?: string; sfam?: string; sizes?: [string, string, string]; poids?: string; compo?: string; prices?: Record<string, string> } = {}): TexasLine {
  const [g, d, e] = o.sizes ?? ["HAU", "1", "7"];
  return {
    key: `${row}:${code}`,
    source: { row: row++, designation: title, composition: o.compo ?? "", sizes: "S au 4XL" } as TexasLine["source"],
    type: code.slice(2, 6),
    fields: {
      code: f(code), libelle: f(title), famStat: f(o.fam ?? "KNI"), sFamStat: f(o.sfam ?? "PUL"), famCpta: f("028"),
      ncee: f("029"), gamme: f(g), tailleDebut: f(d), tailleFin: f(e), composition: f(""), fournisseur: f("X"),
      origine: f("IT"), poids: f(o.poids ?? "0.4"),
    },
    colors: [],
    prices: Object.entries(o.prices ?? {}).map(([tarif, value]) => ({ tarif, value, status: "ok" as const })),
    descriptionFr: "", descriptionEn: "", existsIn: [], status: "ok",
  };
}
const art = (code: string, label: string, fam: string, sfam: string, g = "HAU", d = "1", e = "7", poids = "0.4") => ({
  season: "W26", code, label,
  fields: { "Code famille stat": fam, "Code sous famille stat": sfam, "Gamme de taille": g, "Taille début": d, "Taille fin": e, Poids: poids },
});
const lists = { GTAILLE: [{ code: "HAU", label: "Hauts", sizes: ["S", "M", "L", "XL", "2XL", "3XL", "4XL"] }] };
const base = coherenceBase([
  ...Array.from({ length: 8 }, (_, i) => art(`TMPULL_W10${i}`, "Pull lambswool col rond", "KNI", "PUL")),
  ...Array.from({ length: 6 }, (_, i) => art(`TMCHML_W10${i}`, "Chemise oxford", "CHE", "CML")),
]);

describe("incohérences", () => {
  it("mots du titre", () => {
    expect(titleWords("Pull lambswool col rond")).toEqual(["pull", "lambswool", "rond"]);
  });

  it("produit conforme aux habitudes : rien à signaler", () => {
    expect(coherence({ lines: [line("TMPULL_W001", "Pull lambswool col V", { compo: "80% laine 20% polyamide" })], base, lists })).toEqual([]);
  });

  it("pull rangé en chemise, tailles et poids inhabituels, matière absente", () => {
    const r = coherence({
      lines: [
        line("TMCHML_W002", "Pull lambswool col roulé", { fam: "CHE", sfam: "CML" }),
        line("TMPULL_W003", "Pull lambswool col V", { sizes: ["HAU", "1", "6"], poids: "4", compo: "100% coton" }),
      ],
      base,
      lists,
    });
    expect(r.map((x) => [x.code, x.topic, x.source, x.value, x.usual])).toEqual([
      ["TMCHML_W002", "categorie", "Texas", "CHE/CML", "KNI"],
      ["TMPULL_W003", "tailles", "Texas", "S au 3XL", "S au 4XL"],
      ["TMPULL_W003", "poids", "Texas", "4 kg", "≈ 0.4 kg"],
      ["TMPULL_W003", "matiere", "Sheet", "100% coton", "avec laine"],
    ]);
    expect(r[0].why).toContain("8 des 8 produits");
  });

  it("au sein de la sheet : tailles d'un type et coefficients de prix", () => {
    const p = (ws: string, pvc: string, ach = "20") => ({ "000": ws, "001": pvc, ACH: ach });
    const lines = [
      line("TMGILE_W001", "Gilet zippé", { sizes: ["HAU", "1", "7"], prices: p("40", "120") }),
      line("TMGILE_W002", "Gilet zippé", { sizes: ["HAU", "1", "7"], prices: p("50", "150") }),
      line("TMGILE_W003", "Gilet zippé", { sizes: ["HAU", "1", "5"], prices: p("30", "90") }),
      line("TMGILE_W004", "Gilet zippé", { prices: p("33", "99", "0.5") }),
      line("TMGILE_W005", "Gilet zippé", { prices: p("40", "90") }),
    ];
    const r = coherence({ lines, base, lists });
    expect(r.map((x) => [x.code, x.topic, x.source])).toEqual([
      ["TMGILE_W003", "tailles", "Sheet"],
      ["TMGILE_W004", "prix", "Sheet"],
      ["TMGILE_W005", "prix", "Sheet"],
    ]);
    expect(r[1].value).toBe("33 / 0.5 = coef. 66.00");
    expect(r[2].value).toBe("90 / 40 = coef. 2.25");
    expect(coherenceSheet(r)).toHaveLength(4);
  });
});
