// Incohérences : on compare chaque nouveau produit de la sheet aux produits DÉJÀ dans Texas
// (base apprise) et aux autres produits de la même sheet. Rien n'est corrigé : on MONTRE ce
// qui sort de l'habitude, pour qu'un humain tranche (un chef de produit peut se tromper de
// référence, de tailles, de poids ou de prix).
//
// Exemples visés (demande du 20/12/2026) :
//  - « Pull lambswool » est presque toujours en Knitwear / Pull : un pull rangé en Chemise
//    (mauvais type dans la référence) est signalé ;
//  - les pulls sont toujours du S au 4XL : un pull en S au 3XL est signalé.
//
// Le module est PUR : la base (`CoherenceBase`) est calculée côté serveur depuis les
// produits Texas déposés, le contrôle tourne dans le navigateur.

import type { LearnArticle, TexasLine } from "./deduction";
import { referenceType, sizeKey } from "./deduction";
import { norm, type RefItem, type RefList } from "./referentiels";

type Counts = Record<string, number>;

export interface WordProfile {
  n: number;
  famStat: Counts;
  /** Clé « FAMILLE/SOUS-FAMILLE » : une sous-famille n'a de sens que dans sa famille. */
  sFamStat: Counts;
}

export interface TypeProfile {
  /** « gamme|début|fin » → nombre de produits (saisons récentes si assez, sinon tout). */
  sizes: Counts;
  sizesScope: "recent" | "all";
  /** Poids (kg) médian des produits du type, et nombre de produits pesés. */
  poidsMedian: number | null;
  poidsN: number;
}

export interface CoherenceBase {
  byWord: Record<string, WordProfile>;
  byType: Record<string, TypeProfile>;
}

export const EMPTY_COHERENCE: CoherenceBase = { byWord: {}, byType: {} };

/** Mots du titre qui ne disent rien du produit. */
const STOP = new Set([
  "avec", "sans", "pour", "les", "des", "une", "aux", "sur", "dans", "par", "homme", "femme", "unie", "uni",
  "the", "and", "with", "col", "coloris", "couleur", "fil", "bord", "bas", "haut",
]);

/** Mots significatifs d'un titre, au singulier, sans doublon. */
export function titleWords(label: string): string[] {
  const out = new Set<string>();
  for (const w of norm(label).split(/[^a-z0-9]+/)) {
    if (w.length < 3 || /^\d+$/.test(w)) continue;
    const s = w.replace(/[sx]$/, "");
    if (s.length >= 3 && !STOP.has(s) && !STOP.has(w)) out.add(s);
  }
  return [...out];
}

const add = (c: Counts, k: string) => {
  if (k) c[k] = (c[k] ?? 0) + 1;
};
const isEmptyCode = (v: string) => !v || /^0+$/.test(v);

/** Base de comparaison, calculée depuis les produits Texas (ExpPFTar) déposés. */
export function coherenceBase(articles: (LearnArticle & { season: string })[]): CoherenceBase {
  const withFields = articles.filter((a) => a.fields);
  const get = (a: LearnArticle, h: string) => (a.fields?.[h] ?? "").trim();

  const byWord: Record<string, WordProfile> = {};
  for (const a of withFields) {
    const fam = get(a, "Code famille stat");
    const sfam = get(a, "Code sous famille stat");
    if (isEmptyCode(fam)) continue;
    for (const w of titleWords(a.label ?? "")) {
      const p = (byWord[w] ??= { n: 0, famStat: {}, sFamStat: {} });
      p.n++;
      add(p.famStat, fam);
      if (!isEmptyCode(sfam)) add(p.sFamStat, `${fam}/${sfam}`);
    }
  }
  // Un mot vu 1 ou 2 fois ne prouve rien : on allège ce qui part au navigateur.
  for (const w of Object.keys(byWord)) if (byWord[w].n < 3) delete byWord[w];

  const byType: Record<string, TypeProfile> = {};
  const types = new Map<string, (LearnArticle & { season: string })[]>();
  for (const a of withFields) {
    const t = referenceType(a.code);
    if (t) types.set(t, [...(types.get(t) ?? []), a]);
  }
  for (const [t, list] of types) {
    const sizeOf = (a: LearnArticle) => {
      const g = get(a, "Gamme de taille");
      const d = get(a, "Taille début");
      const f = get(a, "Taille fin");
      return g && d && f ? `${g}|${d}|${f}` : "";
    };
    // Les habitudes changent (l'historique « 000 » a des pulls en S au 3XL) : les saisons
    // récentes font foi dès qu'elles ont assez de produits du type.
    const recent = list.filter((a) => a.season !== "000");
    const scope = recent.filter((a) => sizeOf(a)).length >= 5 ? recent : list;
    const sizes: Counts = {};
    for (const a of scope) add(sizes, sizeOf(a));
    const poids = list
      .map((a) => Number(get(a, "Poids").replace(",", ".")))
      .filter((x) => Number.isFinite(x) && x > 0)
      .sort((x, y) => x - y);
    byType[t] = {
      sizes,
      sizesScope: scope === recent ? "recent" : "all",
      poidsMedian: poids.length ? poids[Math.floor(poids.length / 2)] : null,
      poidsN: poids.length,
    };
  }
  return { byWord, byType };
}

