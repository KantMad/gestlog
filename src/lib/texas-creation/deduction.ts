// Moteur de déduction : d'une ligne de la Google Sheet collection aux codes Texas.
//
// Il n'existe PAS de table de correspondance tenue à la main. Les codes viennent, par
// ordre de priorité :
//   1. des RÈGLES mémorisées (corrections faites à l'écran, `TexasRule`) ;
//   2. de l'APPRENTISSAGE sur les produits déjà créés dans Texas (`TexasArticle`) : le
//      TYPE inscrit dans la référence (TM**PULL**_W001, SM**CHML**_C001) est très stable —
//      sur l'été 27, CHML donne toujours CHE / CML / 002 / gamme HAU ;
//   3. d'indices plus faibles (premier mot de la désignation, libellés des listes Texas).
//
// Chaque valeur porte un STATUT : `ok` (sûr), `guess` (deviné : à relire), `missing`
// (introuvable : bloque la génération, sauf pour les champs NON BLOQUANTS ci-dessous). Le moteur est PUR (aucun accès base) : il tourne
// dans le navigateur pour que chaque correction se répercute instantanément.

import type { CollectionProduct, SizeRow } from "./collection";
import { norm, type RefItem, type RefList } from "./referentiels";

export type Status = "ok" | "guess" | "missing";

export interface Field {
  value: string;
  status: Status;
  note?: string;
}

/** Champs portés par le TYPE de la référence (appris et mémorisés par type). */
export const TYPE_FIELDS = ["famStat", "sFamStat", "famCpta", "ncee", "gamme", "poids"] as const;
export type TypeField = (typeof TYPE_FIELDS)[number];

/** Colonne de la trame produits (ExpPFTar) d'où chaque champ est appris. */
export const ARTICLE_COLUMNS: Record<TypeField | "origine" | "fournisseur", string> = {
  famStat: "Code famille stat",
  sFamStat: "Code sous famille stat",
  famCpta: "Code famille compta",
  ncee: "Code interne NCEE",
  gamme: "Gamme de taille",
  poids: "Poids",
  origine: "Code origine",
  fournisseur: "Code fournisseur",
};

export interface Stat {
  value: string;
  count: number;
  total: number;
}

export interface Learned {
  articleCount: number;
  byType: Record<string, Partial<Record<TypeField, Stat>>>;
  byWord: Record<string, Partial<Record<TypeField, Stat>>>;
  cptaByFamStat: Record<string, Stat>;
  famStatBySFam: Record<string, Stat>;
  originBySupplier: Record<string, Stat>;
  suppliers: string[];
  /** Nombre de produits par gamme de taille : départage les gammes candidates. */
  gammeUsage: Record<string, number>;
}

export interface TexasRuleValue {
  kind: string;
  key: string;
  value: Record<string, string>;
}

/**
 * Tarifs à générer : code tarif Texas → en-tête (normalisé) de la colonne de prix dans la
 * sheet. Chaque tarif donne UNE ligne de plus dans la trame produits (le produit y est
 * répété). Réglable à l'écran (règle `TARIFS|config`).
 */
/** Tarifs de Texas (liste fournie le 02/12/2026). Les 5 premiers codes sont NUMÉRIQUES : écrits en texte. */
export const TARIF_LABELS: Record<string, string> = {
  "000": "Tarif Wholesale",
  "001": "Prix de vente conseillé",
  "002": "Tarif wholesale EU",
  "003": "Prix de vente Monde",
  "004": "Prix vente conseillé EU",
  ACC: "Tarif achat Céline",
  ACD: "Tarif achat dollars",
  ACH: "Tarif achat",
  ADD: "Tarif achat dollars DDP",
  AFA: "Tarif façon",
  BZA: "BZA",
  C30: "Tarif BtoC 30%",
  CC2: "Prix Country J",
  CC3: "Prix country L",
  CC4: "Prix country SG",
  OLJ: "Tarif Oscar et Louise mod",
  PCH: "Prix vente conseillé CHE",
  ZPA: "PAMP",
  ZPU: "CMUP",
};

/**
 * Tarif Texas ← colonne de la sheet collection (en-tête normalisé). Proposé tant qu'aucun
 * réglage n'est enregistré (règle TARIFS|config). « 003 Prix de vente Monde » n'a pas de
 * colonne dans la sheet : il est égal au 001 (demande du 23/12/2026). ACH ← « PA HT € FOB/CIF/DDU » (confirmé le 02/12/2026).
 */
export const DEFAULT_TARIFS: Record<string, string> = {
  "000": "prix whosale detaillant",
  "001": "pvttc detaillant",
  "002": "paht whosale eu",
  "003": "pvttc detaillant",
  "004": "pvttc conseille eu",
  // Achat : le prix en dollars FOB s'il est rempli, sinon le prix en € FOB/CIF/DDU (02/12/2026),
  // sinon le prix rendu (07/12/2026).
  ACH: "paht dollars fob || paht € fob/cif/ddu || paht rendu",
  ACD: "paht dollars fob",
};

/** Séparateur des colonnes de secours d'un tarif : « a || b » = colonne a, sinon b. */
export const COLUMN_FALLBACK = " || ";
export const tarifColumns = (column: string): string[] =>
  column.split("||").map((c) => c.trim()).filter(Boolean);

/** Anciennes valeurs par défaut de ACH : un réglage enregistré qui les a gardées telles
 *  quelles suit la valeur proposée actuelle (pas besoin de « Reprendre les tarifs proposés »). */
const OLD_ACH_DEFAULTS = ["paht € fob/cif/ddu", "paht dollars fob || paht € fob/cif/ddu"];

