import { z } from "zod";

export const createSeasonSchema = z.object({
  name: z.string().min(1, "Le nom est requis"),
  year: z.number().int().min(2020).max(2050),
  type: z.enum(["AH", "PE"]),
});

export const createClientSchema = z.object({
  code: z.string().min(1, "Le code est requis"),
  name: z.string().min(1, "Le nom est requis"),
  email: z.string().email("Email invalide").optional().or(z.literal("")),
});

export const updateClientSeasonSchema = z.object({
  ranking: z.number().int().min(1).optional(),
  maxReductionOrder: z.number().min(0).max(100).optional(),
  maxReductionLine: z.number().min(0).max(100).optional(),
  minDeliveryThreshold: z.number().int().min(0).optional(),
  rotationScore: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});

// Réglages GLOBAUX d'une boutique (toutes saisons confondues).
export const updateClientSchema = z.object({
  // Tailles exclues du surplus (libellés de tailles : "4XL", "31"…).
  surplusExcludedSizes: z.array(z.string().min(1).max(10)).max(40).optional(),
});

export const createSupplierSchema = z.object({
  code: z.string().min(1, "Le code est requis"),
  name: z.string().min(1, "Le nom est requis"),
});

export const updateDeliveryStatusSchema = z.object({
  status: z.enum(["PLANIFIEE", "EN_PREPARATION", "ENVOYEE_DEPOT", "VALIDEE_DEPOT", "EXPEDIEE"]),
});

export const updateDeliveryDetailsSchema = z.object({
  status: z.enum(["PLANIFIEE", "EN_PREPARATION", "ENVOYEE_DEPOT", "VALIDEE_DEPOT", "EXPEDIEE"]).optional(),
  nbColis: z.number().int().min(0).optional().nullable(),
  nbPieces: z.number().int().min(0).optional().nullable(),
  blNumber: z.string().optional().nullable(),
  carrier: z.string().optional().nullable(),
  depotStatus: z.enum(["EN_ATTENTE", "RECU", "VALIDE", "ANOMALIE"]).optional().nullable(),
  comment: z.string().optional().nullable(),
  shipmentGroupId: z.string().optional().nullable(),
});

export const createShipmentGroupSchema = z.object({
  name: z.string().min(1, "Le nom est requis"),
  carrier: z.string().optional(),
  deliveryIds: z.array(z.string()).optional(),
});

export const allocationSimulateSchema = z.object({
  seasonId: z.string().min(1),
  catalogId: z.string().optional(),
  supplierOrderId: z.string().optional(),
  productIds: z.array(z.string()).optional(),
  clientIds: z.array(z.string()).optional(),
  supplierIds: z.array(z.string()).optional(),
  productReferences: z.array(z.string()).optional(),
  // Reprise : produits explicitement AJOUTÉS par l'utilisateur (reçus après la répartition) —
  // répartis normalement et fusionnés au fichier repris (cf. sélecteur « + Ajouter un produit reçu »).
  addProductIds: z.array(z.string()).optional(),
  // Reprise : session d'origine à EXCLURE du stock déjà consommé (sinon elle se
  // déduirait elle-même et le stock qu'elle a réparti paraîtrait indisponible).
  excludeSessionId: z.string().optional(),
  orderType: z.enum(["COMMANDE", "VSS", "ALL"]).optional(), // default COMMANDE
  // Base PRODUCTION : on répartit sur le fichier des quantités produites (ProductionForecast)
  // au lieu des réceptions. Rien n'est consommé, la répartition sera PREVISIONNEL.
  productionForecastId: z.string().optional(),
  // Base RÉCEPTION en REPRISE d'une répartition PRODUCTION (session PREVISIONNEL) : son
  // travail est rejoué produit par produit, ajusté au reçu réel.
  fromProductionSessionId: z.string().optional(),
  // Produits que l'utilisateur ne veut PAS reprendre de la prod → recalculés normalement.
  productionTakeoverExcludedIds: z.array(z.string()).max(5000).optional(),
  // Reprise d'une répartition depuis son fichier EAN : si présent, l'alloué VIENT DU
  // FICHIER (aucun recalcul) et le reste de la réponse est construit normalement.
  // Borné à 50 000 lignes (le plus gros export observé : ~1 500).
  importedAllocation: z
    .array(
      z.object({
        clientCode: z.string().min(1),
        reference: z.string().min(1),
        color: z.string(),
        size: z.string().min(1),
        qty: z.number().int().min(0),
      })
    )
    .max(50000)
    .optional(),
});

// Prélèvement « shipment sample » : pièces retirées du disponible à la répartition.
// quantity = 0 → suppression du prélèvement (les pièces redeviennent disponibles).
export const createSampleSchema = z.object({
  supplierReceptionId: z.string().min(1),
  productId: z.string().min(1),
  size: z.string().min(1).max(10),
  quantity: z.number().int().min(0).max(100000),
  notes: z.string().max(500).optional(),
});

// Saisie EN LOT des prélèvements (une grille couleur × taille = des dizaines de cellules).
// quantity 0 → suppression du prélèvement correspondant.
export const bulkSamplesSchema = z.object({
  // Peut être vide : on peut vouloir UNIQUEMENT retirer des pièces à des boutiques
  // (depuis le détail de répartition), sans toucher aux prélèvements.
  items: z.array(createSampleSchema).max(2000).default([]),
  // Retraits décidés par l'utilisateur sur une répartition DÉJÀ VALIDÉE (cf.
  // /api/samples/impact) : quelles pièces enlever, chez quelle boutique, sur quelle taille.
  removals: z
    .array(
      z.object({
        lineId: z.string().min(1),
        size: z.string().min(1).max(10),
        quantity: z.number().int().min(1).max(100000),
      })
    )
    .max(2000)
    .optional(),
})
  .refine((v) => v.items.length > 0 || (v.removals?.length ?? 0) > 0, {
    message: "Rien à enregistrer : ni prélèvement, ni retrait.",
  });

// Mouvement « mettre de côté » depuis le détail de répartition : chaque pick prend des
// pièces attribuées à une boutique (lineId) sur une taille, et les rattache à la réception
// d'où elles proviennent (supplierReceptionId) → allocation réduite ET échantillon créé.
export const pullSamplesSchema = z.object({
  picks: z
    .array(
      z.object({
        lineId: z.string().min(1),
        supplierReceptionId: z.string().min(1),
        size: z.string().min(1).max(10),
        quantity: z.number().int().min(1).max(100000),
      })
    )
    .min(1)
    .max(2000),
});

export const allocationAdjustSchema = z.object({
  lineId: z.string().min(1),
  newAllocatedBySize: z.record(z.string(), z.number().int().min(0)),
});

// Import du fichier des QUANTITÉS PRODUITES (lu côté écran, cf. lib/allocation/production).
export const productionForecastImportSchema = z.object({
  seasonId: z.string().min(1),
  name: z.string().min(1).max(200),
  lines: z
    .array(
      z.object({
        reference: z.string().min(1).max(100),
        color: z.string().max(50),
        quantities: z.record(z.string().max(20), z.number().int().min(0).max(1000000)),
      })
    )
    .min(1)
    .max(20000),
});
