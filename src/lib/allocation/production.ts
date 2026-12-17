import { sumQuantities, type SizeQuantities } from "@/lib/utils";
import { checkMinimumThreshold, enforceNoSizeGaps, hasSizeGap } from "./rules";
import type { AllocationDemand, AllocationResultLine, ClientConfig } from "./types";

// ─── RÉPARTITION SUR LA PRODUCTION PRÉVUE ────────────────────────────────────────────────
//
// Deux temps :
//  1. Avant la réception, on importe le fichier des QUANTITÉS PRODUITES (ex. « QUANTITES PROD
//     COUNTRY S27 FORTIUS ») et on répartit dessus. La répartition est enregistrée en
//     PREVISIONNEL : elle ne consomme aucun stock et ne crée aucune livraison.
//  2. À la réception, on crée une NOUVELLE répartition qui REPREND le travail fait sur la
//     prod (ajustements manuels compris), produit par produit. Les écarts prod ↔ réception
//     sont absorbés : pièces en moins reprises aux boutiques les mieux servies, pièces en plus
//     laissées en surplus « à répartir ». La répartition prod n'est jamais modifiée.

// ─── 1. Lecture du fichier de production ────────────────────────────────────────────────

export interface ProductionFileLine {
  reference: string;
  color: string;
  colorLabel: string;
  quantities: SizeQuantities;
}

export interface ParsedProductionFile {
  lines: ProductionFileLine[];
  /** Tailles lues dans l'en-tête, dans l'ordre du fichier. */
  sizes: string[];
  /** Problèmes bloquants (colonnes introuvables, aucune quantité). */
  errors: string[];
}

const norm = (v: unknown) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

// Colonnes descriptives connues : tout le reste, entre elles et « Total », est une taille.
const DESCRIPTIVE = new Set([
  "reference",
  "ref",
  "libelle",
  "libelle 1",
  "libelle 2",
  "designation",
  "categorie",
  "famille",
  "coloris",
  "couleur",
  "code coloris",
  "code couleur",
  "libelle coloris",
  "libelle couleur",
  "fournisseur",
  "saison",
]);

/**
 * Lit le fichier des quantités produites (1re feuille, lue en tableau de lignes).
 * Format attendu (celui du fournisseur) : `Référence | Libellé 1 | Catégorie | Coloris |
 * Libellé coloris | S | M | … | 4XL | Total`. Les colonnes sont repérées PAR NOM (sans accent
 * ni casse) ; les tailles sont les colonnes non descriptives situées avant « Total ».
 */
export function parseProductionSheet(rows: unknown[][]): ParsedProductionFile {
  const errors: string[] = [];
  const headerIdx = rows.findIndex((r) => (r || []).some((c) => norm(c) === "reference" || norm(c) === "ref"));
  if (headerIdx < 0) return { lines: [], sizes: [], errors: ["Colonne « Référence » introuvable"] };
  const header = rows[headerIdx].map((c) => String(c ?? "").trim());
  const h = header.map(norm);

  const iRef = h.findIndex((x) => x === "reference" || x === "ref");
  const iColor = h.findIndex((x) => ["coloris", "couleur", "code coloris", "code couleur"].includes(x));
  const iColorLabel = h.findIndex((x) => x === "libelle coloris" || x === "libelle couleur");
  const iTotal = h.findIndex((x) => x === "total" || x === "total general");
  if (iColor < 0) errors.push("Colonne « Coloris » introuvable");

  const sizeCols: { idx: number; size: string }[] = [];
  const end = iTotal >= 0 ? iTotal : header.length;
  for (let i = 0; i < end; i++) {
    if (!header[i] || DESCRIPTIVE.has(h[i])) continue;
    sizeCols.push({ idx: i, size: header[i].toUpperCase() });
  }
  if (sizeCols.length === 0) errors.push("Aucune colonne de taille trouvée (entre « Libellé coloris » et « Total »)");
  if (errors.length > 0) return { lines: [], sizes: [], errors };

  const lines: ProductionFileLine[] = [];
  for (const r of rows.slice(headerIdx + 1)) {
    if (!r) continue;
    const reference = String(r[iRef] ?? "").trim().toUpperCase();
    if (!reference) continue;
    const colorRaw = r[iColor];
    // Coloris lu comme un nombre par Excel (1 au lieu de « 001 ») → on remet les zéros.
    let color = String(colorRaw ?? "").trim();
    if (/^\d+$/.test(color) && color.length < 3) color = color.padStart(3, "0");
    const quantities: SizeQuantities = {};
    for (const { idx, size } of sizeCols) {
      const v = r[idx];
      const n = typeof v === "number" ? v : parseInt(String(v ?? "").trim() || "0", 10);
      if (Number.isFinite(n) && n > 0) quantities[size] = Math.round(n);
    }
    if (sumQuantities(quantities) === 0) continue;
    lines.push({
      reference,
      color,
      colorLabel: iColorLabel >= 0 ? String(r[iColorLabel] ?? "").trim() : "",
      quantities,
    });
  }
  if (lines.length === 0) errors.push("Aucune quantité exploitable dans le fichier");
  return { lines, sizes: sizeCols.map((c) => c.size), errors };
}

