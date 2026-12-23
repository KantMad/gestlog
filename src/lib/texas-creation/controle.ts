// Contrôle APRÈS IMPORT : compare la Google Sheet collection (ce que GestLog en déduit, avec
// les corrections faites à l'écran) à ce qui est réellement dans Texas, d'après un export
// Texas de la saison (ExpPFTar : produits, tarifs, couleurs) et, si on le dépose, l'export
// des descriptions (ExpPFComplements). Tout tourne dans le navigateur.
//
// On vérifie :
//  - que chaque produit de la sheet est dans Texas (et rien en trop dans la saison) ;
//  - que chaque information correspond (familles, tailles, composition, douane, origine,
//    poids, fournisseur, couleurs, prix taille par taille, descriptions) ;
//  - que rien n'est resté vide dans Texas (champs laissés vides à la génération : NCEE,
//    composition, origine, fournisseur… à compléter après l'import) ;
//  - la cohérence des fiches Texas (codes connus des listes Texas, tailles dans la gamme,
//    libellé ≤ 40 caractères, prix d'achat < prix de gros < prix public).

import { type LineField, type TexasLine, LIBELLE_MAX, priceValue, TARIF_LABELS } from "./deduction";
import { cell, norm, type RefItem, type RefList } from "./referentiels";

/** produit = produit entier introuvable dans Texas ; absent = le produit y est, mais il lui
 *  manque une couleur, un prix ou une description ; ecart = valeur différente ;
 *  vide = information manquante dans Texas ; incoherent = fiche Texas incohérente ;
 *  info = pour information. */
export type ControleLevel = "produit" | "absent" | "ecart" | "vide" | "incoherent" | "info";

export const CONTROLE_LEVEL_LABEL: Record<ControleLevel, string> = {
  produit: "Produit absent",
  absent: "Info absente",
  ecart: "Différent",
  vide: "Vide dans Texas",
  incoherent: "Incohérent",
  info: "Information",
};

export interface ControleFinding {
  code: string;
  libelle: string;
  level: ControleLevel;
  /** Ce qui est contrôlé : « Famille stat », « Couleurs », « Prix 000 »… */
  what: string;
  /** Valeur attendue (sheet / GestLog). */
  expected: string;
  /** Valeur trouvée dans Texas. */
  texas: string;
  note?: string;
}

export interface ControleResult {
  findings: ControleFinding[];
  /** Produits de la sheet contrôlés / trouvés dans Texas / sans aucune remarque. */
  checked: number;
  found: number;
  clean: number;
  /** Produits Texas de la saison (et de la collection) lus dans l'export. */
  texasCount: number;
  /** Produits barrés dans la sheet mais présents dans Texas : laissés hors comparaison. */
  struckInTexas: string[];
  /** Produits de la saison dans Texas, absents de la sheet (à y ajouter, cf. `versSheet`). */
  extraCodes: string[];
  /** L'export produits contient-il des lignes de tarif (prix) ? */
  hasPrices: boolean;
  /** Tarifs présents sur au moins un produit de la saison dans l'export. */
  exportTarifs: string[];
  /** Tarifs attendus par la sheet mais présents sur AUCUN produit de l'export : export limité
   *  à certains tarifs, ou tarif jamais créé. On ne peut pas trancher : dit une seule fois,
   *  pas produit par produit. */
  uncheckedTarifs: string[];
  /** Un export des descriptions a-t-il été fourni ? */
  hasDescriptions: boolean;
}

/** Une ligne d'export Texas, par en-tête exact. */
export type TexasRow = Record<string, string>;

/** Lignes d'un export (1re ligne = en-têtes) → objets par en-tête ; « » (un espace) = vide. */
export function exportRows(rows: unknown[][]): TexasRow[] {
  const headers = (rows[0] ?? []).map((h) => (h === null || h === undefined ? "" : String(h)));
  return rows.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, cell(r?.[i])]).filter(([h]) => h)));
}

/** Export produits (ExpPFTar) ? Export descriptions (ExpPFComplements) ? */
export function exportKind(rows: unknown[][]): "PRODUITS" | "DESCRIPTIONS" | null {
  const h = (rows[0] ?? []).map((x) => norm(String(x ?? "")));
  if (h.includes("code saison") && h.includes("code produit") && h.includes("code famille compta")) return "PRODUITS";
  if (h.includes("code produit") && h.includes("code langue") && h.includes("description")) return "DESCRIPTIONS";
  return null;
}

