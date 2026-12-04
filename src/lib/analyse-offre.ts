// ─── Analyse de l'offre : modèles montrés au catalogue TIO vs fabriqués ─────────────
// Pour une saison et une catégorie (Chemise, Pull, Pantalon…), compte les modèles et les
// coloris MONTRÉS dans les catalogues TIO de collection, FABRIQUÉS (commandes
// fournisseurs) et les pièces commandées / fabriquées, ventilés par REGROUPEMENT.
// Logique PURE (pas de base, pas de réseau), testée dans analyse-offre.test.ts.
//
// Un regroupement est une « catégorie éphémère » : un rangement d'analyse qui ne modifie
// JAMAIS Product.category / subCategory (venus de TIO, la synchro les écraserait).
//   - Sans regroupement personnalisé pour la catégorie → on range par sous-catégorie TIO.
//   - Avec des regroupements personnalisés (table EphemeralGroup : nom + mots-clés) →
//     rangement automatique par mots-clés, sinon « À classer ».
//   - Dans les deux cas, un classement MANUEL (table EphemeralTag) l'emporte.
// Les chemises ont des regroupements par défaut (les motifs) : DEFAULT_GROUPS.

export const TO_CLASSIFY = "A_CLASSER";
/** Classé à la main « hors analyse » : sorti des comptes (produit mal catégorisé…). */
export const EXCLUDED = "EXCLU";
export const NO_SUBCATEGORY = "Sans sous-catégorie";

export interface GroupDef {
  key: string;
  label: string;
  /** Mots-clés (sans accents ni majuscules à la lecture). */
  keywords: string[];
}

/** Motifs des chemises, proposés tant qu'aucun regroupement n'a été enregistré. Ordre = priorité. */
export const CHEMISE_GROUPS: GroupDef[] = [
  { key: "SURCHEMISE", label: "Surchemise", keywords: ["surchemise", "sur chemise", "overshirt"] },
  { key: "CARREAUX", label: "À carreaux", keywords: ["carreau", "vichy", "tartan", "madras", "ecossais", "check", "checked"] },
  { key: "RAYURES", label: "Rayures", keywords: ["rayure", "raye", "raie", "stripe", "bayadere", "bengale"] },
  {
    key: "MICRO_MOTIF",
    label: "Micro-motif",
    keywords: ["micro", "mini motif", "imprime", "print", "pois", "motif", "jacquard", "fleur", "floral", "liberty", "paisley", "pied de poule", "dobby"],
  },
  { key: "UNI", label: "Uni", keywords: ["uni", "plain"] },
];

/** Regroupements par défaut d'une catégorie (aujourd'hui : les chemises seulement). */
export function defaultGroups(category: string): GroupDef[] {
  return /chemise/.test(normalize(category)) ? CHEMISE_GROUPS : [];
}

/** Ancienne analyse « chemises » (déc. 2026) : ses classements manuels restent lus. */
export const LEGACY_CHEMISE_ANALYSIS = "CHEMISE_MOTIF";

/** Nom d'analyse (EphemeralTag.analysis) d'une catégorie. */
export function analysisName(category: string): string {
  return `GROUPE:${normalize(category)}`;
}

