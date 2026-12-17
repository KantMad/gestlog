// Récapitulatif « À corriger » de l'écran de création : les cases rouges (et ce qu'il faut
// savoir) regroupées par SORTE de problème, chacune expliquée en clair — ce que ça veut dire
// et quoi faire — avec les références concernées. Calculé à partir des notes de la déduction
// (`deduction.ts`) : si une note y change, le test « récapitulatif » le signale.

import { isSoft, type Field, type LineField, type TexasLine } from "./deduction";

/** missing = bloque la génération ; soft = rouge mais NON BLOQUANT (NCEE, composition,
 *  fournisseur, origine : la case sort vide dans la trame) ; guess = à relire ; info = pour information. */
export type ProblemLevel = "missing" | "soft" | "guess" | "info";

export interface ProblemRef {
  /** Clé de la ligne (ouvre la fenêtre du produit). */
  key: string;
  reference: string;
  /** Précision propre à cette référence (la composition, la couleur…). */
  detail?: string;
  /** Ce qu'il faut faire correspondre pour corriger (fournisseur, type, couleur…). */
  fixKeys?: string[];
}

/** Correspondance Texas qui corrige le problème (règle mémorisée, cf. regles/route.ts). */
export type FixKind = "FOURNISSEUR" | "TYPE" | "COULEUR" | "COMPOSITION";

export interface ProblemGroup {
  id: string;
  level: ProblemLevel;
  title: string;
  /** Ce que ça veut dire. */
  why: string;
  /** Ce qu'il faut faire. */
  todo: string;
  /** Correspondance à ajouter pour corriger d'un coup tous les produits concernés. */
  fix?: FixKind;
  refs: ProblemRef[];
}

interface Kind {
  fix?: FixKind;
  level: ProblemLevel;
  title: string;
  why: string;
  todo: string;
}

const LIST_FILES = "dans l'onglet Référentiels Texas";

