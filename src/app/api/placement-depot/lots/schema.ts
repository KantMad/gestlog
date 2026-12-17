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
    /** Réassort rangé avec le stock d'autres lots (choix, explications, déplacements). */
    reassort: z
      .object({
        choices: z.record(z.string().max(130), z.enum(["decaler", "deplacer"])),
        groups: z
          .array(
            z.object({
              key: z.string().max(130),
              reference: z.string().max(100),
              colorCode: z.string().max(20),
              existing: z.number().int(),
              added: z.number().int(),
              shiftMoves: z.number().int().nullable(),
              relocateMoves: z.number().int().nullable(),
              strategy: z.enum(["decaler", "deplacer"]).nullable(),
              where: z.string().max(40),
              note: z.string().max(400),
            })
          )
          .max(500),
        moves: z
          .array(
            z.object({
              lotId: z.string().max(50),
              fileName: z.string().max(300).nullable().optional(),
              box: BoxNumber,
              reference: z.string().max(100),
              colorCode: z.string().max(20),
              sizes: z.array(z.string().max(20)).max(30),
              from: Slot,
              to: Slot,
            })
          )
          .max(2000),
        applied: z.boolean(),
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
          shifted: z.array(BoxNumber).max(2000).optional(),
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