/** Minuscules, sans accents, séparateurs → espaces : « Rayée_bleu » → « rayee bleu ». */
export function normalize(s: string | null | undefined): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[_\-/'’.,;:()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Liste de mots-clés saisie (« rayé, stripe ; raie ») → mots normalisés, sans doublon. */
export function parseKeywords(raw: string | string[]): string[] {
  const parts = Array.isArray(raw) ? raw : raw.split(/[,;\n]+/);
  return [...new Set(parts.map((k) => normalize(k)).filter(Boolean))];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Le texte contient-il le mot-clé ? Mot ENTIER, accords compris : « uni » trouve uni, unie,
 * unis, unies, mais pas « unicolore » ; « carreau » trouve carreaux.
 */
export function hasKeyword(text: string, keyword: string): boolean {
  const k = normalize(keyword);
  if (!k) return false;
  return new RegExp(`(^|\\s)${escapeRe(k)}(e|s|es|x)?(\\s|$)`).test(text);
}

export interface ProductText {
  label?: string | null;
  category?: string | null;
  subCategory?: string | null;
  colorLabel?: string | null;
}

/**
 * Regroupement trouvé par les mots-clés, ou `A_CLASSER`. Les regroupements sont testés dans
 * l'ordre (le premier gagne). Pour chacun, la COULEUR est lue (« Bleu rayé » : un même modèle
 * peut exister uni et rayé) ainsi que le libellé, la sous-catégorie et la catégorie.
 */
export function matchGroup(p: ProductText, groups: GroupDef[]): string {
  const color = normalize(p.colorLabel);
  const rest = normalize([p.label, p.subCategory, p.category].join(" "));
  for (const g of groups) {
    if (g.keywords.some((k) => hasKeyword(color, k) || hasKeyword(rest, k))) return g.key;
  }
  return TO_CLASSIFY;
}

/** Le produit fait-il partie de la catégorie analysée ? « Chemise » englobe « Surchemise ». */
export function inFamily(category: string | null | undefined, family: string): boolean {
  const f = normalize(family);
  return !!f && normalize(category).includes(f);
}

// ─── Agrégation ──────────────────────────────────────────────────────────

export interface VariationInput extends ProductText {
  /** Product.externalId, ou « REF:<référence>|<couleur> » sans id TIO. */
  key: string;
  reference: string | null;
  colorCode: string | null;
  /** Montré dans au moins un catalogue TIO de collection de la saison. */
  inCatalog: boolean;
  /** Retiré de TOUS les catalogues où il figurait (il a quand même été montré). */
  removedFromCatalog: boolean;
  /** Pièces commandées par les boutiques (source active de la saison). */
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
  group: string;
  /** Regroupement automatique (mots-clés ou sous-catégorie). */
  auto: string;
  manual: boolean;
  inCatalog: boolean;
  removedFromCatalog: boolean;
  clientPieces: number;
  factoryPieces: number;
}

/** Les mêmes compteurs en modèles (références) et en coloris (référence × couleur). */
export interface Count {
  models: number;
  colors: number;
}

export interface GroupRow {
  group: string;
  label: string;
  /** Montrés au catalogue (retirés compris). */
  shown: Count;
  /** Montrés ET commandés par au moins une boutique. */
  ordered: Count;
  /** Montrés ET fabriqués. */
  made: Count;
  /**
   * Montrés mais PAS fabriqués, en deux parts qui s'additionnent : jamais commandés par une
   * boutique, ou commandés quand même (sans doute trop peu de pièces pour lancer la
   * fabrication). Montrés = fabriqués + jamais commandés + commandés non fabriqués.
   * En modèles : un modèle est « non fabriqué » si AUCUN de ses coloris ne l'a été, et
   * « commandé » si au moins un de ses coloris l'a été.
   */
  notMadeNeverOrdered: Count;
  notMadeOrdered: Count;
  /** Pièces commandées par les boutiques sur des coloris montrés jamais fabriqués. */
  notMadeOrderedPieces: number;
  /** Fabriqués sans avoir été montrés (site, réassort…). */
  madeOutsideCatalog: Count;
  /** % fabriqué = fabriqués ÷ montrés. */
  madeRate: { models: number | null; colors: number | null };
  clientPieces: number;
  factoryPieces: number;
  /** Pièces commandées ÷ pièces fabriquées, en %. */
  piecesRate: number | null;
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

/** Catégories présentes, les plus fournies d'abord (pour le choix à l'écran). */
export function listCategories(variations: VariationInput[]): { name: string; colors: number }[] {
  const n = new Map<string, Set<string>>();
  for (const v of variations) {
    if (!v.category) continue;
    const s = n.get(v.category) ?? new Set<string>();
    s.add(v.key);
    n.set(v.category, s);
  }
  return [...n.entries()].map(([name, s]) => ({ name, colors: s.size })).sort((a, b) => b.colors - a.colors || a.name.localeCompare(b.name));
}

export interface AnalysisResult {
  /** Regroupements utilisés : personnalisés, ou sous-catégories rencontrées. */
  mode: "custom" | "subCategory";
  rows: GroupRow[];
  total: GroupRow;
  details: DetailRow[];
}

/**
 * Range chaque coloris de la catégorie dans un regroupement (manuel > automatique) et
 * compte, par regroupement, les modèles et coloris montrés, commandés et fabriqués.
 * Un coloris classé à la main « hors analyse » est sorti des comptes mais reste listé.
 * Un produit d'une autre catégorie classé à la main entre dans l'analyse (rattrapage
 * d'une catégorie TIO erronée).
 */
export function buildOfferAnalysis(
  variations: VariationInput[],
  family: string,
  groups: GroupDef[],
  overrides: Map<string, string>
): AnalysisResult {
  const mode = groups.length ? "custom" : "subCategory";
  const groupKeys = new Set(groups.map((g) => g.key));
  const labelOf = (k: string) =>
    k === TO_CLASSIFY ? "À classer" : k === EXCLUDED ? "Hors analyse" : (groups.find((g) => g.key === k)?.label ?? k);

  const details: DetailRow[] = [];
  for (const v of mergeVariations(variations)) {
    const manualRaw = overrides.get(v.key);
    if (!inFamily(v.category, family) && !manualRaw) continue;
    if (!v.inCatalog && v.factoryPieces <= 0 && v.clientPieces <= 0) continue;
    const auto = mode === "custom" ? matchGroup(v, groups) : v.subCategory?.trim() || NO_SUBCATEGORY;
    // En mode sous-catégorie, un classement manuel peut nommer n'importe quelle sous-catégorie.
    const manual = manualRaw && (manualRaw === EXCLUDED || groupKeys.has(manualRaw) || mode === "subCategory") ? manualRaw : null;
    details.push({
      key: v.key,
      reference: v.reference,
      colorCode: v.colorCode,
      colorLabel: v.colorLabel ?? null,
      label: v.label ?? null,
      category: v.category ?? null,
      subCategory: v.subCategory ?? null,
      group: manual ?? auto,
      auto,
      manual: !!manual,
      inCatalog: v.inCatalog,
      removedFromCatalog: v.removedFromCatalog,
      clientPieces: v.clientPieces,
      factoryPieces: v.factoryPieces,
    });
  }
  details.sort((a, b) => String(a.reference).localeCompare(String(b.reference)) || String(a.colorCode).localeCompare(String(b.colorCode)));

  const counted = details.filter((d) => d.group !== EXCLUDED);
  const count = (xs: DetailRow[]): Count => ({ models: new Set(xs.map((d) => d.reference ?? d.key)).size, colors: xs.length });
  const row = (group: string, label: string, ds: DetailRow[]): GroupRow => {
    const shown = ds.filter((d) => d.inCatalog);
    const s = count(shown);
    const m = count(shown.filter((d) => d.factoryPieces > 0));
    const clientPieces = ds.reduce((t, d) => t + d.clientPieces, 0);
    const factoryPieces = ds.reduce((t, d) => t + d.factoryPieces, 0);
    // Modèles non fabriqués : aucun coloris fabriqué ; « commandé » si l'un d'eux l'a été.
    const byModel = new Map<string, { made: boolean; ordered: boolean }>();
    for (const d of shown) {
      const k = d.reference ?? d.key;
      const cur = byModel.get(k) ?? { made: false, ordered: false };
      cur.made ||= d.factoryPieces > 0;
      cur.ordered ||= d.clientPieces > 0;
      byModel.set(k, cur);
    }
    const models = [...byModel.values()].filter((x) => !x.made);
    const notMade = shown.filter((d) => d.factoryPieces <= 0);
    const notMadeOrdered = notMade.filter((d) => d.clientPieces > 0);
    return {
      group,
      label,
      shown: s,
      ordered: count(shown.filter((d) => d.clientPieces > 0)),
      made: m,
      notMadeNeverOrdered: { models: models.filter((x) => !x.ordered).length, colors: notMade.length - notMadeOrdered.length },
      notMadeOrdered: { models: models.filter((x) => x.ordered).length, colors: notMadeOrdered.length },
      notMadeOrderedPieces: notMadeOrdered.reduce((t, d) => t + d.clientPieces, 0),
      madeOutsideCatalog: count(ds.filter((d) => !d.inCatalog && d.factoryPieces > 0)),
      madeRate: { models: pct(m.models, s.models), colors: pct(m.colors, s.colors) },
      clientPieces,
      factoryPieces,
      piecesRate: pct(clientPieces, factoryPieces),
    };
  };

  let keys: string[];
  if (mode === "custom") {
    keys = [...groups.map((g) => g.key), TO_CLASSIFY].filter((k) => k !== TO_CLASSIFY || counted.some((d) => d.group === TO_CLASSIFY));
  } else {
    const volume = new Map<string, number>();
    for (const d of counted) volume.set(d.group, (volume.get(d.group) ?? 0) + 1);
    keys = [...volume.keys()].sort((a, b) => (volume.get(b) ?? 0) - (volume.get(a) ?? 0) || a.localeCompare(b));
  }
  return {
    mode,
    rows: keys.map((k) => row(k, labelOf(k), counted.filter((d) => d.group === k))),
    total: row("TOTAL", "Total", counted),
    details,
  };
}

export type OfferStatus = "MADE" | "ORDERED_NOT_MADE" | "NEVER_ORDERED" | "OUTSIDE_CATALOG";

/** Où en est un coloris : fabriqué, commandé mais pas fabriqué, jamais commandé, ou hors catalogue. */
export function offerStatus(d: Pick<DetailRow, "inCatalog" | "clientPieces" | "factoryPieces">): OfferStatus {
  if (d.factoryPieces > 0) return d.inCatalog ? "MADE" : "OUTSIDE_CATALOG";
  if (!d.inCatalog) return "OUTSIDE_CATALOG";
  return d.clientPieces > 0 ? "ORDERED_NOT_MADE" : "NEVER_ORDERED";
}

export const OFFER_STATUS_LABEL: Record<OfferStatus, string> = {
  MADE: "Fabriqué",
  ORDERED_NOT_MADE: "Commandé, pas fabriqué",
  NEVER_ORDERED: "Jamais commandé",
  OUTSIDE_CATALOG: "Hors catalogue",
};

/**
 * Pour regarder par sous-catégorie une catégorie qui a des regroupements personnalisés :
 * on garde seulement les classements manuels qui ne sont pas des clés de regroupement
 * (« hors analyse », sous-catégories).
 */
export function overridesForSubCategoryView(overrides: Map<string, string>, groups: GroupDef[]): Map<string, string> {
  const keys = new Set(groups.map((g) => g.key));
  return new Map([...overrides].filter(([, tag]) => !keys.has(tag)));
}

/** Clé d'une variation : l'id TIO si on l'a, sinon la référence et le code couleur. */
export function variationKey(externalId: string | null | undefined, reference: string | null, colorCode: string | null): string {
  return externalId || `REF:${reference ?? ""}|${colorCode ?? ""}`;
}

/** Clé technique d'un nouveau regroupement, d'après son nom : « Micro-motif » → « MICRO_MOTIF ». */
export function groupKeyFromLabel(label: string, taken: Set<string>): string {
  const base = normalize(label).toUpperCase().replace(/\s+/g, "_").replace(/[^A-Z0-9_]/g, "") || "GROUPE";
  let k = base;
  for (let i = 2; taken.has(k) || k === TO_CLASSIFY || k === EXCLUDED; i++) k = `${base}_${i}`;
  return k;
}