const KINDS = {
  refIncomplete: {
    level: "missing",
    title: "Référence incomplète",
    why: "La référence est vide ou contient un « ? » dans la sheet : Texas a besoin d'un code produit complet.",
    todo: "Compléter la colonne « Références » dans la sheet et redéposer le fichier, ou saisir le code dans la fenêtre du produit.",
  },
  refDouble: {
    level: "missing",
    title: "Référence en double",
    why: "La même référence apparaît deux fois dans la sheet : Texas ne peut pas créer deux produits avec le même code.",
    todo: "Corriger l'une des deux références dans la sheet (la ligne est indiquée), puis redéposer le fichier.",
  },
  libelle: {
    level: "missing",
    title: "Libellé manquant ou trop long",
    why: "Le libellé Texas vient de « désignation TEXAS ». Il est vide, ou dépasse 40 caractères (espaces compris), ce que Texas refuse.",
    todo: "Remplir ou raccourcir « désignation TEXAS » dans la sheet, ou corriger le libellé dans la fenêtre du produit.",
  },
  classement: {
    fix: "TYPE",
    level: "missing",
    title: "Type de produit jamais créé dans Texas",
    why: "GestLog trouve la famille, la sous-famille et la famille compta en regardant les produits du même type déjà créés dans Texas. Ici, aucun produit comparable : il ne sait pas où le classer.",
    todo: "Cliquer sur « Ajouter la correspondance » ci-dessous (ou ouvrir un des produits) et choisir les familles. C'est retenu pour tous les produits du même type (mêmes 4 lettres dans la référence).",
  },
  ncee: {
    fix: "TYPE",
    level: "soft",
    title: "Code douane (NCEE) inconnu",
    why: "Le code douane vient des produits du même type déjà créés dans Texas. Ce type de produit n'y a jamais été créé (ex. cravates), donc GestLog n'a pas de code à proposer. Ça n'empêche pas de générer : la case sortira vide dans la trame, à compléter ensuite dans Texas.",
    todo: "Cliquer sur « Ajouter la correspondance » ci-dessous et saisir le code NCEE une fois : il est retenu pour tous les produits du même type.",
  },
  tailles: {
    level: "missing",
    title: "Tailles non comprises",
    why: "La colonne « TAILLES » est vide, ou écrite d'une façon que GestLog ne sait pas lire, ou aucune gamme de tailles Texas ne contient ces tailles.",
    todo: "Écrire les tailles comme « S au 4XL », « 38 au 48 », « TU » ou « L et 3XL » dans la sheet, ou choisir la gamme, la taille début et la taille fin dans la fenêtre du produit.",
  },
  compoSheet: {
    level: "soft",
    title: "Composition absente de la sheet",
    why: "La colonne « contexture » est vide ou contient « ? ». Ça n'empêche pas de générer : la case sortira vide dans la trame, à compléter ensuite dans Texas.",
    todo: "Remplir la composition dans la sheet et redéposer le fichier, ou la choisir dans la fenêtre du produit.",
  },
  compoTexas: {
    fix: "COMPOSITION",
    level: "soft",
    title: "Composition à créer dans Texas",
    why: "La composition est bien écrite dans la sheet, mais elle n'existe pas dans la liste des compositions de Texas avec ces pourcentages. Texas n'accepte pas une composition qui n'existe pas dans sa liste. Ça n'empêche pas de générer : la case sortira vide dans la trame, à compléter ensuite dans Texas.",
    todo: "La créer dans Texas (le bouton « Compositions à créer » donne la liste), puis réexporter Composit et le redéposer " + LIST_FILES + ". Ou choisir une composition existante dans la fenêtre du produit.",
  },
  fournisseur: {
    level: "soft",
    title: "Fournisseur absent de la sheet",
    why: "La colonne « Fournisseurs » est vide. Sans fournisseur, GestLog ne peut pas trouver non plus le pays d'origine. Ça n'empêche pas de générer : la case sortira vide dans la trame, à compléter ensuite dans Texas.",
    todo: "Remplir le fournisseur dans la sheet et redéposer le fichier, ou le saisir dans la fenêtre du produit.",
  },
  origine: {
    fix: "FOURNISSEUR",
    level: "soft",
    title: "Pays d'origine inconnu pour ce fournisseur",
    why: "Le pays d'origine vient des produits de ce fournisseur déjà créés dans Texas. Ce fournisseur n'a encore aucun produit dans Texas (ou son code est écrit autrement). Ça n'empêche pas de générer : la case sortira vide dans la trame, à compléter ensuite dans Texas.",
    todo: "Cliquer sur « Ajouter la correspondance » ci-dessous et saisir le pays d'origine (ex. CN, TR, IT) : il est retenu pour ce fournisseur. Vérifier aussi que le fournisseur existe dans Texas.",
  },
  poids: {
    level: "missing",
    title: "Poids manquant",
    why: "La colonne « poids en GR » est vide et ce type de produit n'a pas de poids habituel dans Texas.",
    todo: "Remplir le poids (en grammes) dans la sheet, ou le saisir dans la fenêtre du produit.",
  },
  couleurSansCode: {
    fix: "COULEUR",
    level: "missing",
    title: "Couleur sans code Texas",
    why: "Dans la sheet, la couleur est écrite sans son code (ex. « Bleu » au lieu de « Bleu 752 »). Texas a besoin du code coloris.",
    todo: "Ajouter le code dans la colonne « COULEURS » de la sheet, ou cliquer sur « Ajouter la correspondance » ci-dessous (retenu partout où la sheet écrit la même couleur).",
  },
  couleurInconnue: {
    level: "missing",
    title: "Code couleur inconnu de Texas",
    why: "Le code coloris écrit dans la sheet n'existe pas dans la liste des couleurs de Texas.",
    todo: "Corriger le code dans la sheet, ou créer le coloris dans Texas puis réexporter CFamCol et le redéposer " + LIST_FILES + ".",
  },
  sansCouleur: {
    level: "missing",
    title: "Aucune couleur",
    why: "La référence n'a aucune couleur dans la sheet : il n'y a rien à créer dans Texas.",
    todo: "Ajouter au moins une couleur dans la colonne « COULEURS » de la sheet.",
  },
  softInconnu: {
    level: "soft",
    title: "Composition, code douane, fournisseur ou origine inconnu de Texas",
    why: "La valeur n'existe pas dans la liste Texas correspondante (ou la liste n'est pas déposée)." + " Ça n'empêche pas de générer : la case sortira vide dans la trame, à compléter ensuite dans Texas.",
    todo: "Ouvrir le produit et choisir un code dans la liste proposée, ou compléter dans Texas après l'import.",
  },
  codeInconnu: {
    level: "missing",
    title: "Code saisi inconnu de Texas",
    why: "Une valeur saisie à la main n'existe pas dans la liste Texas correspondante : Texas la refuserait.",
    todo: "Ouvrir le produit et choisir un code dans la liste proposée.",
  },
  listeManquante: {
    level: "missing",
    title: "Liste Texas non déposée",
    why: "GestLog a besoin des listes de Texas pour vérifier les codes. Une liste n'a pas encore été déposée.",
    todo: "Déposer les exports Texas manquants " + LIST_FILES + ".",
  },
  autre: {
    level: "missing",
    title: "Autre valeur manquante",
    why: "Une valeur obligatoire pour Texas n'a pas pu être trouvée.",
    todo: "Ouvrir le produit : la case rouge indique ce qui manque.",
  },
  refFormat: {
    level: "guess",
    title: "Référence au format inhabituel",
    why: "La référence ne ressemble pas aux autres (attendu : 6 lettres ou chiffres — 7 pour TDH —, « _ », numéro, ex. TMPTCH_C001, THTPTCH_101). C'est souvent une faute de frappe dans la sheet.",
    todo: "Vérifier la référence dans la sheet et la corriger si besoin, puis redéposer le fichier.",
  },
  aRelire: {
    level: "guess",
    title: "Valeurs devinées, à relire",
    why: "En orange : GestLog a proposé une valeur sans en être sûr (type de produit peu connu, libellé raccourci, couleur retrouvée par son nom…). Ça n'empêche pas de générer le fichier.",
    todo: "Ouvrir le produit et vérifier les cases orange ; corriger si besoin. Passer la souris sur une case orange du tableau donne la raison.",
  },
  sansFrancais: {
    level: "missing",
    title: "Description française vide",
    why: "La colonne « Description produits FR » est vide : la description française est obligatoire pour créer le produit.",
    todo: "Remplir la description française dans la sheet et redéposer le fichier, ou la saisir dans la fenêtre du produit.",
  },
  prixTailles: {
    level: "missing",
    title: "Deux prix pour une même taille",
    why: "Le produit-couleur est sur plusieurs lignes qui se suivent dans la sheet, et deux lignes donnent des prix différents pour les mêmes tailles. Une ligne plus étroite placée en dessous (« 3XL à 4XL » sous « S au 4XL ») est comprise comme une exception ; ici ce n'est pas le cas : GestLog ne sait pas quel prix prendre.",
    todo: "Corriger la colonne « TAILLES » de ces lignes dans la sheet (ex. « S au 4XL » puis, en dessous, « 3XL à 4XL » pour l'exception), ou saisir le prix dans la fenêtre du produit.",
  },
  prixParTaille: {
    level: "info",
    title: "Prix différents selon les tailles",
    why: "Le produit-couleur est sur plusieurs lignes qui se suivent dans la sheet, chacune avec ses tailles et son prix : un seul produit est créé dans Texas, avec le bon prix sur chaque taille.",
    todo: "Rien à faire. Vérifier les prix par taille dans la fenêtre du produit.",
  },
  refRepetee: {
    level: "info",
    title: "Référence répétée plus bas dans la sheet",
    why: "La référence revient plus loin dans la sheet, sur des lignes qui ne suivent pas. Seule la première occurrence (non barrée) est reprise ; les autres lignes sont ignorées.",
    todo: "Vérifier que c'est la bonne ligne qui est reprise ; supprimer le doublon dans la sheet s'il s'agit d'une erreur.",
  },
  sansAnglais: {
    level: "info",
    title: "Description anglaise vide",
    why: "La colonne « Description produits ANG » est vide : la ligne anglaise du fichier descriptions sortira sans texte. Ça n'empêche pas de générer.",
    todo: "Remplir la description anglaise dans la sheet, ou la saisir dans la fenêtre du produit.",
  },
  sansPrix: {
    level: "info",
    title: "Prix de vente manquant",
    why: "Une colonne de prix de vente est vide pour ce produit : ce tarif ne sera pas créé dans Texas. Ça n'empêche pas de générer. (Les prix d'achat ACH / ACD vides ne sont pas listés ici.)",
    todo: "Remplir le prix dans la sheet si ce tarif est voulu, ou le saisir dans la fenêtre du produit.",
  },
} satisfies Record<string, Kind>;

