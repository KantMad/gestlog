import { z } from "zod";

// Un import de packing list avec son placement (voir modèle PlacementBatch).

const Slot = z.object({
  row: z.string().regex(/^([A-Z])\1?$/),
  shelf: z.number().int().min(1).max(999),
  position: z.enum(["G", "M", "D"]),
  level: z.union([z.literal(1), z.literal(2), z.null()]),
});

// Numéro de colis : positif pour la packing list, négatif pour un ancien carton (stock restant).
const BoxNumber = z.number().int().refine((n) => n !== 0, "Numéro de colis 0 interdit");

const Carton = z.object({
  box: BoxNumber,
  reference: z.string().max(100),
  colorCode: z.string().max(20),
  sizes: z.array(z.string().max(20)).max(30),
  quantities: z.record(z.string().max(20), z.number()),
  pieces: z.number(),
  heightCm: z.number().nullable(),
  stock: z.boolean().optional(),
});

export const LotBody = z.object({
  fileName: z.string().max(300),
  depot: z.string().max(20),
  season: z.string().max(10),
  start: z.string().max(20),
  nextFree: z.string().max(20).nullable(),
  holeCount: z.number().int().min(0),
  data: z.object({
    heightCm: z.union([z.literal(40), z.literal(20)]),
    maxHolesPerColumn: z.number().int().min(0).max(15),
    texasJoined: z.boolean(),
    cartons: z.array(Carton).max(2000),
    excluded: z
      .array(
        z.object({
          box: z.number().int(),
          reason: z.string().max(200),
          lines: z
            .array(
              z.object({
                reference: z.string().max(100),
                colorCode: z.string().max(20),
                pieces: z.number(),
                quantities: z.record(z.string().max(20), z.number()).optional(),
              })
            )
            .max(50),
        })
      )
      .max(500),
    /** Ce que la packing list annonce (contrôle colis et pièces) ; absent des lots anciens. */
    control: z
      .object({
        declaredCartons: z.number().nullable(),
        declaredPieces: z.number().nullable(),
        countedPieces: z.number(),
        qtyMismatches: z
          .array(z.object({ box: z.number(), reference: z.string().max(100), colorCode: z.string().max(20), qty: z.number(), counted: z.number() }))
          .max(2000),
        recap: z
          .array(z.object({ reference: z.string().max(100), colorCode: z.string().max(20), quantities: z.record(z.string().max(20), z.number()) }))
          .max(2000)
          .nullable(),
      })
      .nullable()
      .optional(),
    placements: z
      .array(
        z.object({
          box: BoxNumber,
          reference: z.string().max(100),
          colorCode: z.string().max(20),
          sizes: z.array(z.string().max(20)).max(30),
          pieces: z.number(),
          slot: Slot,
          stock: z.boolean().optional(),
        })
      )
      .max(2000),
  }),
});

export type LotInput = z.infer<typeof LotBody>;

export const lotCounts = (d: LotInput) => ({
  cartonCount: d.data.cartons.filter((c) => !c.stock).length,
  placedCount: d.data.placements.length,
});
