// Lecture des fichiers exportés de Texas Win : listes de référence (couleurs, familles,
// codes compta, gammes de tailles, compositions, origines, marques) et les deux trames
// d'import produits (PFTarif / ComplémentsPF).
//
// Chaque fichier est reconnu À SON EN-TÊTE, pas à son nom : l'utilisateur peut déposer tout
// le dossier d'un coup, dans n'importe quel ordre, avec des noms horodatés
// (« ExpPFTar_30-11-2026_11-23.xlsx »).
//
// Les cellules sont lues en TEXTE (`raw: false` côté xlsx) : les codes Texas portent des
// zéros de tête (« 000 », « 00017 ») qu'une lecture numérique ferait disparaître.

export const REF_LISTS = [
  "COLORIS",
  "FAMSTAT",
  "SFAMSTAT",
  "FAMCPTA",
  "GTAILLE",
  "MARQUE",
  "ORIGINE",
  "COMPOSIT",
  "FOURNISS",
] as const;
export type RefList = (typeof REF_LISTS)[number];

export const REF_LIST_LABELS: Record<RefList, string> = {
  COLORIS: "Couleurs (CFamCol)",
  FAMSTAT: "Familles statistiques (FamStat)",
  SFAMSTAT: "Sous-familles statistiques (SFamStat)",
  FAMCPTA: "Familles comptables (FamVCpta)",
  GTAILLE: "Gammes de tailles (GTaille)",
  MARQUE: "Marques (Marque)",
  ORIGINE: "Pays d'origine (Origine)",
  COMPOSIT: "Compositions (Composit)",
  FOURNISS: "Fournisseurs (Fourniss)",
};

export interface RefItem {
  code: string;
  label: string;
  /** GTAILLE : libellés des tailles, dans l'ordre Texas (position 1-based). */
  sizes?: string[];
}

export interface TexasArticleInput {
  season: string;
  code: string;
  label: string | null;
  fields: Record<string, string> | null;
}

export type TexasTemplateKind = "PRODUITS" | "DESCRIPTIONS";

export type TexasFile =
  | { kind: "LIST"; list: RefList; items: RefItem[] }
  | {
      kind: "TEMPLATE";
      template: TexasTemplateKind;
      sheetName: string;
      headers: string[];
      defaults: Record<string, string>;
      articles: TexasArticleInput[];
    };

/** Cellule → texte nettoyé. Texas écrit « » (un espace) pour une case vide. */
export function cell(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

/** Minuscules, sans accents, espaces réduits : pour comparer des libellés. */
export function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function col(headers: string[], name: string): number {
  const n = norm(name);
  return headers.findIndex((h) => norm(h) === n);
}

function simpleList(rows: unknown[][], list: RefList): TexasFile {
  const items: RefItem[] = [];
  const seen = new Set<string>();
  for (const r of rows.slice(1)) {
    const code = cell(r[0]);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    items.push({ code, label: cell(r[1]) });
  }
  return { kind: "LIST", list, items };
}

/**
 * Valeurs par défaut d'une trame : pour chaque colonne, la valeur qu'elle prend sur au
 * moins 90 % des lignes de l'export (les constantes « Gestion du stock = 1 », « Code
 * département CEE = 075 »…). Les colonnes que GestLog déduit écrasent ces défauts ; les
 * autres sont recopiées telles que Texas les produit — y compris son « » pour vide.
 */
export function templateDefaults(headers: string[], rows: unknown[][]): Record<string, string> {
  const out: Record<string, string> = {};
  if (rows.length === 0) return out;
  headers.forEach((h, i) => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      const v = r[i] === null || r[i] === undefined ? "" : String(r[i]);
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    let best = "";
    let n = 0;
    for (const [v, c] of counts) if (c > n) [best, n] = [v, c];
    out[h] = n / rows.length >= 0.9 ? best : " ";
  });
  return out;
}

/** Vraie saison Texas : une lettre + 2 chiffres (S27, W26). « 000 » ou « TDH » = historique. */
export const isRealSeason = (season: string) => /^[A-Z]\d{2}$/.test(season.trim().toUpperCase());

/** Export d'historique : aucun produit n'est rangé dans une vraie saison. Il sert à
 *  l'apprentissage mais ne remplace pas une trame tirée d'un export de saison. */
export const isHistoryExport = (seasons: string[]) => seasons.length > 0 && !seasons.some(isRealSeason);