type KindId = keyof typeof KINDS;

/** Sorte de problème d'une case rouge, d'après son champ et sa note. */
function kindOf(field: LineField, f: Field): KindId {
  const note = f.note ?? "";
  if (isSoft(field) && (note.includes("non chargée") || note.includes("inconnu de Texas"))) return "softInconnu";
  if (note.includes("non chargée")) return "listeManquante";
  if (note.includes("inconnu de Texas")) return "codeInconnu";
  switch (field) {
    case "code":
      return note.includes("déjà présente") ? "refDouble" : "refIncomplete";
    case "libelle":
      return "libelle";
    case "famStat":
    case "sFamStat":
    case "famCpta":
      return "classement";
    case "ncee":
      return "ncee";
    case "gamme":
    case "tailleDebut":
    case "tailleFin":
      return "tailles";
    case "composition":
      return note.includes("absente de la sheet") ? "compoSheet" : note.includes("introuvable") ? "compoTexas" : "autre";
    case "fournisseur":
      return "fournisseur";
    case "origine":
      // Sans fournisseur, c'est le fournisseur qu'il faut remplir (déjà signalé).
      return note.includes("pas de fournisseur") ? "fournisseur" : "origine";
    case "poids":
      return "poids";
  }
  return "autre";
}

const ORDER: KindId[] = [
  "listeManquante",
  "refIncomplete",
  "refDouble",
  "sansCouleur",
  "couleurSansCode",
  "couleurInconnue",
  "classement",
  "tailles",
  "poids",
  "libelle",
  "sansFrancais",
  "prixTailles",
  "codeInconnu",
  "autre",
  "compoSheet",
  "compoTexas",
  "fournisseur",
  "origine",
  "ncee",
  "softInconnu",
  "refFormat",
  "aRelire",
  "refRepetee",
  "prixParTaille",
  "sansAnglais",
  "sansPrix",
];

