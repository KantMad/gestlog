// ─── Recherche du centre d'aide : comprendre une PHRASE, pas seulement un mot exact ───
// Logique PURE, testée (aide-recherche.test.ts).
//
// Avant : chaque mot tapé devait figurer TEL QUEL dans la fiche (accents compris). « où je
// vois les chemises fabriquées » ne trouvait rien : « où », « je », « vois » n'y sont pas, et
// « fabriquées » ne trouvait pas « fabriqué ». Quentin ne retrouvait plus ses écrans.
// Maintenant :
//   1. accents et majuscules ignorés ;
//   2. les petits mots d'une phrase (je, où, les, comment, voir…) sont écartés ;
//   3. chaque mot est réduit à sa racine (fabriquées → fabriqu, chemises → chemis) ;
//   4. chaque mot est élargi à ses SYNONYMES métier (fabriqué ≈ production ≈ usine ≈
//      commande fournisseur ; boutique ≈ client ≈ magasin…) ;
//   5. les fiches sont CLASSÉES par pertinence (titre et menu pèsent plus que le texte), et
//      une fiche n'a pas besoin de contenir TOUS les mots.

export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Petits mots d'une phrase, qui ne disent rien de ce qu'on cherche. */
const STOP = new Set(
  (
    "a au aux avec ce ces cet cette c ca d de des du dans en et est etre il ils elle elles j je l la le les leur leurs " +
    "m ma me mes mon moi n ne nos notre nous on ou par pas pour qu que quel quelle quelles quels qui quoi s sa se ses " +
    "si son sont sur t ta te tes ton tu un une vos votre vous y " +
    "comment combien pourquoi quand faire fait faut veux voudrais voudrait peux peut puis dois doit savoir sais " +
    "voir vois trouver trouve retrouver retrouve chercher cherche aller va vais ici la bas avoir ai as a ont " +
    "endroit truc chose choses quelque besoin aide aider svp stp merci bien tout tous toute toutes"
  ).split(" ")
);

const ENDINGS = ["ements", "ement", "ations", "ation", "ees", "ee", "es", "er", "ez", "e", "s", "x"];

/** Racine grossière d'un mot français : « fabriquées » → « fabriqu », « chemises » → « chemis ». */
export function stem(word: string): string {
  for (const end of ENDINGS) {
    if (word.endsWith(end) && word.length - end.length >= 3) return word.slice(0, -end.length);
  }
  return word;
}

/**
 * Familles de mots qui veulent dire la même chose dans GestLog. Un mot tapé cherche aussi
 * tous les mots de sa famille. À enrichir quand une recherche réelle ne trouve pas.
 */
const SYNONYMS: string[][] = [
  ["fabrique", "fabrication", "production", "produit", "produire", "usine", "fournisseur", "lancement", "lancer", "commande fournisseur"],
  ["montre", "propose", "presente", "catalogue", "offre", "collection"],
  ["boutique", "client", "magasin", "revendeur", "enseigne", "b2b"],
  ["site", "btoc", "internet", "woocommerce", "web", "ecommerce"],
  ["livraison", "livrer", "livre", "expedition", "expedier", "envoi", "envoyer", "colis", "transport"],
  ["reception", "recu", "recevoir", "arrivage", "packing", "colisage"],
  ["repartition", "repartir", "allocation", "allouer", "dispatch", "distribuer"],
  ["stock", "disponible", "inventaire", "entrepot", "depot"],
  ["vente", "vendu", "vendre", "chiffre", "ca"],
  ["commande", "precommande", "commander"],
  ["facture", "facturation", "facturer", "fac"],
  ["bl", "bon de livraison"],
  ["prix", "tarif", "remise", "promo", "solde"],
  ["etiquette", "ean", "code barre", "gencod", "gtin"],
  ["photo", "image", "renommage", "renommer"],
  ["import", "importer", "fichier", "deposer", "charger", "upload"],
  ["export", "exporter", "excel", "xlsx", "telecharger", "tableur"],
  ["motif", "rayure", "carreau", "uni", "style", "regroupement"],
  ["rupture", "manque", "epuise", "manquant"],
  ["utilisateur", "acces", "droit", "permission", "personne"],
  ["connexion", "connecter", "code", "login", "mot de passe", "compte"],
  ["saison", "ah", "pe", "hiver", "ete"],
  ["taille", "grille", "size"],
  ["couleur", "coloris", "variation"],
  ["modele", "reference", "article", "produit"],
  ["menu", "ecran", "page", "onglet"],
  ["erreur", "bug", "probleme", "marche pas", "bloque", "panne"],
  ["texas", "erp"],
  ["tio", "take in order", "prise de commande"],
  ["echantillon", "prelevement", "controle qualite"],
  ["statistique", "stat", "analyse", "chiffres", "tableau de bord", "dashboard", "kpi"],
  ["tendance", "evolution", "historique", "comparaison", "comparer"],
  ["conditionnelle", "depot vente", "consignation"],
];