/** Reconnaît et lit un fichier Texas (1re feuille, lignes brutes). null = non reconnu. */
export function parseTexasFile(sheetName: string, rows: unknown[][]): TexasFile | null {
  if (rows.length === 0) return null;
  const headers = (rows[0] ?? []).map((h) => (h === null || h === undefined ? "" : String(h)));
  const first = norm(headers[0] ?? "");

  if (first === "code famille statistique") return simpleList(rows, "FAMSTAT");
  if (first === "code sous famille statistique") return simpleList(rows, "SFAMSTAT");
  if (first.startsWith("code famille ventilation compt")) return simpleList(rows, "FAMCPTA");
  if (first === "origine") return simpleList(rows, "ORIGINE");
  if (first === "code marque" && col(headers, "Libellé") === 1) return simpleList(rows, "MARQUE");

  // Fournisseurs : code et raison sociale SEULEMENT. Le fichier contient aussi adresses,
  // contacts et coordonnées bancaires : ils ne doivent jamais quitter le navigateur.
  if (first === "code fournisseur" && col(headers, "Raison sociale") >= 0) {
    const iName = col(headers, "Raison sociale");
    return simpleList(rows.map((r) => [r[0], r[iName]]), "FOURNISS");
  }

  if (first === "code gamme") {
    const iLabel = col(headers, "Libellé");
    const iMax = col(headers, "Nombre tailles maxi");
    const sizeCols = headers
      .map((h, i) => ({ h: norm(h), i }))
      .filter((x) => x.h.startsWith("libelle taille"))
      .map((x) => x.i);
    const items: RefItem[] = [];
    for (const r of rows.slice(1)) {
      const code = cell(r[0]);
      if (!code) continue;
      const max = Number(cell(r[iMax])) || sizeCols.length;
      const sizes = sizeCols
        .slice(0, max)
        .map((i) => cell(r[i]))
        .filter(Boolean);
      items.push({ code, label: cell(r[iLabel]), sizes });
    }
    return { kind: "LIST", list: "GTAILLE", items };
  }

  if (first === "code composition") {
    const labelCols = ["Libellé1", "Libellé2", "Libellé3", "Libellé4"].map((h) => col(headers, h));
    const items: RefItem[] = [];
    const seen = new Set<string>();
    for (const r of rows.slice(1)) {
      const code = cell(r[0]);
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const label = labelCols
        .filter((i) => i >= 0)
        .map((i) => cell(r[i]))
        .filter(Boolean)
        .join(" ");
      items.push({ code, label });
    }
    return { kind: "LIST", list: "COMPOSIT", items };
  }

  if (first === "cle famille coloris pf") {
    // Une même liste de coloris est dupliquée par famille (« 000FRA000 », « W27FRA000 »…).
    // La trame utilise la famille 000 : on la préfère, les autres ne font que compléter.
    // Les coloris bloqués sont écartés (Texas les refuserait à la création).
    const iCode = col(headers, "Code coloris");
    const iLabel = col(headers, "Libellé");
    const iBlocked = col(headers, "Bloqué");
    const byCode = new Map<string, { label: string; main: boolean }>();
    for (const r of rows.slice(1)) {
      const code = cell(r[iCode]);
      if (!code) continue;
      if (iBlocked >= 0 && cell(r[iBlocked]) === "1") continue;
      const main = cell(r[0]).startsWith("000FRA");
      const cur = byCode.get(code);
      if (!cur || (main && !cur.main)) byCode.set(code, { label: cell(r[iLabel]), main });
    }
    const items = [...byCode].map(([code, v]) => ({ code, label: v.label }));
    return { kind: "LIST", list: "COLORIS", items };
  }

  // Trame produits (ExpPFTar).
  const iSeason = col(headers, "Code saison");
  const iProduct = col(headers, "Code produit");
  if (iSeason >= 0 && iProduct >= 0 && col(headers, "Code famille compta") >= 0) {
    const data = rows.slice(1).filter((r) => cell(r[iProduct]));
    const iLabel = col(headers, "Libellé 1");
    const articles: TexasArticleInput[] = data.map((r) => {
      const fields: Record<string, string> = {};
      headers.forEach((h, i) => {
        const v = cell(r[i]);
        if (h.trim() && v) fields[h] = v;
      });
      return {
        season: cell(r[iSeason]),
        code: cell(r[iProduct]),
        label: iLabel >= 0 ? cell(r[iLabel]) || null : null,
        fields,
      };
    });
    return {
      kind: "TEMPLATE",
      template: "PRODUITS",
      sheetName,
      headers,
      defaults: templateDefaults(headers, data),
      articles,
    };
  }

  // Trame descriptions (ExpPFComplements). Le code y est préfixé de la saison :
  // « S27 » + « SMACCE_C001 ».
  const iCode = col(headers, "Code Produit");
  if (iCode >= 0 && col(headers, "Code Langue") >= 0 && col(headers, "Description") >= 0) {
    const data = rows.slice(1).filter((r) => cell(r[iCode]));
    const seen = new Set<string>();
    const articles: TexasArticleInput[] = [];
    for (const r of data) {
      const full = cell(r[iCode]);
      if (full.length <= 3 || seen.has(full)) continue;
      seen.add(full);
      articles.push({ season: full.slice(0, 3), code: full.slice(3), label: null, fields: null });
    }
    return {
      kind: "TEMPLATE",
      template: "DESCRIPTIONS",
      sheetName,
      headers,
      defaults: templateDefaults(headers, data),
      articles,
    };
  }

  return null;
}