const FIELD_COLUMN: Partial<Record<LineField, { col: string; label: string; list?: RefList }>> = {
  libelle: { col: "Libellé 1", label: "Libellé" },
  famStat: { col: "Code famille stat", label: "Famille stat", list: "FAMSTAT" },
  sFamStat: { col: "Code sous famille stat", label: "Sous-famille stat", list: "SFAMSTAT" },
  famCpta: { col: "Code famille compta", label: "Famille compta", list: "FAMCPTA" },
  gamme: { col: "Gamme de taille", label: "Gamme de tailles", list: "GTAILLE" },
  tailleDebut: { col: "Taille début", label: "Taille début" },
  tailleFin: { col: "Taille fin", label: "Taille fin" },
  composition: { col: "Code composition", label: "Composition", list: "COMPOSIT" },
  ncee: { col: "Code interne NCEE", label: "Code douane (NCEE)" },
  origine: { col: "Code origine", label: "Origine", list: "ORIGINE" },
  poids: { col: "Poids", label: "Poids" },
  fournisseur: { col: "Code fournisseur", label: "Fournisseur" },
};

/** Champs qui doivent être remplis dans Texas. */
const REQUIRED: LineField[] = ["famStat", "sFamStat", "famCpta", "gamme", "composition", "ncee", "origine", "poids", "fournisseur"];
/** Champs où « 000 » / « 0 » veut dire « non renseigné » (pour les autres, 000 est un vrai
 *  code : gamme 000 = mono taille…). */
const ZERO_IS_EMPTY: LineField[] = ["ncee", "origine", "poids"];

const isEmpty = (k: LineField, v: string) => !v.trim() || (ZERO_IS_EMPTY.includes(k) && /^0+([.,]0+)?$/.test(v.trim()));
const num = (v: string) => Number(String(v).replace(",", "."));
const sameNumber = (a: string, b: string) => Math.abs(num(a) - num(b)) < 0.005;

/** « 001-Blanc§§752-Bleu marine§§ » → codes. */
export function colorCodes(v: string): string[] {
  return v
    .split("§§")
    .map((x) => x.trim().split("-")[0].trim())
    .filter(Boolean);
}

/** Description Texas : entre guillemets, retours à la ligne variables → texte comparable. */
const descKey = (s: string) => norm(s.replace(/^"|"$/g, "").replace(/""/g, '"')).replace(/\s+/g, " ").replace(/[ .]+$/, "");

export const PRICE_COLS = Array.from({ length: 16 }, (_, i) => `Prix ${i + 1}${i === 0 ? "ère" : "ème"} taille`);

/** Prix attendus taille par taille pour un tarif (position 1-based → prix). */
function expectedPrices(l: TexasLine, tarif: string): Map<number, string> {
  const p = l.prices.find((x) => x.tarif === tarif);
  const m = new Map<number, string>();
  if (!p?.value) return m;
  const debut = Number(l.fields.tailleDebut.value) || 1;
  const fin = Number(l.fields.tailleFin.value) || debut;
  for (let n = debut; n <= fin && n <= 16; n++) {
    const v = p.bySize ? p.bySize[n - 1] : p.value;
    if (v) m.set(n, v);
  }
  return m;
}

export interface ControleInput {
  lines: TexasLine[];
  /** Saison Texas (W27, TDH) et collection (W27 : « Libellé 2 », marque TDH). */
  season: string;
  collection: string;
  brand: string;
  /** Références entièrement BARRÉES dans la sheet : retirées de la comparaison. */
  struck?: string[];
  products: TexasRow[];
  descriptions?: TexasRow[];
  /** Listes Texas déposées dans Référentiels (pour la cohérence des codes). */
  lists?: Partial<Record<RefList, RefItem[]>>;
}