// ─── Contrôle ───────────────────────────────────────────────────────────────

export type CoherenceTopic = "categorie" | "tailles" | "poids" | "prix" | "matiere";

export const COHERENCE_TOPIC_LABEL: Record<CoherenceTopic, string> = {
  categorie: "Catégorie",
  tailles: "Tailles",
  poids: "Poids",
  prix: "Prix",
  matiere: "Matière",
};

export interface CoherenceFinding {
  key: string;
  code: string;
  libelle: string;
  row: number;
  topic: CoherenceTopic;
  /** Ce qu'a le produit. */
  value: string;
  /** Ce qu'on voit d'habitude. */
  usual: string;
  /** D'où vient l'habitude, en clair. */
  why: string;
  /** Comparé à Texas (produits déjà créés) ou aux autres produits de la sheet. */
  source: "Texas" | "Sheet";
}

const pct = (n: number, total: number) => `${Math.round((100 * n) / total)} %`;
const top = (c: Counts): [string, number, number] => {
  const total = Object.values(c).reduce((s, x) => s + x, 0);
  const [k, n] = Object.entries(c).sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  return [k, n, total];
};

/** Seuils : l'habitude doit être nette, et le produit vraiment à part. */
const MIN_N = 5;
const DOMINANT = 0.7;
const RARE = 0.1;
const SUPPORT = 0.2;

