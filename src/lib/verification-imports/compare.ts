// ─── Vérification d'un import Texas : fichier ↔ contenu de GestLog ──────────────────
// Logique PURE (sans base) : les lignes du fichier sont déjà rattachées à un produit
// (ou marquées introuvables) et les lignes GestLog déjà lues. On compare commande par
// commande, produit par produit, taille par taille.
//
// Ce qu'on signale :
//  - OK                  : mêmes quantités par taille ;
//  - ECART               : ligne présente des deux côtés, quantités différentes ;
//  - ABSENTE_GESTLOG     : le produit existe, la commande aussi, mais pas la ligne ;
//  - COMMANDE_ABSENTE    : la commande du fichier n'existe pas dans GestLog (saison choisie) ;
//  - PRODUIT_INTROUVABLE : la référence/couleur du fichier n'existe pas dans GestLog
//                          (c'est exactement ce que l'import écarte) ;
//  - EN_TROP_GESTLOG     : ligne GestLog d'une commande du fichier, absente du fichier.
// Les commandes GestLog absentes du fichier ne sont PAS signalées : un fichier peut
// légitimement ne porter qu'une partie des commandes de la saison.

export type SizeQty = Record<string, number>;

export type LineStatus =
  | "OK"
  | "ECART"
  | "ABSENTE_GESTLOG"
  | "COMMANDE_ABSENTE"
  | "PRODUIT_INTROUVABLE"
  | "EN_TROP_GESTLOG";

export const STATUS_LABEL: Record<LineStatus, string> = {
  OK: "Conforme",
  ECART: "Quantités différentes",
  ABSENTE_GESTLOG: "Ligne absente de GestLog",
  COMMANDE_ABSENTE: "Commande absente de GestLog",
  PRODUIT_INTROUVABLE: "Produit introuvable",
  EN_TROP_GESTLOG: "En trop dans GestLog",
};

/** Ligne du fichier, après rattachement (lecture seule) au référentiel produits. */
export interface FileLine {
  orderNumber: string;
  partyCode: string; // code client ou fournisseur
  reference: string;
  colorCode: string;
  colorName: string;
  productId: string | null; // null = produit introuvable dans GestLog
  sizes: SizeQty;
}

/** Ligne de commande présente dans GestLog. */
export interface DbLine {
  orderNumber: string;
  productId: string;
  reference: string;
  color: string;
  colorLabel: string | null;
  sizes: SizeQty;
}

export interface CompareLine {
  status: LineStatus;
  orderNumber: string;
  partyCode: string;
  reference: string;
  color: string;
  colorLabel: string;
  fileSizes: SizeQty;
  dbSizes: SizeQty;
  fileTotal: number;
  dbTotal: number;
  /** Tailles qui diffèrent, ex. « M : 3 → 2 » (fichier → GestLog). */
  diff: string;
}

export interface CompareResult {
  lines: CompareLine[];
  counts: Record<LineStatus, number>;
  orders: { inFile: number; missing: number; otherSeason: { orderNumber: string; season: string }[] };
  pieces: { file: number; db: number };
}

const total = (q: SizeQty) => Object.values(q).reduce((s, n) => s + (n || 0), 0);

/** Ne garde que les quantités > 0 (un 0 et une taille absente sont équivalents). */
function clean(q: SizeQty): SizeQty {
  const out: SizeQty = {};
  for (const [k, v] of Object.entries(q)) if (v > 0) out[k] = v;
  return out;
}

function add(into: SizeQty, q: SizeQty) {
  for (const [k, v] of Object.entries(q)) if (v > 0) into[k] = (into[k] || 0) + v;
}

export function sizeDiff(file: SizeQty, db: SizeQty): string {
  const sizes = [...new Set([...Object.keys(file), ...Object.keys(db)])];
  return sizes
    .filter((s) => (file[s] || 0) !== (db[s] || 0))
    .map((s) => `${s} : ${file[s] || 0} → ${db[s] || 0}`)
    .join(", ");
}