export function controle({ lines, season, collection, brand, struck = [], products, descriptions, lists = {} }: ControleInput): ControleResult {
  const S = season.trim().toUpperCase();
  const C = collection.trim().toUpperCase() || S;
  const findings: ControleFinding[] = [];

  // Produits Texas de la saison (pour TDH : de la collection, rangée en « Libellé 2 »).
  const inScope = (r: TexasRow) =>
    (r["Code saison"] ?? "").toUpperCase() === S && (S === C || !(r["Libellé 2"] ?? "").trim() || (r["Libellé 2"] ?? "").toUpperCase() === C);
  const byCode = new Map<string, TexasRow[]>();
  for (const r of products) {
    const code = (r["Code produit"] ?? "").toUpperCase();
    if (!code) continue;
    byCode.set(code, [...(byCode.get(code) ?? []), r]);
  }
  const hasPrices = products.some((r) => (r["Tarif-Saison tarif"] ?? "").trim());
  const exportTarifs = [
    ...new Set(
      products
        .filter((r) => (r["Code saison"] ?? "").toUpperCase() === S)
        .map((r) => (r["Tarif-Saison tarif"] ?? "").split("-")[0].trim())
        .filter(Boolean)
    ),
  ].sort();
  const unchecked = new Set<string>();
  const known = (list: RefList, code: string) => {
    const items = lists[list];
    return !items?.length || items.some((x) => x.code === code);
  };

  // Descriptions Texas : code produit (sans le préfixe de 3 caractères) → langue → texte.
  const desc = new Map<string, Record<string, string>>();
  for (const r of descriptions ?? []) {
    const full = (r["Code Produit"] ?? "").toUpperCase();
    if (full.length <= 3) continue;
    if (full.slice(0, 3) !== S) continue;
    const code = full.slice(3);
    desc.set(code, { ...(desc.get(code) ?? {}), [(r["Code Langue"] ?? "").toUpperCase()]: r["Description"] ?? "" });
  }

  const sheetCodes = new Set<string>();
  let found = 0;
  const flagged = new Set<string>();
  for (const l of lines) {
    const code = l.fields.code.value.toUpperCase();
    if (!code) continue;
    sheetCodes.add(code);
    const add = (f: Omit<ControleFinding, "code" | "libelle">) => {
      findings.push({ code, libelle: l.fields.libelle.value, ...f });
      if (f.level !== "info") flagged.add(code);
    };
    const all = byCode.get(code) ?? [];
    const rows = all.filter((r) => (r["Code saison"] ?? "").toUpperCase() === S);
    if (!rows.length) {
      const other = [...new Set(all.map((r) => r["Code saison"]))].filter(Boolean);
      add(
        other.length
          ? { level: "info", what: "Produit", expected: `saison ${S}`, texas: `saison ${other.join(", ")}`, note: "Le produit existe dans Texas, mais dans une autre saison." }
          : { level: "produit", what: "Produit", expected: "présent", texas: "absent", note: "Produit de la sheet introuvable dans l'export Texas de la saison." }
      );
      continue;
    }
    found++;
    const t = rows[0];

    // En-tête produit : saison, collection, marque.
    if (S !== C && (t["Libellé 2"] ?? "").toUpperCase() !== C) add({ level: "ecart", what: "Libellé 2 (collection)", expected: C, texas: t["Libellé 2"] || "(vide)" });
    if (brand && (t["Code marque"] ?? "") !== brand) add({ level: "ecart", what: "Marque", expected: brand, texas: t["Code marque"] || "(vide)" });

    // Champs de la fiche.
    for (const [k, def] of Object.entries(FIELD_COLUMN) as [LineField, NonNullable<(typeof FIELD_COLUMN)[LineField]>][]) {
      const f = l.fields[k];
      const tv = (t[def.col] ?? "").trim();
      const empty = isEmpty(k, tv);
      if (empty) {
        if (REQUIRED.includes(k) || k === "libelle")
          add({
            level: "vide",
            what: def.label,
            expected: f.value || "(inconnu)",
            texas: tv || "(vide)",
            note: f.value ? "À compléter dans Texas." : "Inconnu de GestLog aussi : à renseigner dans Texas (et dans la sheet).",
          });
        continue;
      }
      if (def.list && !known(def.list, tv)) add({ level: "incoherent", what: def.label, expected: f.value, texas: tv, note: "Code absent de la liste Texas déposée dans Référentiels." });
      if (!f.value || f.status === "missing") continue; // GestLog ne savait pas : Texas fait foi.
      const same = k === "poids" ? sameNumber(f.value, tv) : k === "libelle" ? norm(f.value) === norm(tv) : f.value.toUpperCase() === tv.toUpperCase();
      if (!same)
        add({
          level: "ecart",
          what: def.label,
          expected: f.value,
          texas: tv,
          note: f.status === "guess" ? `Valeur GestLog devinée (${f.note ?? "à relire"}) : vérifier laquelle est juste.` : f.note === "saisi à la main" ? "Valeur saisie à la main dans GestLog." : undefined,
        });
    }

    // Cohérence de la fiche Texas.
    const lib = t["Libellé 1"] ?? "";
    if (lib.length > LIBELLE_MAX) add({ level: "incoherent", what: "Libellé", expected: `${LIBELLE_MAX} caractères au plus`, texas: `${lib.length} caractères` });
    const g = lists.GTAILLE?.find((x) => x.code === t["Gamme de taille"]);
    const deb = Number(t["Taille début"]), fin = Number(t["Taille fin"]);
    if (deb && fin && (deb > fin || (g?.sizes?.length && fin > g.sizes.length)))
      add({ level: "incoherent", what: "Tailles", expected: g?.sizes?.length ? `1 à ${g.sizes.length} (gamme ${g.code})` : "début ≤ fin", texas: `${deb} à ${fin}` });

    // Couleurs.
    const want = l.colors.map((c) => c.code).filter(Boolean);
    const got = new Set(rows.flatMap((r) => colorCodes(r["Coloris spécifique (Code1-Libellé1 §§ Code2-Libellé2 §§ ...)"] ?? Object.entries(r).find(([h]) => h.startsWith("Coloris spécifique"))?.[1] ?? "")));
    const missingColors = want.filter((c) => !got.has(c));
    const extraColors = [...got].filter((c) => !want.includes(c));
    if (!got.size && want.length) add({ level: "vide", what: "Couleurs", expected: want.join(", "), texas: "(aucune)" });
    else {
      if (missingColors.length) add({ level: "absent", what: "Couleurs", expected: missingColors.join(", "), texas: [...got].join(", "), note: "Couleur(s) de la sheet absente(s) dans Texas." });
      if (extraColors.length) add({ level: "ecart", what: "Couleurs", expected: want.join(", "), texas: extraColors.join(", "), note: "Couleur(s) dans Texas absente(s) de la sheet (barrée(s) ?)." });
      for (const c of extraColors) if (!known("COLORIS", c)) add({ level: "incoherent", what: "Couleurs", expected: "", texas: c, note: "Code couleur absent de la liste Texas." });
    }

    // Prix, tarif par tarif, taille par taille.
    if (hasPrices) {
      const byTarif = new Map<string, TexasRow>();
      for (const r of rows) {
        const tarif = (r["Tarif-Saison tarif"] ?? "").split("-")[0].trim();
        if (tarif) byTarif.set(tarif, r);
      }
      const gotPrice = (tarif: string) => {
        const r = byTarif.get(tarif);
        const m = new Map<number, string>();
        if (r) PRICE_COLS.forEach((h, i) => {
          const v = priceValue(r[h]);
          if (v) m.set(i + 1, v);
        });
        return m;
      };
      const noTarif: { tarif: string; text: string }[] = [];
      for (const p of l.prices) {
        const exp = expectedPrices(l, p.tarif);
        if (!exp.size) continue;
        const r = byTarif.get(p.tarif);
        const what = `Prix ${p.tarif}`;
        if (!r && !exportTarifs.includes(p.tarif)) {
          unchecked.add(p.tarif);
          continue;
        }
        if (!r) {
          noTarif.push({ tarif: p.tarif, text: `${p.tarif}${TARIF_LABELS[p.tarif] ? ` ${TARIF_LABELS[p.tarif]}` : ""} : ${p.split ?? p.value}` });
          continue;
        }
        const tarifSeason = (r["Tarif-Saison tarif"] ?? "").split("-")[1]?.trim().toUpperCase();
        if (tarifSeason && tarifSeason !== S) add({ level: "incoherent", what, expected: `${p.tarif}-${S}`, texas: r["Tarif-Saison tarif"] });
        const gp = gotPrice(p.tarif);
        // Écarts regroupés : « 19.37 au lieu de 23 (tailles 1 à 6) ».
        const groups = new Map<string, number[]>();
        const holes: number[] = [];
        for (const [n, v] of exp) {
          const tv = gp.get(n);
          if (!tv) holes.push(n);
          else if (!sameNumber(v, tv)) groups.set(`${tv} au lieu de ${v}`, [...(groups.get(`${tv} au lieu de ${v}`) ?? []), n]);
        }
        const sizes = (ns: number[]) => (ns.length === 1 ? `taille ${ns[0]}` : ns.length === ns[ns.length - 1] - ns[0] + 1 ? `tailles ${ns[0]} à ${ns[ns.length - 1]}` : `tailles ${ns.join(", ")}`);
        const diffs = [...groups].map(([k, ns]) => `${k} (${sizes(ns)})`);
        if (holes.length) add({ level: "vide", what, expected: p.split ?? p.value, texas: `pas de prix taille${holes.length > 1 ? "s" : ""} ${holes.join(", ")}` });
        if (diffs.length) add({ level: "ecart", what, expected: p.split ?? p.value, texas: diffs.join(" ; ") });
      }
      if (noTarif.length)
        add({
          level: "absent",
          what: `Prix manquant${noTarif.length > 1 ? "s" : ""} : ${noTarif.map((x) => x.tarif).join(", ")}`,
          expected: noTarif.map((x) => x.text).join(" · "),
          texas: byTarif.size ? `seulement ${[...byTarif.keys()].join(", ")}` : "(aucun tarif)",
          note: "Prix remplis dans la sheet, à créer dans Texas.",
        });
      // Cohérence : achat < gros < public, sur la 1re taille.
      const first = (tarif: string) => gotPrice(tarif).values().next().value as string | undefined;
      const ach = first("ACH"), gros = first("000"), pvc = first("001");
      if (ach && gros && num(ach) >= num(gros)) add({ level: "incoherent", what: "Prix", expected: "achat < prix de gros", texas: `ACH ${ach} ≥ 000 ${gros}` });
      if (gros && pvc && num(gros) >= num(pvc)) add({ level: "incoherent", what: "Prix", expected: "prix de gros < prix public", texas: `000 ${gros} ≥ 001 ${pvc}` });
    }

    // Descriptions.
    if (descriptions) {
      const d = desc.get(code) ?? {};
      for (const [lang, label, text] of [
        ["FRA", "Description FR", l.descriptionFr],
        ["ANG", "Description EN", l.descriptionEn],
      ] as const) {
        const tv = (d[lang] ?? "").trim();
        if (!tv || !descKey(tv)) {
          if (text.trim() || lang === "FRA") add({ level: text.trim() ? "absent" : "vide", what: label, expected: text.trim() ? "présente" : "(vide dans la sheet)", texas: "(absente)" });
        } else if (text.trim() && descKey(tv) !== descKey(text)) {
          add({ level: "ecart", what: label, expected: text.trim().split(/\r?\n/)[0], texas: tv.replace(/^"/, "").split(/\r?\n/)[0], note: "Texte différent de la sheet (1re ligne affichée)." });
        }
      }
    }
  }

  // Produits de la saison dans Texas mais pas dans la sheet.
  const struckCodes = new Set(struck.map((x) => x.toUpperCase().replace(/\s+/g, "")));
  const struckInTexas: string[] = [];
  const extraCodes: string[] = [];
  let texasCount = 0;
  for (const [code, rows] of byCode) {
    const r = rows.find(inScope);
    if (!r) continue;
    if (struckCodes.has(code) && !sheetCodes.has(code)) {
      struckInTexas.push(code);
      continue;
    }
    texasCount++;
    if (!sheetCodes.has(code)) {
      extraCodes.push(code);
      findings.push({ code, libelle: r["Libellé 1"] ?? "", level: "info", what: "Produit", expected: "absent de la sheet", texas: "présent", note: "Produit de la saison dans Texas, absent de la sheet." });
    }
  }

  const checked = lines.filter((l) => l.fields.code.value).length;
  const ORDER: Record<ControleLevel, number> = { produit: 0, absent: 1, ecart: 2, vide: 3, incoherent: 4, info: 5 };
  findings.sort((a, b) => ORDER[a.level] - ORDER[b.level] || a.code.localeCompare(b.code));
  return { findings, checked, found, clean: found - [...flagged].filter((c) => byCode.has(c)).length, texasCount, struckInTexas, extraCodes, hasPrices, exportTarifs, uncheckedTarifs: [...unchecked].sort(), hasDescriptions: !!descriptions };
}

/** Feuilles Excel du rapport de contrôle (à transmettre). */
export function controleSheets(r: ControleResult): { name: string; rows: string[][] }[] {
  const detail = [["Référence", "Libellé", "Résultat", "Contrôle", "Attendu (sheet)", "Dans Texas", "Remarque"]];
  for (const f of r.findings) detail.push([f.code, f.libelle, CONTROLE_LEVEL_LABEL[f.level], f.what, f.expected, f.texas, f.note ?? ""]);
  const byCode = new Map<string, ControleFinding[]>();
  for (const f of r.findings) byCode.set(f.code, [...(byCode.get(f.code) ?? []), f]);
  const summary = [["Référence", "Libellé", "Pire résultat", "Remarques"]];
  for (const [code, fs] of byCode)
    if (fs[0].level !== "produit") summary.push([code, fs[0].libelle, CONTROLE_LEVEL_LABEL[fs[0].level], fs.map((f) => `${f.what} : ${CONTROLE_LEVEL_LABEL[f.level].toLowerCase()}${f.texas ? ` (${f.texas})` : ""}`).join(" · ")]);
  // Produits entièrement absents : leur propre feuille, et hors de « Par produit ».
  const missing = [["Référence", "Libellé"], ...r.findings.filter((f) => f.level === "produit").map((f) => [f.code, f.libelle])];
  return [
    { name: "Produits absents", rows: missing },
    { name: "Par produit", rows: summary },
    { name: "Détail", rows: detail },
  ];
}