export function tarifsOf(ctx: TexasContext): Record<string, string> {
  const r = ctx.rules.find((x) => x.kind === "TARIFS" && x.key === "config");
  if (!r || !Object.keys(r.value).length) return DEFAULT_TARIFS;
  const value = { ...r.value };
  if (value.ACH !== undefined && OLD_ACH_DEFAULTS.includes(tarifColumns(value.ACH).join(COLUMN_FALLBACK)))
    value.ACH = DEFAULT_TARIFS.ACH;
  // Réglage enregistré avant l'ajout du 003 : il prend la colonne du 001.
  if (value["001"] && !value["003"]) {
    const entries = Object.entries(value).filter(([t]) => t !== "003");
    const at = entries.findIndex(([t]) => t > "003");
    entries.splice(at < 0 ? entries.length : at, 0, ["003", value["001"]]);
    return Object.fromEntries(entries);
  }
  return value;
}

/** Le 003 (Monde) suit-il le 001 ? Oui tant qu'ils lisent la même colonne. */
export const mondeSuitPublic = (tarifs: Record<string, string>): boolean =>
  !!tarifs["001"] && tarifs["003"] === tarifs["001"];

/** « 36,3333 » → « 36.33 ». Vide, zéro ou illisible → "". */
export function priceValue(raw: string | undefined): string {
  const n = Number(String(raw ?? "").replace(/\s|€/g, "").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return "";
  return String(Math.round(n * 100) / 100);
}

export interface PriceLine {
  tarif: string;
  value: string;
  status: Status;
  note?: string;
  /**
   * Prix PAR TAILLE (index 0 = 1re taille de la gamme), quand le produit-couleur est sur
   * plusieurs lignes de la sheet aux prix différents selon les tailles. Absent = `value`
   * vaut pour toutes les tailles.
   */
  bySize?: string[];
  /** Le même, lisible : « S–XL 20 · 2XL–4XL 23 ». */
  split?: string;
}

/** Première colonne remplie parmi une colonne de prix et ses colonnes de secours. */
function firstPrice(values: Record<string, string> | undefined, cols: string[]) {
  for (const [i, col] of cols.entries()) {
    const value = priceValue(values?.[col]);
    if (value) return { value, col, fallback: i > 0 };
  }
  return null;
}

/**
 * Lignes de tailles UTILES d'un produit (cf. `CollectionProduct.sizeRows`). Une ligne suivante
 * ne compte que si elle a au moins un prix (les lignes de couleur recopient souvent les
 * tailles avec des prix vides ou à 0). Si toutes ont les mêmes tailles et des prix qui ne se
 * contredisent pas, c'est le cas habituel : une seule ligne. Moins de 2 = cas habituel.
 */
export function distinctSizeRows(p: CollectionProduct, tarifs: Record<string, string>): SizeRow[] {
  const priceOf = (r: SizeRow) => Object.values(tarifs).map((c) => firstPrice(r.values, tarifColumns(c))?.value ?? "");
  const [first, ...rest] = p.sizeRows ?? [];
  if (!first) return [];
  const rows = [first, ...rest.filter((r) => priceOf(r).some(Boolean))];
  if (rows.length < 2) return rows;
  const sameSizes = rows.every((r) => norm(r.sizes) === norm(first.sizes));
  const p0 = priceOf(first);
  // Chaque prix trouvé sur une ligne est le même partout… et déjà sur la 1re ligne.
  const agree = Object.keys(tarifs).every((_, i) => {
    const found = new Set(rows.map((r) => priceOf(r)[i]).filter(Boolean));
    return found.size === 0 || (found.size === 1 && found.has(p0[i]));
  });
  return sameSizes && agree ? [first] : rows;
}

export interface TexasContext {
  lists: Partial<Record<RefList, RefItem[]>>;
  learned: Learned;
  rules: TexasRuleValue[];
  /** Codes produit déjà présents dans Texas → saisons où on les a vus. */
  existing: Record<string, string[]>;
}

// ─── Petits outils ──────────────────────────────────────────────────────────

/**
 * Type d'une référence MCS : les 4 caractères qui suivent le préfixe de 2 lettres
 * (saison / ligne) — TMPTCH_C001 → PTCH, SMD201_C001 → D201, AMBAGS_P006 → BAGS.
 * Références TDH (Territoire d'Homme) : préfixe de 3 lettres « TH » + ligne —
 * THTPTCH_101 → PTCH, THRCHML_901 → CHML, THTIMP_901 → IMP.
 */
export function referenceType(reference: string): string {
  const seg = reference.toUpperCase().trim().split(/[_\-\s]/)[0] ?? "";
  if (/^TH[A-Z][A-Z0-9]{3}/.test(seg)) return seg.slice(3, 7);
  return seg.length >= 6 ? seg.slice(2, 6) : "";
}

/** Premier mot significatif d'une désignation, au singulier : « Gants en maille » → gant. */
export function firstWord(label: string): string {
  const w = norm(label)
    .split(/[^a-z0-9]+/)
    .find((x) => x.length >= 3);
  return w ? w.replace(/s$/, "") : "";
}

function mostCommon(values: string[]): Stat | undefined {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  const total = values.filter(Boolean).length;
  let best: Stat | undefined;
  for (const [value, count] of counts) {
    if (!best || count > best.count) best = { value, count, total };
  }
  return best;
}

function group<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    if (!k) continue;
    const arr = m.get(k);
    if (arr) arr.push(it);
    else m.set(k, [it]);
  }
  return m;
}