// Équivalences de libellés de taille (le fichier peut écrire XXL là où la base dit 2XL).
const SIZE_ALIASES: Record<string, string[]> = {
  "2XL": ["XXL"],
  XXL: ["2XL"],
  "3XL": ["XXXL"],
  XXXL: ["3XL"],
  "4XL": ["XXXXL"],
  XXXXL: ["4XL"],
  TU: ["T.U", "T.U.", "UNIQUE", "TAILLE UNIQUE"],
};

/** Ramène une taille du fichier à la grille du produit ; null si elle n'y figure pas. */
export function matchSizeToScale(size: string, scale: string[]): string | null {
  const s = size.trim().toUpperCase();
  const upper = scale.map((x) => x.toUpperCase());
  const direct = upper.indexOf(s);
  if (direct >= 0) return scale[direct];
  for (const [canon, aliases] of Object.entries(SIZE_ALIASES)) {
    if (s !== canon && !aliases.includes(s)) continue;
    for (const cand of [canon, ...aliases]) {
      const i = upper.indexOf(cand);
      if (i >= 0) return scale[i];
    }
  }
  return null;
}

// ─── 2. Reprise d'une répartition PROD sur une réception ────────────────────────────────

export interface ProductionTakeoverInput {
  /** Demandes (reste à livrer) des produits REPRIS. */
  demands: AllocationDemand[];
  /** Alloué de la répartition prod, par `${clientId}__${productId}`. */
  prodAllocByKey: Map<string, SizeQuantities>;
  /** Commandé tel qu'il était dans la répartition prod (sert à repérer son surplus). */
  prodOriginalByKey?: Map<string, SizeQuantities>;
  /** Couples (boutique, produit) ajustés à la main dans la répartition prod. */
  prodManualKeys?: Set<string>;
  /** Disponible réel de la réception, par produit. */
  available: Map<string, SizeQuantities>;
  clientConfigs: Map<string, ClientConfig>;
}

export interface ProductionTakeoverLine extends AllocationResultLine {
  /** Ce que la répartition prod donnait à cette ligne, une fois ramené à la commande actuelle. */
  prodAllocated: SizeQuantities;
}

export interface ProductionTakeoverProductStats {
  /** Pièces reprises aux boutiques faute de réception suffisante, par taille. */
  removed: SizeQuantities;
  /** Pièces de la prod abandonnées parce que la commande de la boutique a baissé. */
  capped: number;
}

export interface ProductionTakeoverResult {
  lines: ProductionTakeoverLine[];
  stats: Map<string, ProductionTakeoverProductStats>;
}

