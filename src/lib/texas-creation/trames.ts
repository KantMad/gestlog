// Génération des deux trames d'import Texas Win à partir des lignes déduites.
//
// Les colonnes sont celles de l'export Texas déposé dans les référentiels (ordre et
// libellés EXACTS, y compris la colonne sans nom en fin de PFTarif). Toute colonne que
// GestLog ne déduit pas reçoit la valeur constante de l'export (« Gestion du stock = 1 »,
// « Code département CEE = 075 »…), ou « » — l'écriture de Texas pour une case vide.
//
// Tout est écrit en TEXTE : un code « 000 » ou « 00017 » converti en nombre perdrait ses
// zéros de tête et ne serait plus reconnu par Texas.

import type { TexasLine } from "./deduction";
import { norm } from "./referentiels";

export interface TemplateDef {
  sheetName: string;
  headers: string[];
  defaults: Record<string, string>;
}

const EMPTY = " ";

function setter(headers: string[], row: string[]) {
  const idx = headers.map((h) => norm(h));
  return (name: string, value: string, prefix = false) => {
    const n = norm(name);
    const i = idx.findIndex((h) => (prefix ? h.startsWith(n) : h === n));
    if (i >= 0) row[i] = value === "" ? EMPTY : value;
  };
}

function baseRow(t: TemplateDef): string[] {
  return t.headers.map((h) => t.defaults[h] ?? EMPTY);
}

/** « 752-Bleu marine§§001-Blanc§§ » : format de la colonne « Coloris spécifique ». */
export function colorisSpecifique(line: TexasLine): string {
  return line.colors.map((c) => `${c.code}-${c.label}§§`).join("");
}

/**
 * Trame produits (PFTarif) : une ligne par référence ET PAR TARIF (le produit est répété,
 * c'est ainsi que Texas importe plusieurs prix), couleurs regroupées. Sans aucun prix, une
 * seule ligne sans tarif. « Tarif-Saison tarif » = `<tarif>-<saison>` (« 000-W27 ») ; le
 * prix est recopié dans « Prix Nème taille » pour N = taille début … taille fin (N = position
 * dans la gamme, comme les exports Texas).
 */
export function buildProductRows(
  lines: TexasLine[],
  t: TemplateDef,
  season: string,
  brand: string,
  /** Collection (W27) écrite en « Libellé 2 » : = saison pour MCS ; TDH est rangé en saison
   *  « TDH » avec la collection en libellé 2 (comme dans l'export Texas TDH). */
  collection = season
): string[][] {
  const rows: string[][] = [t.headers];
  for (const l of lines) {
    const priced = (l.prices ?? []).filter((p) => p.value);
    for (const price of priced.length ? priced : [null]) {
      rows.push(productRow(l, t, season, brand, price, collection));
    }
  }
  return rows;
}

function productRow(
  l: TexasLine,
  t: TemplateDef,
  season: string,
  brand: string,
  price: { tarif: string; value: string; bySize?: string[] } | null,
  collection = season
): string[] {
  const row = baseRow(t);
  const set = setter(t.headers, row);
  const f = l.fields;
  set("Code saison", season);
  set("Code produit", f.code.value);
  set("Libellé 1", f.libelle.value);
  // « Libellé 2 » = collection (W27), à la demande de MCS (02/12/2026) ; = saison pour MCS.
  set("Libellé 2", collection);
  set("Code marque", brand);
  set("Gamme de taille", f.gamme.value);
  set("Taille début", f.tailleDebut.value);
  set("Taille fin", f.tailleFin.value);
  set("Code famille compta", f.famCpta.value);
  set("Code famille stat", f.famStat.value);
  set("Code sous famille stat", f.sFamStat.value);
  // Champs non bloquants : un code introuvable ou inconnu de Texas est laissé vide (Texas
  // refuserait un code qui n'existe pas) ; à compléter ensuite dans Texas.
  const soft = (x: { value: string; status: string }) => (x.status === "missing" ? "" : x.value);
  set("Code composition", soft(f.composition));
  set("Code interne NCEE", soft(f.ncee));
  set("Code origine", soft(f.origine));
  set("Poids", f.poids.value);
  set("Code fournisseur", soft(f.fournisseur));
  set("Coloris spécifique", colorisSpecifique(l), true);
  // Les prix ne viennent JAMAIS des défauts de l'export (ce seraient ceux d'un autre produit).
  set("Tarif-Saison tarif", price ? `${price.tarif}-${season}` : "");
  const debut = Number(f.tailleDebut.value) || 1;
  const fin = Number(f.tailleFin.value) || debut;
  for (let n = 1; n <= 16; n++) {
    // Prix par taille quand le produit-couleur est sur plusieurs lignes de la sheet.
    const v = price ? (price.bySize ? (price.bySize[n - 1] ?? "") : price.value) : "";
    set(`Prix ${n}${n === 1 ? "ère" : "ème"} taille`, n >= debut && n <= fin ? v : "");
  }
  return row;
}

/**
 * Première ligne d'une description, SANS PONCTUATION (demande MCS du 02/12/2026) : sert de
 * libellé anglais. « Plain gabardine tapered chino trousers. » → « Plain gabardine tapered
 * chino trousers ». Les signes qui font partie des mots (1/2, T-shirt, men's) sont gardés.
 */
export function firstLine(text: string): string {
  const line = text.split(/\r?\n/).map((x) => x.trim()).find(Boolean) ?? "";
  return line
    .replace(/[.,;:!?…"«»“”()[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Texas exporte ses descriptions ENTRE GUILLEMETS (« "Pantalon chino…" »), sur les 5 304
 * descriptifs de l'export du 30/11/2026. On reproduit son écriture à l'identique : c'est
 * le format qu'il relit sans transformation.
 */
export function quoteDescription(text: string): string {
  const t = text.trim();
  return t ? `"${t}"` : EMPTY;
}

/**
 * Trame descriptions (ComplémentsPF) : deux lignes par produit, anglais puis français
 * (ordre de l'export Texas). Le code produit y est préfixé de la saison (« W27TMPULL_W001 »).
 * Côté anglais, « Libelle langue » = 1re ligne de la description, « Libelle langue2 » =
 * la saison — comme Texas les remplit.
 */
export function buildDescriptionRows(lines: TexasLine[], t: TemplateDef, season: string, collection = season): string[][] {
  const rows: string[][] = [t.headers];
  for (const l of lines) {
    if (!l.descriptionFr && !l.descriptionEn) continue;
    for (const lang of ["ANG", "FRA"] as const) {
      const text = lang === "ANG" ? l.descriptionEn : l.descriptionFr;
      if (!text) continue;
      const row = baseRow(t);
      const set = setter(t.headers, row);
      set("Code Produit", `${season}${l.fields.code.value}`);
      set("Code Langue", lang);
      set("Description", quoteDescription(text));
      set("Libelle langue", lang === "ANG" ? firstLine(text).slice(0, 80) : "");
      set("Libelle langue2", lang === "ANG" ? collection : "");
      rows.push(row);
    }
  }
  return rows;
}
