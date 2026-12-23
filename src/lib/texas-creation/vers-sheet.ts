// Texas → Google Sheet : les produits créés DIRECTEMENT dans Texas (présents dans l'export de
// la saison, absents de la sheet) sont réécrits avec les colonnes de la sheet, dans son ordre,
// pour être collés dessous. Même disposition que la sheet : une ligne par couleur, les infos
// du produit sur la 1re, une ligne vide entre deux produits, et une ligne « tailles + prix »
// en plus quand certaines tailles ont un autre prix. Ce que Texas ne sait pas reste vide.

import type { CollectionBrand } from "./collection";
import { colorCodes, PRICE_COLS, type TexasRow } from "./controle";
import { priceValue, referenceType, tarifColumns, type TexasLine } from "./deduction";
import { norm, type RefItem, type RefList } from "./referentiels";

export type SheetCell = string | number;

export interface SheetProduct {
  code: string;
  libelle: string;
  category: string;
  colors: number;
  /** Lignes prêtes à coller, dans l'ordre exact des colonnes de la sheet. */
  rows: SheetCell[][];
  /** Ce qui reste à compléter ou à relire. */
  notes: string[];
}

export interface VersSheetInput {
  /** Ligne d'en-tête de la sheet, telle quelle (colonnes sans nom comprises). */
  header: unknown[];
  sheetBrand: CollectionBrand;
  /** Produits à écrire (`ControleResult.extraCodes`). */
  codes: string[];
  season: string;
  products: TexasRow[];
  descriptions?: TexasRow[];
  /** Lignes déjà dans la sheet : elles donnent les mots de la sheet (« Marine 752 »…). */
  lines: TexasLine[];
  lists: Partial<Record<RefList, RefItem[]>>;
  /** Tarif Texas → colonne de la sheet (cf. `tarifsOf`). */
  tarifs: Record<string, string>;
}

const EURO_PURCHASE = "paht € fob/cif/ddu";

/** Écriture la plus fréquente dans la sheet pour chaque clé (code Texas). */
function wording(pairs: [string, string][]): Map<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const [k, v] of pairs) {
    if (!k || !v.trim()) continue;
    const m = counts.get(k) ?? new Map<string, number>();
    m.set(v.trim(), (m.get(v.trim()) ?? 0) + 1);
    counts.set(k, m);
  }
  return new Map([...counts].map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1])[0][0]]));
}

const unquote = (s: string) => s.trim().replace(/^"|"$/g, "").replace(/""/g, '"').replace(/\r\n?/g, "\n").trim();