export function explainProblems(lines: TexasLine[]): ProblemGroup[] {
  const groups = new Map<KindId, ProblemRef[]>();
  const add = (id: KindId, l: TexasLine, detail?: string, fixKey?: string) => {
    const refs = groups.get(id) ?? [];
    const reference = l.fields.code.value || l.source.reference || `ligne ${l.source.row}`;
    const same = refs.find((r) => r.key === l.key);
    if (same) {
      if (fixKey && !same.fixKeys?.includes(fixKey)) same.fixKeys = [...(same.fixKeys ?? []), fixKey];
      if (detail && same.detail !== detail && !same.detail?.split(" · ").includes(detail))
        same.detail = same.detail ? `${same.detail} · ${detail}` : detail;
    } else refs.push({ key: l.key, reference, detail, fixKeys: fixKey ? [fixKey] : undefined });
    groups.set(id, refs);
  };

  for (const l of lines) {
    let red = false;
    for (const [k, f] of Object.entries(l.fields) as [LineField, Field][]) {
      if (f.status !== "missing") continue;
      const id = kindOf(k, f);
      if (KINDS[id].level === "missing") red = true;
      const detail =
        id === "compoTexas" ? l.source.composition
        : id === "origine" ? f.note?.match(/fournisseur (.+)$/)?.[1]
        : id === "tailles" ? l.source.sizes || undefined
        : id === "refDouble" ? f.note?.match(/ligne \d+/)?.[0]
        : undefined;
      const fixKey =
        id === "classement" || id === "ncee" ? l.type || undefined
        : id === "origine" ? detail
        : id === "compoTexas" ? l.source.composition
        : undefined;
      add(id, l, detail, fixKey);
    }
    if (!l.descriptionFr.trim()) {
      red = true;
      add("sansFrancais", l);
    }
    if (l.colors.length === 0) {
      red = true;
      add("sansCouleur", l);
    }
    for (const c of l.colors) {
      if (c.status !== "missing") continue;
      red = true;
      const note = c.note ?? "";
      const id: KindId = note.includes("non chargée") ? "listeManquante" : note.includes("pas de code") ? "couleurSansCode" : "couleurInconnue";
      add(id, l, c.raw, id === "couleurSansCode" ? c.raw : undefined);
    }
    for (const p of l.prices) {
      if (!p.split) continue;
      if (p.status === "missing") {
        red = true;
        add("prixTailles", l, `${p.tarif} : ${p.note?.replace(/^.*— /, "")}`);
      } else add("prixParTaille", l, `${p.tarif} : ${p.split}`);
    }
    if (l.source.ignoredRows?.length)
      add("refRepetee", l, `ligne${l.source.ignoredRows.length > 1 ? "s" : ""} ignorée${l.source.ignoredRows.length > 1 ? "s" : ""} : ${l.source.ignoredRows.join(", ")} (reprise : ligne ${l.source.row})`);
    const orange =
      Object.values(l.fields).some((f) => f.status === "guess") || l.colors.some((c) => c.status === "guess");
    if (l.fields.code.status === "guess" && l.fields.code.note?.includes("format inhabituel")) add("refFormat", l);
    if (!red && orange) add("aRelire", l);
    if (!l.descriptionEn.trim()) add("sansAnglais", l);
    // Tarifs de vente (codes numériques 000 à 004) seulement : les prix d'achat sont souvent vides.
    const noPrice = l.prices.filter((p) => !p.value && /^\d+$/.test(p.tarif)).map((p) => p.tarif);
    if (noPrice.length) add("sansPrix", l, noPrice.join(", "));
  }

  return ORDER.filter((id) => groups.has(id)).map((id) => ({ id, ...KINDS[id], refs: groups.get(id)! }));
}