export function coherence({
  lines,
  base,
  lists = {},
}: {
  lines: TexasLine[];
  base: CoherenceBase;
  lists?: Partial<Record<RefList, RefItem[]>>;
}): CoherenceFinding[] {
  const out: CoherenceFinding[] = [];
  const famLabel = (code: string) => lists.FAMSTAT?.find((x) => x.code === code)?.label;
  const sFamLabel = (code: string) => lists.SFAMSTAT?.find((x) => x.code === code)?.label;
  const catName = (k: string) => {
    const [f, s] = k.split("/");
    const name = [famLabel(f), s ? sFamLabel(s) : ""].filter(Boolean).join(" / ");
    return name ? `${k} (${name})` : k;
  };
  const gammes = lists.GTAILLE ?? [];
  const sizeName = (k: string) => {
    const [g, d, f] = k.split("|");
    const sizes = gammes.find((x) => x.code === g)?.sizes;
    const a = sizes?.[Number(d) - 1];
    const b = sizes?.[Number(f) - 1];
    return a && b ? (a === b ? a : `${a} au ${b}`) : `gamme ${g} ${d} à ${f}`;
  };
  // Deux gammes peuvent porter les mêmes tailles : on compare les LIBELLÉS (S au 4XL).
  const sizeLabelKey = (k: string) => sizeKey(sizeName(k));

  const ok = (l: TexasLine) => l.fields.code.value && l.source;
  const used = lines.filter(ok);
  const base1 = (l: TexasLine) => ({ key: l.key, code: l.fields.code.value, libelle: l.fields.libelle.value, row: l.source.row });
  const title = (l: TexasLine) => l.source.designation || l.fields.libelle.value;

  // Profils de la sheet elle-même (pour « même au sein du tableau »).
  const sheetWord: Record<string, WordProfile> = {};
  const sheetType: Record<string, Counts> = {};
  for (const l of used) {
    const fam = l.fields.famStat.value;
    const sfam = l.fields.sFamStat.value;
    if (fam)
      for (const w of titleWords(title(l))) {
        const p = (sheetWord[w] ??= { n: 0, famStat: {}, sFamStat: {} });
        p.n++;
        add(p.famStat, fam);
        if (sfam) add(p.sFamStat, `${fam}/${sfam}`);
      }
    const sk = sizeOfLine(l);
    if (l.type && sk) add((sheetType[l.type] ??= {}), sizeLabelKey(sk));
  }

  for (const l of used) {
    const words = titleWords(title(l));
    const fam = l.fields.famStat.value;
    const sfam = l.fields.sFamStat.value;

    // 1. Catégorie : le titre dit « pull », la référence range le produit ailleurs.
    if (fam) {
      const check = (field: "famStat" | "sFamStat", mine: string) => {
        const against = (profiles: Record<string, WordProfile>, minN: number, dominant: number) => {
          let best: { w: string; k: string; n: number; total: number } | null = null;
          for (const w of words) {
            const p = profiles[w];
            if (!p) continue;
            const c = p[field];
            const total = Object.values(c).reduce((s, x) => s + x, 0);
            if (total < 3) continue;
            // Un mot du titre qui va déjà avec ce rangement : rien à redire.
            if ((c[mine] ?? 0) / total >= SUPPORT) return null;
            const [k, n] = top(c);
            if (total >= minN && n / total >= dominant && (c[mine] ?? 0) / total < RARE && (!best || n > best.n))
              best = { w, k, n, total };
          }
          return best;
        };
        return { texas: against(base.byWord, MIN_N, DOMINANT), sheet: against(sheetWord, 3, 0.75) };
      };
      let r = check("famStat", fam);
      if (!r.texas && !r.sheet && sfam) r = check("sFamStat", `${fam}/${sfam}`);
      const value = catName(sfam ? `${fam}/${sfam}` : fam);
      if (r.texas)
        out.push({
          ...base1(l),
          topic: "categorie",
          value,
          usual: catName(r.texas.k),
          why: `Dans Texas, ${r.texas.n} des ${r.texas.total} produits avec « ${r.texas.w} » dans le titre sont en ${catName(r.texas.k)} (${pct(r.texas.n, r.texas.total)}). Le rangement vient du type ${l.type || "?"} de la référence : vérifier la référence ou le titre.`,
          source: "Texas",
        });
      else if (r.sheet)
        out.push({
          ...base1(l),
          topic: "categorie",
          value,
          usual: catName(r.sheet.k),
          why: `Dans la sheet, ${r.sheet.n} des ${r.sheet.total} produits avec « ${r.sheet.w} » dans le titre sont en ${catName(r.sheet.k)}.`,
          source: "Sheet",
        });
    }

    // 2. Tailles : par type de produit (les pulls sont du S au 4XL).
    const sk = sizeOfLine(l);
    if (l.type && sk) {
      const mineLabel = sizeLabelKey(sk);
      const tp = base.byType[l.type];
      let flagged = false;
      if (tp) {
        const byLabel: Counts = {};
        for (const [k, n] of Object.entries(tp.sizes)) byLabel[sizeLabelKey(k)] = (byLabel[sizeLabelKey(k)] ?? 0) + n;
        const [k, n, total] = top(byLabel);
        const raw = Object.keys(tp.sizes).find((x) => sizeLabelKey(x) === k) ?? k;
        if (total >= MIN_N && n / total >= DOMINANT && (byLabel[mineLabel] ?? 0) / total < RARE) {
          flagged = true;
          out.push({
            ...base1(l),
            topic: "tailles",
            value: sizeName(sk),
            usual: sizeName(raw),
            why: `Dans Texas, ${n} des ${total} produits de type ${l.type}${tp.sizesScope === "recent" ? " (saisons récentes)" : ""} sont en ${sizeName(raw)}. Tailles de la sheet : « ${l.source.sizes || "?"} ».`,
            source: "Texas",
          });
        }
      }
      const st = sheetType[l.type];
      if (!flagged && st) {
        const [k, n, total] = top(st);
        if (total >= 3 && n / total >= 2 / 3 && k !== mineLabel && (st[mineLabel] ?? 0) === 1) {
          const other = used.find((o) => o.type === l.type && sizeOfLine(o) && sizeLabelKey(sizeOfLine(o)) === k);
          out.push({
            ...base1(l),
            topic: "tailles",
            value: sizeName(sk),
            usual: other ? sizeName(sizeOfLine(other)) : k,
            why: `Dans la sheet, ${n} des ${total} produits de type ${l.type} ont d'autres tailles. Tailles de la sheet : « ${l.source.sizes || "?"} ».`,
            source: "Sheet",
          });
        }
      }
    }

    // 3. Poids : un zéro de trop ou de moins (2 000 g au lieu de 200 g).
    const kg = Number(l.fields.poids.value.replace(",", "."));
    const tp = l.type ? base.byType[l.type] : undefined;
    if (kg > 0 && tp?.poidsMedian && tp.poidsN >= MIN_N) {
      const ratio = kg / tp.poidsMedian;
      if (ratio > 2.5 || ratio < 0.4)
        out.push({
          ...base1(l),
          topic: "poids",
          value: `${kg} kg`,
          usual: `≈ ${tp.poidsMedian} kg`,
          why: `Poids habituel d'un produit de type ${l.type} dans Texas : ${tp.poidsMedian} kg (médiane de ${tp.poidsN} produits). Ici ${ratio > 1 ? `${ratio.toFixed(1)} fois plus` : `${(1 / ratio).toFixed(1)} fois moins`}.`,
          source: "Texas",
        });
    }

    // 4. Matière : le titre annonce une matière absente de la composition.
    for (const m of materialsOf(title(l), fam)) {
      const compo = norm(l.source.composition);
      if (compo && !m.re.test(compo))
        out.push({
          ...base1(l),
          topic: "matiere",
          value: l.source.composition,
          usual: `avec ${m.name}`,
          why: `Le titre annonce « ${m.word} », mais la composition de la sheet ne contient pas de ${m.name}.`,
          source: "Sheet",
        });
    }
  }

  // 5. Prix : les coefficients entre tarifs sont presque fixes dans une collection.
  out.push(...priceFindings(used, base1));

  const order: CoherenceTopic[] = ["categorie", "tailles", "poids", "matiere", "prix"];
  return out.sort((a, b) => order.indexOf(a.topic) - order.indexOf(b.topic) || a.row - b.row);
}