export function versSheet(input: VersSheetInput): SheetProduct[] {
  const { sheetBrand, codes, lines, lists, tarifs } = input;
  const S = input.season.trim().toUpperCase();
  const brand = sheetBrand.toLowerCase();
  const header = Array.from(input.header, (h) => norm(h === null || h === undefined ? "" : String(h)));

  const known = (k: "composition" | "fournisseur", text: (l: TexasLine) => string) =>
    wording(lines.filter((l) => l.fields[k].status === "ok").map((l) => [l.fields[k].value.toUpperCase(), text(l)]));
  const suppliers = known("fournisseur", (l) => l.source.supplier);
  const compositions = known("composition", (l) => l.source.composition);
  const colors = wording(lines.flatMap((l) => l.colors.filter((c) => c.code && c.raw.includes(c.code)).map((c) => [c.code, c.raw] as [string, string])));
  const catByType = wording(lines.map((l) => [l.type, l.source.category]));
  const catByFam = wording(lines.map((l) => [l.fields.famStat.value, l.source.category]));
  const label = (list: RefList, code: string) => lists[list]?.find((x) => x.code === code)?.label.trim() ?? "";

  const desc = new Map<string, string>();
  for (const r of input.descriptions ?? []) {
    const full = (r["Code Produit"] ?? "").toUpperCase();
    if (full.slice(0, 3) === S) desc.set(`${full.slice(3)}|${(r["Code Langue"] ?? "").toUpperCase()}`, unquote(r["Description"] ?? ""));
  }

  const out = codes.flatMap((code): SheetProduct[] => {
    const texas = input.products.filter((r) => (r["Code produit"] ?? "").toUpperCase() === code && (r["Code saison"] ?? "").toUpperCase() === S);
    const t = texas[0];
    if (!t) return [];
    const get = (h: string) => (t[h] ?? "").trim();
    const notes: string[] = [];
    // TDH : la collection est en « Libellé 2 » ; vide, le produit peut être d'une autre saison.
    if (sheetBrand === "TDH" && !get("Libellé 2")) notes.push("collection non précisée dans Texas");
    const blank = () => header.map((): SheetCell => "");
    const put = (row: SheetCell[], col: string, v: SheetCell) => {
      const j = header.indexOf(col); // en-tête en double : la 1re colonne, comme à la lecture
      if (j >= 0 && v !== "") row[j] = v;
    };

    // Tailles : positions dans la gamme → « S au 4XL ».
    const sizes = lists.GTAILLE?.find((x) => x.code === get("Gamme de taille"))?.sizes ?? [];
    const debut = Number(get("Taille début")) || 1;
    const fin = Number(get("Taille fin")) || debut;
    const sizeText = (a: number, b: number) => (sizes.length === 1 ? "TU" : sizes[a - 1] && sizes[b - 1] ? `${sizes[a - 1]} au ${sizes[b - 1]}` : "");
    const allSizes = sizeText(debut, fin);
    if (!allSizes) notes.push("tailles inconnues");

    // Prix : colonne de la sheet → prix par position de taille.
    const byTarif = new Map<string, (string | undefined)[]>();
    for (const r of texas) {
      const tarif = (r["Tarif-Saison tarif"] ?? "").split("-")[0].trim();
      if (tarif) byTarif.set(tarif, PRICE_COLS.map((h) => priceValue(r[h])));
    }
    const priceCols = new Map<string, (string | undefined)[]>();
    for (const [tarif, config] of Object.entries(tarifs)) {
      const p = byTarif.get(tarif);
      if (!p?.slice(debut - 1, fin).some(Boolean)) continue;
      const cols = tarifColumns(config);
      let col = cols[0];
      if (cols.length > 1) {
        // Achat : Texas ne dit pas de quelle colonne vient le prix. Identique au tarif en
        // dollars, il y est déjà ; sinon on le met dans la colonne en euros, à relire.
        const dollars = byTarif.get("ACD");
        if (dollars && p.every((v, i) => v === dollars[i])) continue;
        if (cols.includes(EURO_PURCHASE)) col = EURO_PURCHASE;
        notes.push(`prix d'achat mis dans « ${String(input.header[header.indexOf(col)] ?? col).trim()} », à vérifier`);
      }
      // 001 et 003 (Monde) lisent la même colonne : le 001 l'emporte, le 003 ne sert qu'à défaut.
      const other = priceCols.get(col);
      if (other) {
        if (other.some((v, i) => i >= debut - 1 && i < fin && v !== p[i])) notes.push(`prix ${tarif} différent dans Texas, non repris`);
        continue;
      }
      if (col && header.includes(col)) priceCols.set(col, p);
    }
    if (!priceCols.size) notes.push("aucun prix");
    const putPrices = (row: SheetCell[], n: number) => {
      for (const [col, p] of priceCols) if (p[n - 1]) put(row, col, Number(p[n - 1]));
    };

    // 1re ligne : le produit.
    const first = blank();
    const category = catByType.get(referenceType(code)) ?? catByFam.get(get("Code famille stat")) ?? label("FAMSTAT", get("Code famille stat"));
    put(first, `references ${brand}`, code);
    put(first, "designation texas", get("Libellé 1"));
    const compo = get("Code composition");
    const compoText = /^0*$/.test(compo) ? "" : (compositions.get(compo.toUpperCase()) ?? label("COMPOSIT", compo));
    if (!compoText) notes.push("composition absente");
    put(first, "contexture", compoText);
    put(first, "tailles", allSizes);
    const kg = Number(get("Poids").replace(",", "."));
    if (kg > 0) put(first, "poids en gr", Math.round(kg * 1000));
    else notes.push("poids absent");
    const supplier = get("Code fournisseur");
    put(first, "fournisseurs", suppliers.get(supplier.toUpperCase()) ?? supplier);
    if (!supplier) notes.push("fournisseur absent");
    put(first, "saisie texas", "ok");
    const fr = desc.get(`${code}|FRA`) ?? "";
    if (input.descriptions && !fr) notes.push("description FR absente");
    put(first, "description produits fr", fr);
    put(first, "description produits ang", desc.get(`${code}|ANG`) ?? "");
    putPrices(first, debut);

    // Une ligne par couleur.
    const texts = texas.map((r) => Object.entries(r).find(([h]) => h.startsWith("Coloris spécifique"))?.[1] ?? "");
    const texasLabels = new Map(texts.flatMap((x) => x.split("§§")).map((x) => [x.split("-")[0].trim(), x.slice(x.indexOf("-") + 1).trim()]));
    const cs = [...new Set(texts.flatMap(colorCodes))];
    if (!cs.length) notes.push("aucune couleur");
    const rows = [first, ...cs.slice(1).map(blank)];
    cs.forEach((c, i) => {
      put(rows[i], `couleurs ${brand}`, colors.get(c) ?? `${label("COLORIS", c) || texasLabels.get(c) || ""} ${c}`.trim());
      put(rows[i], "nbre ref/co", 1);
    });

    // Tailles à un autre prix : une ligne « tailles + prix » sous le produit.
    const key = (n: number) => [...priceCols.values()].map((p) => p[n - 1] ?? "").join("|");
    for (let n = debut + 1; n <= fin; n++) {
      if (key(n) === key(debut)) continue;
      let end = n;
      while (end < fin && key(end + 1) === key(n)) end++;
      const text = sizeText(n, end);
      if (text) {
        const row = blank();
        put(row, "tailles", text);
        putPrices(row, n);
        rows.push(row);
      }
      n = end;
    }
    // Catégorie = 1re colonne (sans nom), répétée sur chaque ligne comme dans la sheet.
    if (!header[0]) for (const row of rows) row[0] = category;
    return [{ code, libelle: get("Libellé 1"), category, colors: cs.length, rows, notes }];
  });
  // Même rayon ensemble : on peut coller rayon par rayon.
  return out.sort((a, b) => a.category.localeCompare(b.category) || a.code.localeCompare(b.code));
}

/** Toutes les lignes à la suite, avec une ligne vide entre deux produits. */
export function sheetProductRows(products: SheetProduct[]): SheetCell[][] {
  return products.flatMap((p, i) => (i ? [p.rows[0].map((): SheetCell => ""), ...p.rows] : p.rows));
}

/**
 * Texte à coller dans Google Sheets ou Excel (colonnes séparées par des tabulations).
 * Un prix à décimales est écrit « =3633/100 » : « 36,33 » ou « 36.33 » serait lu de travers
 * (3 633, une date…) selon la langue du tableur, le calcul donne 36,33 partout.
 */
export function clipboardText(rows: SheetCell[][]): string {
  const text = (c: SheetCell) => {
    if (typeof c === "number") return Number.isInteger(c) ? String(c) : `=${Math.round(c * 100)}/100`;
    // Un texte qui commence par = ou + serait pris pour une formule.
    const s = /^[=+]/.test(c) ? `'${c}` : c;
    return /[\t\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(text).join("\t")).join("\n");
}