/**
 * Rejoue la répartition prod sur les demandes actuelles, puis l'ajuste au disponible réel de
 * la réception, TAILLE PAR TAILLE :
 *  - jamais plus que la commande actuelle de la boutique, sauf le surplus que la prod lui
 *    avait volontairement ajouté (repris tel quel) ; le reste est abandonné (`capped`) ;
 *  - jamais plus que le disponible : quand la réception est plus faible que la prod, on
 *    reprend les pièces une à une à la boutique la MIEUX servie (en %), en évitant de créer
 *    un trou de taille, puis au moins bien classée (rang, rotation) ;
 *  - pièces en plus : rien n'est ajouté ici — elles restent libres et l'écran les propose
 *    en « + N à répartir » (bouton « Répartir surplus », mêmes règles qu'ailleurs).
 */
export function reconcileProductionTakeover(input: ProductionTakeoverInput): ProductionTakeoverResult {
  const { demands, prodAllocByKey, prodOriginalByKey, prodManualKeys, available, clientConfigs } = input;
  const rankOf = (id: string) => clientConfigs.get(id)?.ranking ?? 9999;
  const rotOf = (id: string) => clientConfigs.get(id)?.rotationScore ?? 0;

  const byProduct = new Map<string, AllocationDemand[]>();
  for (const d of demands) {
    const l = byProduct.get(d.productId) || [];
    l.push(d);
    byProduct.set(d.productId, l);
  }

  const lines: ProductionTakeoverLine[] = [];
  const stats = new Map<string, ProductionTakeoverProductStats>();

  for (const [productId, productDemands] of byProduct) {
    const avail = available.get(productId) || {};
    const removed: SizeQuantities = {};
    let capped = 0;

    // a) Alloué prod rejoué sur les demandes ACTUELLES de la boutique (elle peut avoir
    //    plusieurs commandes du produit). Plafond par taille : la commande actuelle, PLUS le
    //    surplus que la répartition prod avait volontairement donné au-delà de la commande
    //    (bouton « Répartir surplus ») — ce travail-là est repris aussi. Si la commande a
    //    baissé, la baisse est retirée de ce que la prod donnait.
    const state = productDemands.map((d) => ({
      d,
      alloc: {} as SizeQuantities,
      prodAllocated: {} as SizeQuantities,
      requestedTotal: sumQuantities(d.requested),
      orderedScale: d.sizeScale.filter((s) => (d.requested[s] || 0) > 0),
    }));
    for (const [key, prodAlloc] of prodAllocByKey) {
      if (!key.endsWith(`__${productId}`)) continue;
      const clientId = key.slice(0, key.length - productId.length - 2);
      const mine = state.filter((s) => s.d.clientId === clientId);
      const prodOrig = prodOriginalByKey?.get(key) || prodAlloc;
      for (const [size, given] of Object.entries(prodAlloc)) {
        if (given <= 0) continue;
        const reqNow = mine.reduce((t, s) => t + (s.d.requested[size] || 0), 0);
        const beyondOrder = Math.max(0, given - (prodOrig[size] || 0));
        const keep = Math.min(given, reqNow + beyondOrder);
        capped += given - keep;
        let left = keep;
        for (const s of mine) {
          const take = Math.min(left, s.d.requested[size] || 0);
          if (take > 0) s.alloc[size] = take;
          left -= take;
        }
        // Surplus au-delà de la commande : posé sur la dernière commande de la boutique.
        if (left > 0 && mine.length > 0) {
          const last = mine[mine.length - 1];
          last.alloc[size] = (last.alloc[size] || 0) + left;
        }
      }
    }
    for (const s of state) s.prodAllocated = { ...s.alloc };

    // b) Manque de réception : on reprend les pièces taille par taille.
    const sizes = new Set<string>();
    for (const s of state) for (const sz of Object.keys(s.alloc)) sizes.add(sz);
    for (const size of sizes) {
      let excess = state.reduce((n, s) => n + (s.alloc[size] || 0), 0) - (avail[size] || 0);
      while (excess > 0) {
        let best: (typeof state)[number] | null = null;
        let bestKey: number[] = [];
        for (const s of state) {
          const cur = s.alloc[size] || 0;
          if (cur <= 0) continue;
          const trial = { ...s.alloc, [size]: cur - 1 };
          const makesGap = hasSizeGap(s.orderedScale, trial) ? 1 : 0;
          const served = s.requestedTotal > 0 ? sumQuantities(s.alloc) / s.requestedTotal : 0;
          // Ordre de préférence (lexicographique, le plus grand gagne) : pas de trou créé,
          // la mieux servie, la moins bien classée, la plus « tournée », la plus grosse part.
          const key = [-makesGap, served, rankOf(s.d.clientId), rotOf(s.d.clientId), cur];
          if (!best || compareDesc(key, bestKey) > 0) {
            best = s;
            bestKey = key;
          }
        }
        if (!best) break;
        best.alloc[size] = (best.alloc[size] || 0) - 1;
        if (best.alloc[size] === 0) delete best.alloc[size];
        removed[size] = (removed[size] || 0) + 1;
        excess--;
      }
    }

    // c) Trou de taille inévitable (toutes les boutiques n'avaient qu'1 pièce) → même règle
    //    que le moteur : comblé si la taille a du stock libre, sinon le plus petit bloc part.
    const free: SizeQuantities = {};
    for (const [size, n] of Object.entries(avail)) {
      const used = state.reduce((t, s) => t + (s.alloc[size] || 0), 0);
      if (n - used > 0) free[size] = n - used;
    }
    for (const s of state) {
      if (!hasSizeGap(s.orderedScale, s.alloc)) continue;
      const { adjusted, moves, released } = enforceNoSizeGaps(s.orderedScale, s.alloc, free);
      s.alloc = adjusted;
      for (const m of moves) {
        free[m.from] = (free[m.from] || 0) + 1;
        free[m.to] = (free[m.to] || 0) - 1;
      }
      for (const [size, n] of Object.entries(released)) {
        free[size] = (free[size] || 0) + n;
        removed[size] = (removed[size] || 0) + n;
      }
    }

    stats.set(productId, { removed, capped });

    for (const s of state) {
      const alloc: SizeQuantities = {};
      for (const [size, n] of Object.entries(s.alloc)) if (n > 0) alloc[size] = n;
      const reduced: SizeQuantities = {};
      for (const [size, req] of Object.entries(s.d.requested)) {
        const got = alloc[size] || 0;
        if (req > got) reduced[size] = req - got;
      }
      const total = sumQuantities(alloc);
      const config = clientConfigs.get(s.d.clientId);
      const meets = config ? checkMinimumThreshold(total, config.minDeliveryThreshold) : true;
      lines.push({
        clientId: s.d.clientId,
        clientOrderId: s.d.clientOrderId,
        productId,
        original: { ...s.d.requested },
        allocated: alloc,
        reduced,
        reductionReason: Object.keys(reduced).length > 0 ? "ALLOCATION" : "NONE",
        status: total === 0 ? "ANNULE" : !meets ? "EN_ATTENTE" : "LIVRABLE",
        isManualAdjustment: prodManualKeys?.has(`${s.d.clientId}__${productId}`) ?? false,
        prodAllocated: s.prodAllocated,
      });
    }
  }

  return { lines, stats };
}

function compareDesc(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

// ─── 3. Comparaison prod ↔ réception, par produit ───────────────────────────────────────

export type ProductionGapKind = "IDENTIQUE" | "PLUS" | "MOINS" | "MIXTE" | "NOUVEAU" | "NON_RECU";

/**
 * Qualifie l'écart entre ce qui était prévu en production et ce qui est réellement reçu.
 * NOUVEAU = reçu mais absent de la prod ; NON_RECU = prévu mais rien reçu.
 */
export function classifyProductionGap(planned: SizeQuantities, received: SizeQuantities): ProductionGapKind {
  const p = sumQuantities(planned);
  const r = sumQuantities(received);
  if (p === 0) return r > 0 ? "NOUVEAU" : "IDENTIQUE";
  if (r === 0) return "NON_RECU";
  let more = false;
  let less = false;
  for (const size of new Set([...Object.keys(planned), ...Object.keys(received)])) {
    const d = (received[size] || 0) - (planned[size] || 0);
    if (d > 0) more = true;
    if (d < 0) less = true;
  }
  if (more && less) return "MIXTE";
  if (more) return "PLUS";
  if (less) return "MOINS";
  return "IDENTIQUE";
}