/** Code fournisseur comparable : majuscules, sans espaces ni ponctuation. */
export function supplierKey(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Le seul élément de la liste ; aucun ou plusieurs = undefined (on ne choisit pas au hasard). */
const only = <T,>(xs: T[]): T | undefined => (xs.length === 1 ? xs[0] : undefined);

/** Distance d'édition (Levenshtein) — chaînes courtes uniquement. */
export function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 99;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

// ─── Apprentissage ──────────────────────────────────────────────────────────

export interface LearnArticle {
  code: string;
  label: string | null;
  fields: Record<string, string> | null;
}

export function learn(articles: LearnArticle[]): Learned {
  const withFields = articles.filter((a) => a.fields);
  // « 000 » (et un poids « 0 ») est l'écriture Texas de « non renseigné » sur les vieilles
  // fiches : 805 des 3 064 produits de l'historique ont un NCEE « 000 ». Compté comme une
  // valeur, il l'emporterait sur le vrai code des fiches récentes. Seule la gamme « 000 »
  // (mono taille) est une vraie valeur.
  const f = (a: LearnArticle, field: keyof typeof ARTICLE_COLUMNS) => {
    const v = (a.fields?.[ARTICLE_COLUMNS[field]] ?? "").trim();
    if (field !== "gamme" && (v === "000" || (field === "poids" && Number(v) === 0))) return "";
    return v;
  };

  const statsFor = (list: LearnArticle[]) => {
    const out: Partial<Record<TypeField, Stat>> = {};
    for (const field of TYPE_FIELDS) {
      const s = mostCommon(list.map((a) => f(a, field)));
      if (s) out[field] = s;
    }
    return out;
  };

  const byType: Learned["byType"] = {};
  for (const [type, list] of group(withFields, (a) => referenceType(a.code))) {
    byType[type] = statsFor(list);
  }
  const byWord: Learned["byWord"] = {};
  for (const [word, list] of group(withFields, (a) => firstWord(a.label ?? ""))) {
    byWord[word] = statsFor(list);
  }

  const pairs = (from: keyof typeof ARTICLE_COLUMNS, to: keyof typeof ARTICLE_COLUMNS) => {
    const out: Record<string, Stat> = {};
    for (const [k, list] of group(withFields, (a) => f(a, from))) {
      const s = mostCommon(list.map((a) => f(a, to)));
      if (s) out[k] = s;
    }
    return out;
  };

  const originBySupplier: Record<string, Stat> = {};
  for (const [k, list] of group(withFields, (a) => supplierKey(f(a, "fournisseur")))) {
    const s = mostCommon(list.map((a) => f(a, "origine")));
    if (s) originBySupplier[k] = s;
  }

  const gammeUsage: Record<string, number> = {};
  for (const a of withFields) {
    const g = f(a, "gamme");
    if (g) gammeUsage[g] = (gammeUsage[g] ?? 0) + 1;
  }

  return {
    articleCount: withFields.length,
    byType,
    byWord,
    cptaByFamStat: pairs("famStat", "famCpta"),
    famStatBySFam: pairs("sFamStat", "famStat"),
    originBySupplier,
    suppliers: [...new Set(withFields.map((a) => f(a, "fournisseur")).filter(Boolean))].sort(),
    gammeUsage,
  };
}

// ─── Tailles ────────────────────────────────────────────────────────────────

/** Libellé de taille comparable : « XXL » = « 2XL », « S-M » = « S/M ». */
export function sizeKey(s: string): string {
  let k = s.toUpperCase().replace(/\s+/g, "").replace(/-/g, "/");
  k = k.replace(/\bX{2,5}L\b/g, (m) => `${m.length - 1}XL`);
  k = k.replace(/^X{2,5}L$/, (m) => `${m.length - 1}XL`);
  return k;
}

export type SizeSpec =
  | { kind: "mono" }
  | { kind: "range"; start: string; end: string }
  | { kind: "list"; sizes: string[] };

/** « S au 4XL », « 29 au 44 », « TU », « S/M-L/XL-2XL/3XL », « L et 3XL ». */
export function parseSizeSpec(text: string): SizeSpec | null {
  const t = norm(text);
  if (!t) return null;
  if (/^(tu|t\.?u\.?|taille unique|unique|mono)$/.test(t)) return { kind: "mono" };
  // « 3XLà 4XL » (sans espace avant « à ») est compris comme « 3XL à 4XL ».
  const range = t.match(/^(\S+?)(?:\s+(?:au|a|to|-)|au|a)\s+(\S+)$/);
  if (range) return { kind: "range", start: sizeKey(range[1]), end: sizeKey(range[2]) };
  const and = t.split(/\s+(?:et|and)\s+|\s*,\s*/);
  if (and.length > 1) return { kind: "list", sizes: and.map(sizeKey) };
  // « S/M-L/XL-2XL/3XL » : groupes séparés par « - », tailles doubles par « / ».
  if (/^[a-z0-9]+\/[a-z0-9]+(-[a-z0-9]+\/[a-z0-9]+)+$/.test(t)) {
    return { kind: "list", sizes: t.split("-").map(sizeKey) };
  }
  return null;
}

/** Positions Texas (1-based) de début/fin dans une gamme, ou null si elle ne colle pas. */
export function sizePositions(
  spec: SizeSpec,
  gammeSizes: string[]
): { debut: number; fin: number } | null {
  const keys = gammeSizes.map(sizeKey);
  if (spec.kind === "mono") return keys.length === 1 ? { debut: 1, fin: 1 } : null;
  const wanted = spec.kind === "range" ? [spec.start, spec.end] : spec.sizes;
  const pos = wanted.map((w) => keys.indexOf(w) + 1);
  if (pos.some((p) => p === 0)) return null;
  const debut = spec.kind === "range" ? pos[0] : Math.min(...pos);
  const fin = spec.kind === "range" ? pos[1] : Math.max(...pos);
  return debut <= fin ? { debut, fin } : null;
}

// ─── Composition ────────────────────────────────────────────────────────────

const FIBERS: Record<string, string> = {
  co: "coton", cotton: "coton", coton: "coton",
  pa: "polyamide", nylon: "polyamide", polyamide: "polyamide",
  pes: "polyester", pe: "polyester", polyester: "polyester",
  wo: "laine", wv: "laine", wool: "laine", laine: "laine",
  ea: "elasthane", el: "elasthane", elastane: "elasthane", elasthanne: "elasthane", elasthane: "elasthane", spandex: "elasthane",
  vi: "viscose", cv: "viscose", viscose: "viscose",
  li: "lin", linen: "lin", lin: "lin",
  ac: "acrylique", pac: "acrylique", acrylic: "acrylique", acrylique: "acrylique",
  rayon: "viscose", lyocell: "tencel", lyocel: "tencel", tencel: "tencel", cot: "coton",
  af: "autres fibres",
};

/**
 * Clé de composition indépendante de l'écriture : « 98% coton 2% élasthanne » et
 * « 98% CO, 2% EA » donnent toutes deux « 98 coton|2 elasthane ».
 */
export function compositionKey(text: string): string {
  const t = norm(text)
    // « 99% CO / 1% EA », « cuir d'agneau » : séparateurs et apostrophes = espaces.
    .replace(/[,;\/'’]/g, " ")
    // « 5% AF » = « 5% autres fibres » ; « polyamide recycl. » = polyamide.
    .replace(/autres? fibres?/g, "af")
    .replace(/\s+recycl\w*\.?/g, "");
  const pairs = [...t.matchAll(/(\d+(?:\.\d+)?)\s*%\s*([a-z][a-z .\/-]*?)(?=\s*\d|$)/g)].map(
    (m) => {
      const words = m[2].trim().split(/\s+/);
      const fiber = words.length === 1 ? (FIBERS[words[0]] ?? words[0]) : words.map((w) => FIBERS[w] ?? w).join(" ");
      return `${Number(m[1])} ${fiber}`;
    }
  );
  if (pairs.length === 0) return t.replace(/[^a-z0-9%]+/g, " ").trim();
  return pairs.sort((a, b) => Number(b.split(" ")[0]) - Number(a.split(" ")[0]) || a.localeCompare(b)).join("|");
}

// ─── Déduction d'une ligne ──────────────────────────────────────────────────

export interface ColorLine {
  raw: string;
  code: string;
  label: string;
  status: Status;
  note?: string;
}

export const LINE_FIELDS = [
  "code",
  "libelle",
  "famStat",
  "sFamStat",
  "famCpta",
  "ncee",
  "gamme",
  "tailleDebut",
  "tailleFin",
  "composition",
  "fournisseur",
  "origine",
  "poids",
] as const;
export type LineField = (typeof LINE_FIELDS)[number];

export interface TexasLine {
  key: string;
  source: CollectionProduct;
  type: string;
  fields: Record<LineField, Field>;
  colors: ColorLine[];
  /** Un prix par tarif configuré ; un prix vide = pas de ligne pour ce tarif. */
  prices: PriceLine[];
  descriptionFr: string;
  descriptionEn: string;
  /** Saisons Texas où ce code produit existe déjà (vide = nouveau produit). */
  existsIn: string[];
  status: Status;
}

/** Saisies faites à la main sur UN produit (non mémorisées). */
export type LineOverrides = Partial<Record<LineField, string>> & {
  descriptionFr?: string;
  descriptionEn?: string;
  /** Prix saisi à la main, par code tarif. */
  prices?: Record<string, string>;
};

export const LIBELLE_MAX = 40;

/** Champs NON BLOQUANTS : introuvables, ils restent en rouge mais la ligne peut être
 *  générée (la case sort vide dans la trame, à compléter dans Texas). */
export const SOFT_FIELDS: readonly LineField[] = ["ncee", "composition", "fournisseur", "origine"];
export const isSoft = (k: LineField) => SOFT_FIELDS.includes(k);

const RANK: Record<Status, number> = { ok: 0, guess: 1, missing: 2 };
export function worst(...s: Status[]): Status {
  return s.reduce<Status>((a, b) => (RANK[b] > RANK[a] ? b : a), "ok");
}

const ok = (value: string, note?: string): Field => ({ value, status: "ok", note });
const guess = (value: string, note: string): Field => ({ value, status: "guess", note });
const missing = (note: string, value = ""): Field => ({ value, status: "missing", note });

function shorten(label: string, max: number): string {
  if (label.length <= max) return label;
  const cut = label.slice(0, max + 1);
  const i = cut.lastIndexOf(" ");
  return (i > max / 2 ? cut.slice(0, i) : label.slice(0, max)).trim();
}

export function capitalize(s: string): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

class Resolver {
  private rules = new Map<string, Record<string, string>>();
  private listIdx = new Map<RefList, Map<string, RefItem>>();
  private compoIdx = new Map<string, string>();

  constructor(private ctx: TexasContext) {
    for (const r of ctx.rules) this.rules.set(`${r.kind}|${r.key}`, r.value);
    for (const [list, items] of Object.entries(ctx.lists) as [RefList, RefItem[]][]) {
      this.listIdx.set(list, new Map(items.map((i) => [i.code, i])));
    }
    for (const c of ctx.lists.COMPOSIT ?? []) {
      const k = compositionKey(c.label);
      if (k && !this.compoIdx.has(k)) this.compoIdx.set(k, c.code);
    }
  }

  rule(kind: string, key: string) {
    return this.rules.get(`${kind}|${key}`);
  }

  item(list: RefList, code: string) {
    return this.listIdx.get(list)?.get(code);
  }

  hasList(list: RefList) {
    return (this.listIdx.get(list)?.size ?? 0) > 0;
  }

  items(list: RefList) {
    return this.ctx.lists[list] ?? [];
  }

  learnedFamOf(sFam: string) {
    return this.ctx.learned.famStatBySFam[sFam]?.value;
  }

  learnedCptaOf(fam: string) {
    return this.ctx.learned.cptaByFamStat[fam]?.value;
  }

  /** Un code absent de la liste Texas correspondante est rejeté (Texas le refuserait). */
  checked(list: RefList, f: Field): Field {
    if (!f.value || !this.hasList(list) || this.item(list, f.value)) return f;
    return missing(`code « ${f.value} » inconnu de Texas`, f.value);
  }

  typeField(field: TypeField, type: string, word: string): Field | null {
    const r = this.rule("TYPE", type)?.[field];
    if (r) return ok(r, "règle mémorisée");
    const s = this.ctx.learned.byType[type]?.[field];
    if (s) {
      if (s.count >= 2 && s.count / s.total >= 0.8) {
        return ok(s.value, `appris sur ${s.total} produit(s) Texas du type ${type}`);
      }
      return guess(s.value, `le plus fréquent du type ${type} (${s.count}/${s.total})`);
    }
    const w = word ? this.ctx.learned.byWord[word]?.[field] : undefined;
    if (w) return guess(w.value, `d'après les produits Texas nommés « ${word}… »`);
    return null;
  }

  /** Code d'une liste dont le libellé apparaît dans le texte (désignation, catégorie). */
  byLabel(list: RefList, ...texts: string[]): RefItem | undefined {
    const hay = ` ${texts.map(norm).join(" ")} `;
    let best: RefItem | undefined;
    for (const it of this.items(list)) {
      const l = norm(it.label);
      if (l.length < 3 || it.code === "000") continue;
      const singular = l.replace(/s$/, "");
      if (hay.includes(` ${l} `) || hay.includes(` ${singular} `) || hay.includes(` ${singular}s `)) {
        if (!best || l.length > norm(best.label).length) best = it;
      }
    }
    return best;
  }

  sizes(p: CollectionProduct, type: string, word: string) {
    const spec = parseSizeSpec(p.sizes);
    const ruleKey = `${type}|${norm(p.sizes)}`;
    const r = this.rule("TAILLES", ruleKey);
    if (r?.gamme) {
      return {
        gamme: ok(r.gamme, "règle mémorisée"),
        debut: ok(r.debut ?? "1"),
        fin: ok(r.fin ?? "1"),
      };
    }
    const gammes = this.items("GTAILLE");
    const learnedGamme = this.typeField("gamme", type, word);
    const fail = (note: string) => {
      // Rien d'exploitable dans la sheet : la gamme du type est proposée, mais les
      // tailles début/fin restent à saisir.
      const g = learnedGamme ? guess(learnedGamme.value, learnedGamme.note ?? "") : missing(note);
      return { gamme: g, debut: missing(note), fin: missing(note) };
    };
    if (!p.sizes) return fail("tailles absentes de la sheet");
    if (!spec) return fail(`tailles « ${p.sizes} » non comprises`);
    if (gammes.length === 0) return fail("liste des gammes de tailles non chargée");

    const tryGamme = (code: string) => {
      const g = gammes.find((x) => x.code === code);
      return g ? sizePositions(spec, g.sizes ?? []) : null;
    };
    if (learnedGamme) {
      const pos = tryGamme(learnedGamme.value);
      if (pos) {
        return {
          gamme: { ...learnedGamme },
          debut: ok(String(pos.debut)),
          fin: ok(String(pos.fin)),
        };
      }
    }
    const usage = this.ctx.learned.gammeUsage;
    const candidates = gammes
      .map((g) => ({ g, pos: sizePositions(spec, g.sizes ?? []) }))
      .filter((x) => x.pos)
      .sort((a, b) => (usage[b.g.code] ?? 0) - (usage[a.g.code] ?? 0));
    if (candidates.length === 0) return fail(`aucune gamme Texas ne contient « ${p.sizes} »`);
    const [first] = candidates;
    const others = candidates.slice(1, 4).map((c) => c.g.code);
    const note =
      `gamme ${first.g.code} (${first.g.label}) contient « ${p.sizes} »` +
      (others.length ? ` — autres possibles : ${others.join(", ")}` : "");
    const status: Status = candidates.length === 1 && spec.kind !== "range" ? "ok" : "guess";
    return {
      gamme: { value: first.g.code, status, note },
      debut: ok(String(first.pos!.debut)),
      fin: ok(String(first.pos!.fin)),
    };
  }

  composition(text: string): Field {
    if (!text || /^\?+$/.test(text.trim())) return missing("composition absente de la sheet");
    const key = compositionKey(text);
    const r = this.rule("COMPOSITION", key);
    if (r?.code) return ok(r.code, "règle mémorisée");
    if (!this.hasList("COMPOSIT")) return missing("liste des compositions non chargée");
    const code = this.compoIdx.get(key);
    if (code) return ok(code, this.item("COMPOSIT", code)?.label);
    return missing(`« ${text} » introuvable dans les compositions Texas (à créer dans Texas ou à choisir)`);
  }

  supplier(raw: string): Field {
    if (!raw) return missing("fournisseur absent de la sheet");
    const r = this.rule("FOURNISSEUR_CODE", norm(raw));
    if (r?.code) return ok(r.code, "règle mémorisée");
    const parts = raw.split(/[\/,+]/).map((x) => x.trim()).filter(Boolean);
    const known = new Map(this.ctx.learned.suppliers.map((s) => [supplierKey(s), s]));
    const first = known.get(supplierKey(parts[0])) ?? parts[0].toUpperCase().replace(/\s+/g, "");
    const list = this.ctx.lists.FOURNISS ?? [];
    if (parts.length === 1 && list.length && !known.has(supplierKey(first))) {
      // Liste des fournisseurs Texas : par le code, puis par la raison sociale.
      const key = (s: string) => supplierKey(norm(s)); // sans accents : « Vestinéo » = VESTINEO
      const k = key(raw);
      const exact = list.find((x) => key(x.code) === k) ?? only(list.filter((x) => key(x.label) === k));
      if (exact) return ok(exact.code, exact.label);
      // « HESPY » = « HESPY TRADING » (code HEPSY) : le nom commence par le texte de la sheet.
      const words = norm(raw);
      const named = k.length >= 4 ? only(list.filter((x) => norm(x.label).startsWith(`${words} `))) : undefined;
      if (named) return guess(named.code, `« ${raw} » = « ${named.label} » dans Texas`);
    }
    if (parts.length > 1) return guess(first, `plusieurs fournisseurs (« ${raw} ») : le premier est retenu`);
    if (known.has(supplierKey(first))) return ok(first);
    // Faute de frappe dans la sheet (« HM-MODEM » pour « HMMODEN ») : un code connu à une
    // lettre près est proposé.
    const near = [...known].find(([k]) => editDistance(k, supplierKey(first)) <= 1);
    if (near) return guess(near[1], `« ${raw} » ressemble au fournisseur Texas ${near[1]}`);
    return guess(first, list.length ? "absent de la liste des fournisseurs Texas : code à vérifier, ou fournisseur à créer" : "fournisseur jamais vu dans Texas : vérifier le code");
  }

  origin(supplierCode: string): Field {
    if (!supplierCode) return missing("pas de fournisseur pour déduire l'origine");
    const r = this.rule("FOURNISSEUR", supplierKey(supplierCode));
    if (r?.origine) return ok(r.origine, "règle mémorisée");
    const s = this.ctx.learned.originBySupplier[supplierKey(supplierCode)];
    if (!s) return missing(`origine inconnue pour le fournisseur ${supplierCode}`);
    if (s.count / s.total >= 0.8) return ok(s.value, `origine habituelle de ${supplierCode}`);
    return guess(s.value, `origine la plus fréquente de ${supplierCode} (${s.count}/${s.total})`);
  }

  color(raw: string): ColorLine {
    const r = this.rule("COULEUR", norm(raw));
    if (r?.code) {
      return { raw, code: r.code, label: this.item("COLORIS", r.code)?.label ?? r.label ?? "", status: "ok", note: "règle mémorisée" };
    }
    if (!this.hasList("COLORIS")) return { raw, code: "", label: "", status: "missing", note: "liste des couleurs non chargée" };
    const m = raw.match(/(\d{3})\s*$/) ?? raw.match(/\b(\d{3})\b/);
    if (m) {
      const it = this.item("COLORIS", m[1]);
      if (it) return { raw, code: it.code, label: it.label, status: "ok" };
      return { raw, code: m[1], label: "", status: "missing", note: `coloris ${m[1]} inconnu de Texas` };
    }
    const name = norm(raw.replace(/\d+/g, ""));
    const hits = this.items("COLORIS").filter((c) => norm(c.label) === name);
    if (hits.length === 1) {
      return { raw, code: hits[0].code, label: hits[0].label, status: "guess", note: "pas de code dans la sheet : trouvé par le nom" };
    }
    return { raw, code: "", label: "", status: "missing", note: "pas de code couleur dans la sheet" };
  }
}

export function deduceLine(
  p: CollectionProduct,
  ctx: TexasContext,
  overrides: LineOverrides = {},
  resolver = new Resolver(ctx)
): TexasLine {
  const R = resolver;
  const code = p.reference.toUpperCase().replace(/\s+/g, "");
  const type = referenceType(code);
  const word = firstWord(p.designation);

  // Code produit.
  let codeF: Field;
  if (!code || code.includes("?")) codeF = missing("référence incomplète dans la sheet", code);
  // MCS : 6 caractères (TMPTCH_C001) ; TDH : « TH » + 5 caractères (THTPTCH_101).
  else if (!/^([A-Z0-9]{6}|TH[A-Z][A-Z0-9]{4})_[A-Z0-9]+$/.test(code))
    codeF = guess(code, "format inhabituel (attendu : 6 caractères — 7 pour TDH —, « _ », numéro)");
  else codeF = ok(code);

  // Libellé.
  const full = capitalize(p.designation);
  let libelle: Field;
  if (!full) libelle = missing("désignation absente de la sheet");
  else if (full.length > LIBELLE_MAX) libelle = guess(shorten(full, LIBELLE_MAX), `raccourci à ${LIBELLE_MAX} caractères, espaces compris (« ${full} »)`);
  else libelle = ok(full);

  // Sous-famille → famille → famille compta : chaque niveau sert d'indice au suivant.
  let sFam = R.typeField("sFamStat", type, word);
  if (!sFam) {
    const it = R.byLabel("SFAMSTAT", p.designation);
    sFam = it ? guess(it.code, `libellé « ${it.label} » trouvé dans la désignation`) : missing("sous-famille introuvable");
  }
  let fam = R.typeField("famStat", type, word);
  if (!fam) {
    const s = sFam.value ? R.learnedFamOf(sFam.value) : undefined;
    const it = s ? undefined : R.byLabel("FAMSTAT", p.category, p.designation);
    fam = s
      ? guess(s, `famille habituelle de la sous-famille ${sFam.value}`)
      : it
        ? guess(it.code, `libellé « ${it.label} » trouvé dans la catégorie / désignation`)
        : missing("famille introuvable");
  }
  let cpta = R.typeField("famCpta", type, word);
  if (!cpta) {
    const s = fam.value ? R.learnedCptaOf(fam.value) : undefined;
    cpta = s ? guess(s, `famille compta habituelle de la famille ${fam.value}`) : missing("famille compta introuvable");
  }
  const ncee = R.typeField("ncee", type, word) ?? missing("code douane (NCEE) introuvable pour ce type");

  // Produit-couleur sur plusieurs lignes aux tailles différentes : la gamme doit contenir
  // les tailles de toutes les lignes ; le produit va de la plus petite à la plus grande.
  const tarifs = tarifsOf(ctx);
  const segs = distinctSizeRows(p, tarifs);
  const segResults = segs.length > 1 ? segs.map((s) => R.sizes({ ...p, sizes: s.sizes }, type, word)) : [];
  const segPos = (gamme: string) => {
    const g = R.items("GTAILLE").find((x) => x.code === gamme);
    return segs.map((s, i) => {
      const r = segResults[i];
      if (r?.gamme.value === gamme && r.debut.status !== "missing" && r.fin.status !== "missing")
        return { debut: Number(r.debut.value), fin: Number(r.fin.value) };
      const spec = parseSizeSpec(s.sizes);
      return spec && g ? sizePositions(spec, g.sizes ?? []) : null;
    });
  };
  let sizes = R.sizes(p, type, word);
  if (segs.length > 1) {
    const where = segs.map((s) => `« ${s.sizes || "?"} » ligne ${s.row}`).join(" + ");
    const codes = [...new Set(segResults.filter((r) => r.gamme.value && r.gamme.status !== "missing").map((r) => r.gamme.value))];
    const chosen = codes.map((c) => ({ c, pos: segPos(c) })).find((x) => x.pos.every(Boolean));
    if (chosen) {
      const pos = chosen.pos as { debut: number; fin: number }[];
      sizes = {
        gamme: { ...segResults.find((r) => r.gamme.value === chosen.c)!.gamme },
        debut: ok(String(Math.min(...pos.map((x) => x.debut))), where),
        fin: ok(String(Math.max(...pos.map((x) => x.fin))), where),
      };
    } else {
      const note = `tailles sur plusieurs lignes (${where}) : aucune gamme Texas ne les contient toutes`;
      sizes = { gamme: segResults[0]?.gamme ?? missing(note), debut: missing(note), fin: missing(note) };
    }
  }

  let poids: Field;
  if (p.weightGrams) poids = ok(String(Math.round(p.weightGrams) / 1000), `${p.weightGrams} g dans la sheet`);
  else {
    const t = R.typeField("poids", type, word);
    poids = t ? { ...t, note: `poids habituel — ${t.note}` } : missing("poids absent de la sheet et type inconnu");
  }

  const fournisseur = R.supplier(p.supplier);
  const origine = R.origin(fournisseur.value);

  const fields: Record<LineField, Field> = {
    code: codeF,
    libelle,
    famStat: R.checked("FAMSTAT", fam),
    sFamStat: R.checked("SFAMSTAT", sFam),
    famCpta: R.checked("FAMCPTA", cpta),
    ncee,
    gamme: R.checked("GTAILLE", sizes.gamme),
    tailleDebut: sizes.debut,
    tailleFin: sizes.fin,
    composition: R.checked("COMPOSIT", R.composition(p.composition)),
    fournisseur,
    origine: R.checked("ORIGINE", origine),
    poids,
  };

  for (const [k, v] of Object.entries(overrides) as [LineField, string][]) {
    if (v === undefined || !(LINE_FIELDS as readonly string[]).includes(k)) continue;
    const list: Partial<Record<LineField, RefList>> = {
      famStat: "FAMSTAT", sFamStat: "SFAMSTAT", famCpta: "FAMCPTA",
      gamme: "GTAILLE", composition: "COMPOSIT", origine: "ORIGINE",
    };
    const f = ok(v.trim(), "saisi à la main");
    // Texas compte les espaces dans ses 40 caractères : un libellé plus long est refusé.
    if (k === "libelle" && f.value.length > LIBELLE_MAX)
      fields[k] = { ...f, status: "missing", note: `${f.value.length} caractères espaces compris : ${LIBELLE_MAX} au maximum` };
    else fields[k] = list[k] ? R.checked(list[k]!, f) : v.trim() ? f : missing("valeur vide");
  }

  const colors = p.colors.map((c) => R.color(c));
  const existsIn = ctx.existing[code] ?? [];

  // Positions des lignes de tailles dans la gamme RETENUE (saisie à la main comprise).
  const finalGamme = fields.gamme.value;
  const gammeSizes = R.items("GTAILLE").find((x) => x.code === finalGamme)?.sizes ?? [];
  const segsPos = segs.length > 1 ? segPos(finalGamme) : [];
  const sizeName = (n: number) => gammeSizes[n - 1] ?? `taille ${n}`;
  const span = (a: number, b: number) => (a === b ? sizeName(a) : `${sizeName(a)}–${sizeName(b)}`);

  const prices: PriceLine[] = Object.entries(tarifs).map(([tarif, column]): PriceLine => {
    // 001 saisi à la main sans 003 : le 003 prend le même prix.
    const manual = overrides.prices?.[tarif] ?? (tarif === "003" && mondeSuitPublic(tarifs) ? overrides.prices?.["001"] : undefined);
    if (manual !== undefined) {
      const v = priceValue(manual);
      return v ? { tarif, value: v, status: "ok", note: "saisi à la main" } : { tarif, value: "", status: "guess", note: `pas de prix : pas de ligne pour le tarif ${tarif}` };
    }
    const cols = tarifColumns(column);
    const none: PriceLine = { tarif, value: "", status: "guess", note: `pas de prix dans ${cols.map((c) => `« ${c} »`).join(" ni ")} : pas de ligne pour le tarif ${tarif}` };

    if (segs.length > 1 && segsPos.every(Boolean)) {
      const per = segs.map((s, i) => ({ s, pos: segsPos[i]!, price: firstPrice(s.values, cols) }));
      const values = [...new Set(per.map((x) => x.price?.value).filter(Boolean))] as string[];
      if (!values.length) return none;
      const bySize: string[] = Array(16).fill("");
      const from: number[] = Array(16).fill(0);
      const width: number[] = Array(16).fill(0);
      const conflicts: string[] = [];
      for (const x of per) {
        if (!x.price) continue;
        const w = x.pos.fin - x.pos.debut + 1;
        for (let n = x.pos.debut; n <= x.pos.fin && n <= 16; n++) {
          // Une ligne PLUS ÉTROITE qui suit est une exception (« S au 4XL » puis « 3XL à
          // 4XL ») : son prix l'emporte sur ses tailles. Même largeur ou plus large = conflit.
          if (bySize[n - 1] && bySize[n - 1] !== x.price.value && w >= width[n - 1])
            conflicts.push(`${sizeName(n)} : ${bySize[n - 1]} (ligne ${from[n - 1]}) et ${x.price.value} (ligne ${x.s.row})`);
          else {
            bySize[n - 1] = x.price.value;
            from[n - 1] = x.s.row;
            width[n - 1] = w;
          }
        }
      }
      const debut = Number(fields.tailleDebut.value) || 1;
      const fin = Number(fields.tailleFin.value) || debut;
      const range = bySize.slice(debut - 1, fin);
      // Même prix partout : un seul prix, comme d'habitude.
      if (!conflicts.length && values.length === 1 && range.every((v) => v === values[0])) return { tarif, value: values[0], status: "ok" };
      const parts: string[] = [];
      for (let n = debut; n <= fin; n++) {
        const v = bySize[n - 1];
        let m = n;
        while (m < fin && bySize[m] === v) m++;
        parts.push(`${span(n, m)} ${v || "sans prix"}`);
        n = m;
      }
      const split = parts.join(" · ");
      const holes = range.some((v) => !v);
      return {
        tarif,
        value: per.find((x) => x.price)!.price!.value,
        bySize,
        split,
        status: conflicts.length ? "missing" : holes ? "guess" : "ok",
        note: conflicts.length
          ? `deux prix pour la même taille — ${conflicts.join(" ; ")}`
          : holes
            ? `prix par taille (${split}) : des tailles n'ont pas de prix`
            : `prix par taille : ${split}`,
      };
    }

    // Première colonne remplie parmi la colonne et ses colonnes de secours.
    const f = firstPrice(p.values, cols);
    if (!f) return none;
    return f.fallback ? { tarif, value: f.value, status: "ok", note: `pris dans « ${f.col} » (« ${cols[0]} » vide)` } : { tarif, value: f.value, status: "ok" };
  });

  const descriptionFr = overrides.descriptionFr ?? p.descriptionFr;
  // La description FR est obligatoire (l'anglaise non : simple information).
  const status = worst(
    ...(Object.entries(fields) as [LineField, Field][]).map(([k, f]) =>
      isSoft(k) && f.status === "missing" ? "guess" : f.status
    ),
    ...colors.map((c) => c.status),
    ...prices.map((x) => x.status),
    colors.length === 0 ? "missing" : "ok",
    descriptionFr.trim() ? "ok" : "missing"
  );

  return {
    key: `${p.row}:${code}`,
    source: p,
    type,
    fields,
    colors,
    prices,
    descriptionFr,
    descriptionEn: overrides.descriptionEn ?? p.descriptionEn,
    existsIn,
    status,
  };
}

/**
 * Déduit toute la collection. Une référence présente DEUX FOIS (non consécutives) dans la
 * sheet est signalée : Texas n'accepte qu'une fiche par code.
 */
export function deduceAll(
  products: CollectionProduct[],
  ctx: TexasContext,
  overrides: Record<string, LineOverrides> = {}
): TexasLine[] {
  const R = new Resolver(ctx);
  const seen = new Map<string, number>();
  return products.map((p) => {
    const line = deduceLine(p, ctx, overrides[`${p.row}:${p.reference.toUpperCase().replace(/\s+/g, "")}`], R);
    const code = line.fields.code.value;
    const prev = seen.get(code);
    if (code && prev !== undefined) {
      line.fields.code = missing(`référence déjà présente ligne ${prev} de la sheet`, code);
      line.status = "missing";
    } else if (code) seen.set(code, p.row);
    return line;
  });
}

export const EMPTY_LEARNED: Learned = {
  articleCount: 0,
  byType: {},
  byWord: {},
  cptaByFamStat: {},
  famStatBySFam: {},
  originBySupplier: {},
  suppliers: [],
  gammeUsage: {},
};