function sizeOfLine(l: TexasLine): string {
  const g = l.fields.gamme.value;
  const d = l.fields.tailleDebut.value;
  const f = l.fields.tailleFin.value;
  const ok = [l.fields.gamme, l.fields.tailleDebut, l.fields.tailleFin].every((x) => x.status !== "missing");
  return ok && g && d && f ? `${g}|${d}|${f}` : "";
}

const MATERIALS: { words: string[]; name: string; re: RegExp; skipFam?: string[] }[] = [
  { words: ["lambswool", "laine", "merino", "merinos", "wool"], name: "laine", re: /laine|wool|lambswool|merino|agneau|\bwo\b|\bwv\b|\bwm\b/ },
  // « cachemire » sur une chemise = le motif, pas la matière.
  { words: ["cachemire", "cashmere"], name: "cachemire", re: /cachemire|cashmere|\bws\b|\bca\b/, skipFam: ["CHE", "ACC"] },
  { words: ["coton", "cotton"], name: "coton", re: /coton|cotton|\bco\b/ },
  { words: ["lin", "linen"], name: "lin", re: /\blin\b|linen|\bli\b/ },
  { words: ["soie", "silk"], name: "soie", re: /soie|silk|\bse\b/ },
  { words: ["cuir", "nubuck", "daim", "suede"], name: "cuir", re: /cuir|leather|nubuck|daim|suede|peau|agneau|vachette|chevre/ },
];