export function compareImport(
  fileLines: FileLine[],
  dbLines: DbLine[],
  /** n° de commande → nom de la saison où elle existe, quand ce n'est PAS la saison choisie. */
  otherSeasonByOrder: Map<string, string> = new Map()
): CompareResult {
  // Agrège le fichier par commande + produit (une référence peut être répétée).
  type Agg = { line: FileLine; sizes: SizeQty };
  const fileAgg = new Map<string, Agg>();
  for (const l of fileLines) {
    const sizes = clean(l.sizes);
    if (total(sizes) === 0) continue; // l'import ignore aussi les lignes vides
    const k = `${l.orderNumber}|${l.productId ?? `?${l.reference}|${l.colorCode}`}`;
    const a = fileAgg.get(k);
    if (a) add(a.sizes, sizes);
    else fileAgg.set(k, { line: l, sizes: { ...sizes } });
  }

  const dbByKey = new Map<string, DbLine>();
  const dbOrders = new Set<string>();
  for (const l of dbLines) {
    dbOrders.add(l.orderNumber);
    const k = `${l.orderNumber}|${l.productId}`;
    const prev = dbByKey.get(k);
    if (prev) add(prev.sizes, l.sizes);
    else dbByKey.set(k, { ...l, sizes: clean(l.sizes) });
  }

  const lines: CompareLine[] = [];
  const seen = new Set<string>();
  const fileOrders = new Set<string>();
  const partyByOrder = new Map<string, string>();

  for (const [k, { line, sizes }] of fileAgg) {
    fileOrders.add(line.orderNumber);
    if (!partyByOrder.has(line.orderNumber)) partyByOrder.set(line.orderNumber, line.partyCode);
    const db = dbByKey.get(k);
    if (db) seen.add(k);
    let status: LineStatus;
    if (!line.productId) status = "PRODUIT_INTROUVABLE";
    else if (!dbOrders.has(line.orderNumber)) status = "COMMANDE_ABSENTE";
    else if (!db) status = "ABSENTE_GESTLOG";
    else status = sizeDiff(sizes, db.sizes) ? "ECART" : "OK";

    const dbSizes = db?.sizes ?? {};
    lines.push({
      status,
      orderNumber: line.orderNumber,
      partyCode: line.partyCode,
      reference: line.reference,
      color: db?.color ?? line.colorCode,
      colorLabel: db?.colorLabel || line.colorName || "",
      fileSizes: sizes,
      dbSizes,
      fileTotal: total(sizes),
      dbTotal: total(dbSizes),
      diff: status === "ECART" ? sizeDiff(sizes, dbSizes) : "",
    });
  }

  // Lignes GestLog des commandes du fichier, absentes du fichier.
  for (const [k, db] of dbByKey) {
    if (seen.has(k) || !fileOrders.has(db.orderNumber)) continue;
    lines.push({
      status: "EN_TROP_GESTLOG",
      orderNumber: db.orderNumber,
      partyCode: partyByOrder.get(db.orderNumber) || "",
      reference: db.reference,
      color: db.color,
      colorLabel: db.colorLabel || "",
      fileSizes: {},
      dbSizes: db.sizes,
      fileTotal: 0,
      dbTotal: total(db.sizes),
      diff: "",
    });
  }

  const order: Record<LineStatus, number> = {
    COMMANDE_ABSENTE: 0,
    PRODUIT_INTROUVABLE: 1,
    ABSENTE_GESTLOG: 2,
    ECART: 3,
    EN_TROP_GESTLOG: 4,
    OK: 5,
  };
  lines.sort(
    (a, b) =>
      order[a.status] - order[b.status] ||
      a.orderNumber.localeCompare(b.orderNumber) ||
      a.reference.localeCompare(b.reference) ||
      a.color.localeCompare(b.color)
  );

  const counts = {
    OK: 0, ECART: 0, ABSENTE_GESTLOG: 0, COMMANDE_ABSENTE: 0, PRODUIT_INTROUVABLE: 0, EN_TROP_GESTLOG: 0,
  } as Record<LineStatus, number>;
  for (const l of lines) counts[l.status]++;

  const missingOrders = [...fileOrders].filter((o) => !dbOrders.has(o));
  return {
    lines,
    counts,
    orders: {
      inFile: fileOrders.size,
      missing: missingOrders.length,
      otherSeason: missingOrders
        .filter((o) => otherSeasonByOrder.has(o))
        .map((o) => ({ orderNumber: o, season: otherSeasonByOrder.get(o)! })),
    },
    pieces: {
      file: lines.reduce((s, l) => s + l.fileTotal, 0),
      // Pièces GestLog des seules commandes présentes dans le fichier.
      db: lines.reduce((s, l) => s + l.dbTotal, 0),
    },
  };
}