const SYN_INDEX = new Map<string, Set<string>>();
for (const fam of SYNONYMS) {
  // Les expressions de plusieurs mots (« bon de livraison ») ne servent pas ici : chaque mot
  // tapé est cherché seul.
  const stems = new Set(fam.filter((w) => !w.includes(" ")).map((w) => stem(normalize(w))));
  for (const s of stems) {
    const cur = SYN_INDEX.get(s) ?? new Set<string>();
    for (const x of stems) cur.add(x);
    SYN_INDEX.set(s, cur);
  }
}

export interface QueryTerm {
  /** Le mot tel que tapé (normalisé), pour l'affichage. */
  word: string;
  /** Racines à chercher : le mot et ses synonymes. */
  stems: string[];
}

/** Phrase tapée → mots utiles, chacun avec ses racines et synonymes. */
export function parseQuery(query: string): QueryTerm[] {
  const words = normalize(query).split(" ").filter(Boolean);
  const useful = words.filter((w) => !STOP.has(w));
  // Une recherche faite QUE de petits mots (« où », « tout ») : on les garde tels quels.
  const kept = useful.length ? useful : words;
  const seen = new Set<string>();
  const terms: QueryTerm[] = [];
  for (const w of kept) {
    const s = stem(w);
    if (seen.has(s)) continue;
    seen.add(s);
    terms.push({ word: w, stems: [...new Set([s, ...(SYN_INDEX.get(s) ?? [])])] });
  }
  return terms;
}

/** Texte d'une fiche, découpé par importance. */
export interface SearchDoc<T> {
  item: T;
  /** Titre de la fiche (pèse le plus). */
  title: string;
  /** Emplacement dans le menu (« Analyse › Analyse de l'offre »). */
  where: string;
  /** Mots-clés de la fiche. */
  keywords: string;
  /** Tout le reste du texte. */
  body: string;
}

interface Indexed<T> {
  doc: SearchDoc<T>;
  fields: { words: string[]; weight: number }[];
}

const toWords = (s: string) => normalize(s).split(" ").filter(Boolean);

export function buildIndex<T>(docs: SearchDoc<T>[]): Indexed<T>[] {
  return docs.map((doc) => ({
    doc,
    fields: [
      { words: toWords(doc.title), weight: 6 },
      { words: toWords(doc.where), weight: 5 },
      { words: toWords(doc.keywords), weight: 3 },
      { words: toWords(doc.body), weight: 1 },
    ],
  }));
}

/** Un mot de la fiche correspond-il à une racine ? Préfixe, pour couvrir les accords. */
function matches(word: string, s: string): boolean {
  if (s.length <= 2) return word === s;
  return word.startsWith(s) || stem(word) === s;
}

export interface SearchResult<T> {
  item: T;
  score: number;
  /** Mots de la recherche trouvés dans la fiche. */
  matched: string[];
}

/**
 * Fiches classées par pertinence. Un mot tapé rapporte le poids du champ le plus fort où on
 * le trouve (titre > menu > mots-clés > texte) ; le mot exact compte un peu plus qu'un
 * synonyme. Une fiche doit contenir au moins la moitié des mots utiles (au moins un).
 */
export function search<T>(index: Indexed<T>[], query: string, limit = 20): SearchResult<T>[] {
  const terms = parseQuery(query);
  if (!terms.length) return [];
  const needed = Math.max(1, Math.ceil(terms.length / 2));
  const out: SearchResult<T>[] = [];
  for (const it of index) {
    let score = 0;
    const matched: string[] = [];
    for (const t of terms) {
      const own = stem(t.word);
      let best = 0;
      for (const f of it.fields) {
        if (f.weight <= best) continue;
        for (const w of f.words) {
          if (matches(w, own)) {
            best = f.weight * 1.5;
            break;
          }
          if (f.weight > best && t.stems.some((s) => s !== own && matches(w, s))) best = Math.max(best, f.weight);
        }
      }
      if (best > 0) {
        score += best;
        matched.push(t.word);
      }
    }
    if (matched.length >= needed) out.push({ item: it.doc.item, score: score * (matched.length / terms.length), matched });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
