import { z } from "zod";
import { buildEmpStkLines } from "@/lib/emplacement-stock";

/** Un lot de feuilles lues, tel qu'enregistré (voir modèle StockLocationBatch). */
export const LotBody = z.object({
  depot: z.string().max(20),
  season: z.string().max(10),
  sheets: z
    .array(
      z.object({
        fileName: z.string().max(300),
        rows: z
          .array(
            z.object({
              reference: z.string().max(100),
              colorCode: z.string().max(20),
              locations: z.array(z.string().max(50)).max(30),
            })
          )
          .max(500),
      })
    )
    .max(200),
});

export type LotInput = z.infer<typeof LotBody>;

export const lotCounts = (d: LotInput) => ({
  sheetCount: d.sheets.length,
  lineCount: buildEmpStkLines(
    d.sheets.flatMap((s) => s.rows),
    { depot: d.depot, season: d.season }
  ).length,
});