function materialsOf(label: string, fam: string): { word: string; name: string; re: RegExp }[] {
  const words = new Set(norm(label).split(/[^a-z0-9]+/));
  const out: { word: string; name: string; re: RegExp }[] = [];
  for (const m of MATERIALS) {
    if (m.skipFam?.includes(fam)) continue;
    const w = m.words.find((x) => words.has(x));
    if (w) out.push({ word: w, name: m.name, re: m.re });
  }
  return out;
}

/** Paires de tarifs dont le rapport est un coefficient de collection. */
const PRICE_PAIRS: [string, string, string][] = [
  ["001", "000", "prix conseillé 001 / wholesale 000"],
  ["004", "002", "prix conseillé EU 004 / wholesale EU 002"],
  ["002", "000", "wholesale EU 002 / wholesale 000"],
  ["000", "ACH", "wholesale 000 / achat ACH"],
];

function priceFindings(
  lines: TexasLine[],
  base1: (l: TexasLine) => { key: string; code: string; libelle: string; row: number }
): CoherenceFinding[] {
  const out: CoherenceFinding[] = [];
  const price = (l: TexasLine, t: string) => {
    const v = Number((l.prices.find((p) => p.tarif === t)?.value ?? "").replace(",", "."));
    return v > 0 ? v : null;
  };
  for (const [a, b, label] of PRICE_PAIRS) {
    const ratios = lines
      .map((l) => ({ l, pa: price(l, a), pb: price(l, b) }))
      .filter((x): x is { l: TexasLine; pa: number; pb: number } => x.pa !== null && x.pb !== null)
      .map((x) => ({ ...x, r: x.pa / x.pb }));
    if (ratios.length < MIN_N) continue;
    const sorted = ratios.map((x) => x.r).sort((x, y) => x - y);
    const median = sorted[Math.floor(sorted.length / 2)];
    // Les coefficients de vente sont fixes (±15 %) ; la marge sur achat varie davantage
    // (on ne signale qu'un écart du simple au double : 0,50 € d'achat pour 56 € de gros).
    const tol = (r: number) => (b === "ACH" ? r / median > 2 || r / median < 0.5 : Math.abs(r / median - 1) > 0.15);
    for (const x of ratios) {
      if (!tol(x.r)) continue;
      out.push({
        ...base1(x.l),
        topic: "prix",
        value: `${x.pa} / ${x.pb} = coef. ${x.r.toFixed(2)}`,
        usual: `coef. ≈ ${median.toFixed(2)}`,
        why: `Rapport ${label} : ${x.r.toFixed(2)} ici, ${median.toFixed(2)} d'habitude dans la sheet (médiane de ${ratios.length} produits). Erreur de saisie possible sur l'un des deux prix.`,
        source: "Sheet",
      });
    }
  }
  // Prix d'achat au-dessus du prix de gros : marge négative.
  for (const l of lines) {
    const ach = price(l, "ACH");
    const ws = price(l, "000");
    if (ach !== null && ws !== null && ach >= ws)
      out.push({
        ...base1(l),
        topic: "prix",
        value: `achat ${ach} ≥ wholesale ${ws}`,
        usual: "achat < wholesale",
        why: "Le prix d'achat (ACH) est supérieur ou égal au prix wholesale (000) : marge nulle ou négative.",
        source: "Sheet",
      });
  }
  return out;
}

/** Feuilles Excel de l'export : une ligne par incohérence. */
export function coherenceSheet(findings: CoherenceFinding[]): string[][] {
  return [
    ["Référence", "Libellé", "Ligne sheet", "Sujet", "Ce produit", "D'habitude", "Comparé à", "Pourquoi"],
    ...findings.map((f) => [f.code, f.libelle, String(f.row), COHERENCE_TOPIC_LABEL[f.topic], f.value, f.usual, f.source, f.why]),
  ];
}
