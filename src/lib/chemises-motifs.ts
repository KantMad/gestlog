// ─── Analyse chemises : modèles proposés au catalogue TIO vs produits, par motif ───
// Logique PURE (pas de base, pas de réseau), testée dans chemises-motifs.test.ts.
//
// L'unité de compte est le MODÈLE × COLORIS (une référence dans une couleur) : la question
// posée est « combien de modèles a-t-on proposés, combien en a-t-on produit ? ». Les pièces
// sont données en plus, pour le ratio précommandé / produit.
//
// Le motif est une « catégorie éphémère » : un regroupement d'analyse qui ne modifie
// JAMAIS Product.category / subCategory. Classement automatique par mots-clés, corrigé à
// la main (table EphemeralTag, analyse `CHEMISE_MOTIF`) ; la correction manuelle l'emporte.

/** Nom de l'analyse dans EphemeralTag. */
export const CHEMISE_ANALYSIS = "CHEMISE_MOTIF";

export const MOTIFS = [
  { key: "RAYURES", label: "Rayures" },
  { key: "MICRO_MOTIF", label: "Micro-motif" },
  { key: "UNI", label: "Uni" },
  { key: "CARREAUX", label: "À carreaux" },
  { key: "SURCHEMISE", label: "Surchemise" },
] as const;

export type MotifKey = (typeof MOTIFS)[number]["key"];
/** Pas reconnu par les mots-clés et pas encore classé à la main. */
export const TO_CLASSIFY = "A_CLASSER";
/** Classé à la main « pas une chemise » : sorti des comptes. */
export const EXCLUDED = "EXCLU";
export type MotifOrPending = MotifKey | typeof TO_CLASSIFY;
export type TagValue = MotifKey | typeof EXCLUDED;

export const TAG_VALUES: TagValue[] = [...MOTIFS.map((m) => m.key), EXCLUDED];

export function motifLabel(k: string): string {
  if (k === TO_CLASSIFY) return "À classer";
  if (k === EXCLUDED) return "Pas une chemise";
  return MOTIFS.find((m) => m.key === k)?.label ?? k;
}

