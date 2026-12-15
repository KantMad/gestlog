import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { fillRepartitionWorkbook, repartFileName, texasSeasonCode, REPART_CLIENT_COLORS } from "./repartition-xlsx";

describe("repartFileName", () => {
  it("reprend le modèle « Aretex repart mag W26 »", () => {
    expect(repartFileName("ARETEX", "W26")).toBe("Aretex repart mag W26.xlsx");
  });
  it("sans saison, pas d'espace en trop", () => {
    expect(repartFileName("KESSLY", "")).toBe("Kessly repart mag.xlsx");
  });
  it("retire les caractères interdits dans un nom de fichier", () => {
    expect(repartFileName("A/B", "S27")).toBe("A-b repart mag S27.xlsx");
  });
});

describe("texasSeasonCode", () => {
  it("AH → W, PE → S", () => {
    expect(texasSeasonCode({ year: 2026, type: "AH" })).toBe("W26");
    expect(texasSeasonCode({ year: 2027, type: "PE" })).toBe("S27");
    expect(texasSeasonCode(null)).toBe("");
  });
});

describe("fillRepartitionWorkbook", () => {
  it("colore la ville, une couleur par client", () => {
    const wb = new ExcelJS.Workbook();
    fillRepartitionWorkbook(wb, [
      {
        supplier: "ARETEX",
        sheetName: "ARETEX",
        header: ["Client", "Ville", "Référence", "Coloris", "Fournisseur", "S", "TOTAL"],
        rows: [
          ["C1", "PARIS", "R1", "001", "ARETEX", 1, 1],
          ["C1", "PARIS", "R2", "001", "ARETEX", 2, 2],
          ["C2", "LYON", "R1", "001", "ARETEX", 3, 3],
        ],
      },
    ]);
    const ws = wb.getWorksheet("ARETEX")!;
    const color = (r: number) => (ws.getRow(r).getCell(2).fill as ExcelJS.FillPattern).fgColor?.argb;
    expect(color(2)).toBe(REPART_CLIENT_COLORS[0]);
    expect(color(3)).toBe(REPART_CLIENT_COLORS[0]);
    expect(color(4)).toBe(REPART_CLIENT_COLORS[1]);
  });
});
