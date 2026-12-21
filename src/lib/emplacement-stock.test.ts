import { describe, it, expect } from "vitest";
import { EMPSTK_HEADER, buildEmpStkLines, cleanCode, cleanColor, isTexasSeason, toEmpStkCsv } from "./emplacement-stock";

const opts = { depot: "000", season: "W26" };

describe("emplacement-stock", () => {
  it("une ligne par emplacement, saison collée au code produit", () => {
    const lines = buildEmpStkLines([{ reference: "OMPOMC_C888", colorCode: "006", locations: ["AA 17"] }], opts);
    expect(toEmpStkCsv(lines)).toBe(`${EMPSTK_HEADER}\r\n000;W26OMPOMC_C888;006;AA17\r\n`);
  });

  it("ignore les lignes sans emplacement et garde plusieurs emplacements", () => {
    const lines = buildEmpStkLines(
      [
        { reference: "OMPOMC_C448", colorCode: "752", locations: [] },
        { reference: "OMSHCH_C001", colorCode: "006", locations: ["B29", " ", "bb 04"] },
      ],
      opts
    );
    expect(lines.map((l) => l.location)).toEqual(["B29", "BB04"]);
  });

  it("retire les doublons exacts", () => {
    const row = { reference: "OMPT5P_C002", colorCode: "303", locations: ["B26"] };
    expect(buildEmpStkLines([row, row], opts)).toHaveLength(1);
  });

  it("met le coloris sur 3 chiffres", () => {
    expect(cleanColor("6")).toBe("006");
    expect(cleanColor("752")).toBe("752");
  });

  it("nettoie les codes", () => {
    expect(cleanCode(" ompomc_c888 ")).toBe("OMPOMC_C888");
    expect(cleanCode("B-28")).toBe("B28");
  });

  it("fichier vide sans lignes", () => {
    expect(toEmpStkCsv([])).toBe(`${EMPSTK_HEADER}\r\n`);
  });

  it("reconnaît une saison Texas", () => {
    expect(isTexasSeason("w26")).toBe(true);
    expect(isTexasSeason("000")).toBe(true);
    expect(isTexasSeason("TDH")).toBe(true);
    expect(isTexasSeason("2026")).toBe(false);
    expect(buildEmpStkLines([{ reference: "OMSHCH_C001", colorCode: "006", locations: ["B29"] }], { depot: "000", season: "000" })[0].product).toBe("000OMSHCH_C001");
  });
});