/** Minuscules, sans accents, espaces simples : « Rayée » → « rayee ». */
export function normalize(s: string | null | undefined): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[_\-/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const SURCHEMISE = /surchemise|sur chemise|overshirt|over shirt/;
// Ordre de test = ordre de priorité : une chemise « à carreaux fines rayures » est à carreaux.
const RULES: [MotifKey, RegExp][] = [
  ["CARREAUX", /carreau|vichy|tartan|madras|ecossais|\bchecks?\b|\bcheck(ed)?\b/],
  ["RAYURES", /\brayur|\braye(e|s|es)?\b|\braies?\b|stripe|bayadere|\bbengale\b/],
  ["MICRO_MOTIF", /micro|mini motif|imprime|\bprint|\bpois\b|motif|jacquard|fleur|floral|liberty|paisley|pied de poule|\bdobby\b/],
  ["UNI", /\bunie?s?\b|\bplain\b/],
];

export interface ShirtText {
  reference?: string | null;
  label?: string | null;
  category?: string | null;
  subCategory?: string | null;
  colorLabel?: string | null;
}

/** Une chemise ou une surchemise, d'après la catégorie, la sous-catégorie ou le libellé. */
export function isShirt(p: ShirtText): boolean {
  const t = normalize([p.category, p.subCategory, p.label].join(" "));
  return /chemise|overshirt/.test(t);
}

/**
 * Motif proposé automatiquement, ou `A_CLASSER`.
 * Le libellé de COULEUR est lu en premier : c'est souvent lui qui porte le motif quand un
 * même modèle existe uni et rayé (« Bleu rayé »). Puis le libellé produit et la
 * sous-catégorie.
 */
export function autoMotif(p: ShirtText): MotifOrPending {
  const all = normalize([p.category, p.subCategory, p.label, p.colorLabel].join(" "));
  if (SURCHEMISE.test(all)) return "SURCHEMISE";
  for (const text of [normalize(p.colorLabel), normalize([p.label, p.subCategory].join(" "))]) {
    if (!text) continue;
    for (const [motif, re] of RULES) if (re.test(text)) return motif;
  }
  return TO_CLASSIFY;
}

// ─── Agrégation ──────────────────────────────────────────────────────────

export interface VariationInput extends ShirtText {
  /** Product.externalId, ou « REF:<référence>|<couleur> » sans id TIO. */
  key: string;
  reference: string | null;
  colorCode: string | null;
  /** Présenté dans au moins un catalogue TIO de collection de la saison. */
  inCatalog: boolean;
  /** Retiré de TOUS les catalogues retenus (il a quand même été proposé). */
  removedFromCatalog: boolean;
  /** Pièces commandées par les clients (source active de la saison). */
  clientPieces: number;
  /** Pièces commandées à l'usine (commandes fournisseurs). */
  factoryPieces: number;
}

export interface DetailRow {
  key: string;
  reference: string | null;
  colorCode: string | null;
  colorLabel: string | null;
  label: string | null;
  category: string | null;
  subCategory: string | null;
  motif: MotifOrPending | typeof EXCLUDED;
  auto: MotifOrPending;
  manual: boolean;
  inCatalog: boolean;
  removedFromCatalog: boolean;
  clientPieces: number;
  factoryPieces: number;
}

export interface MotifRow {
  motif: MotifOrPending | "TOTAL";
  label: string;
  /** Proposés = présents dans un catalogue de collection (retirés compris). */
  proposedRefs: number;
  proposedColors: number;
  /** Proposés ET commandés par au moins un client. */
  orderedRefs: number;
  orderedColors: number;
  /** Proposés ET commandés à l'usine. */
  producedRefs: number;
  producedColors: number;
  /** Produits sans avoir été proposés au catalogue (site, réassort…). */
  producedOutsideCatalogColors: number;
  /** % des coloris proposés qui ont été produits. */
  productionRate: number | null;
  clientPieces: number;
  factoryPieces: number;
  /** Pièces précommandées ÷ pièces produites, en %. */
  piecesRatio: number | null;
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

/** Une variation n'apparaît qu'une fois ; les doublons (même clé) sont fusionnés. */
export function mergeVariations(list: VariationInput[]): VariationInput[] {
  const byKey = new Map<string, VariationInput>();
  for (const v of list) {
    const cur = byKey.get(v.key);
    if (!cur) {
      byKey.set(v.key, { ...v });
      continue;
    }
    // Retiré seulement s'il l'est de TOUT catalogue où il figure.
    if (v.inCatalog) cur.removedFromCatalog = cur.inCatalog ? cur.removedFromCatalog && v.removedFromCatalog : v.removedFromCatalog;
    cur.inCatalog = cur.inCatalog || v.inCatalog;
    cur.clientPieces += v.clientPieces;
    cur.factoryPieces += v.factoryPieces;
    for (const f of ["reference", "colorCode", "label", "category", "subCategory", "colorLabel"] as const) {
      if (!cur[f] && v[f]) cur[f] = v[f];
    }
  }
  return [...byKey.values()];
}

/**
 * Classe chaque chemise par motif (manuel > automatique) et compte, par motif, les modèles
 * proposés, commandés et produits. Les produits qui ne sont pas des chemises sont ignorés ;
 * ceux classés « Pas une chemise » à la main sont sortis des comptes mais restent listés.
 */
export function buildChemisesAnalysis(
  variations: VariationInput[],
  overrides: Map<string, string>
): { rows: MotifRow[]; total: MotifRow; details: DetailRow[] } {
  const details: DetailRow[] = [];
  for (const v of mergeVariations(variations)) {
    const manual = overrides.get(v.key);
    if (!isShirt(v) && !manual) continue;
    if (!v.inCatalog && v.factoryPieces <= 0 && v.clientPieces <= 0) continue;
    const auto = autoMotif(v);
    const valid = manual && (TAG_VALUES as string[]).includes(manual) ? (manual as TagValue) : null;
    details.push({
      key: v.key,
      reference: v.reference,
      colorCode: v.colorCode,
      colorLabel: v.colorLabel ?? null,
      label: v.label ?? null,
      category: v.category ?? null,
      subCategory: v.subCategory ?? null,
      motif: valid ?? auto,
      auto,
      manual: !!valid,
      inCatalog: v.inCatalog,
      removedFromCatalog: v.removedFromCatalog,
      clientPieces: v.clientPieces,
      factoryPieces: v.factoryPieces,
    });
  }
  details.sort((a, b) => String(a.reference).localeCompare(String(b.reference)) || String(a.colorCode).localeCompare(String(b.colorCode)));

  const counted = details.filter((d) => d.motif !== EXCLUDED);
  const row = (motif: MotifRow["motif"], label: string, ds: DetailRow[]): MotifRow => {
    const proposed = ds.filter((d) => d.inCatalog);
    const ordered = proposed.filter((d) => d.clientPieces > 0);
    const produced = proposed.filter((d) => d.factoryPieces > 0);
    const refs = (xs: DetailRow[]) => new Set(xs.map((d) => d.reference ?? d.key)).size;
    const clientPieces = ds.reduce((s, d) => s + d.clientPieces, 0);
    const factoryPieces = ds.reduce((s, d) => s + d.factoryPieces, 0);
    return {
      motif,
      label,
      proposedRefs: refs(proposed),
      proposedColors: proposed.length,
      orderedRefs: refs(ordered),
      orderedColors: ordered.length,
      producedRefs: refs(produced),
      producedColors: produced.length,
      producedOutsideCatalogColors: ds.filter((d) => !d.inCatalog && d.factoryPieces > 0).length,
      productionRate: pct(produced.length, proposed.length),
      clientPieces,
      factoryPieces,
      piecesRatio: pct(clientPieces, factoryPieces),
    };
  };
  const keys: MotifOrPending[] = [...MOTIFS.map((m) => m.key), TO_CLASSIFY];
  const rows = keys
    .map((k) => row(k, motifLabel(k), counted.filter((d) => d.motif === k)))
    .filter((r) => r.motif !== TO_CLASSIFY || r.proposedColors > 0 || r.factoryPieces > 0 || r.clientPieces > 0);
  return { rows, total: row("TOTAL", "Total chemises", counted), details };
}

/** Clé d'une variation : l'id TIO si on l'a, sinon la référence et le code couleur. */
export function variationKey(externalId: string | null | undefined, reference: string | null, colorCode: string | null): string {
  return externalId || `REF:${reference ?? ""}|${colorCode ?? ""}`;
}