export const LEVEL_LABEL: Record<ProblemLevel, string> = {
  missing: "Bloquant",
  soft: "Non bloquant",
  guess: "À relire",
  info: "Information",
};

/**
 * Export des anomalies, à transmettre aux collègues : une feuille « Par produit » (une ligne
 * par référence, ses anomalies à la suite) et une feuille « Détail » (une ligne par
 * anomalie, avec l'explication et quoi faire).
 */
export function anomalySheets(lines: TexasLine[], groups: ProblemGroup[]): { name: string; rows: string[][] }[] {
  const byKey = new Map(lines.map((l) => [l.key, l]));
  const RANK: Record<ProblemLevel, number> = { missing: 0, soft: 1, guess: 2, info: 3 };
  const detail: string[][] = [["Référence", "Libellé", "Fournisseur", "Gravité", "Anomalie", "Précision", "Ce que ça veut dire", "À faire"]];
  const perLine = new Map<string, { level: ProblemLevel; titles: string[] }>();
  // Les « valeurs devinées, à relire » ne sont pas exportées (demande du 07/12/2026).
  for (const g of groups.filter((x) => x.id !== "aRelire"))
    for (const r of g.refs) {
      const l = byKey.get(r.key);
      detail.push([r.reference, l?.fields.libelle.value ?? "", l?.source.supplier ?? "", LEVEL_LABEL[g.level], g.title, r.detail ?? "", g.why, g.todo]);
      const p = perLine.get(r.key) ?? { level: g.level, titles: [] };
      if (RANK[g.level] < RANK[p.level]) p.level = g.level;
      p.titles.push(r.detail ? `${g.title} (${r.detail})` : g.title);
      perLine.set(r.key, p);
    }
  const summary: string[][] = [["Référence", "Libellé", "Fournisseur", "Ligne de la sheet", "Génération", "Anomalies"]];
  for (const l of lines) {
    const p = perLine.get(l.key);
    if (!p) continue;
    summary.push([
      l.fields.code.value || l.source.reference,
      l.fields.libelle.value,
      l.source.supplier,
      String(l.source.row),
      l.status === "missing" ? "Bloquée" : "Possible",
      p.titles.join(" · "),
    ]);
  }
  return [
    { name: "Par produit", rows: summary },
    { name: "Détail", rows: detail },
  ];
}
