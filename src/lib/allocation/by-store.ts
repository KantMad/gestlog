// Export « par boutique » d'une répartition : un onglet récapitulatif, puis un onglet par
// boutique avec ce qui lui a été réparti : une ligne par référence × couleur, tailles en colonnes.
// Fonction pure : l'écran lui passe les lignes de la session, elle rend les onglets.

import { safeSheetName } from "@/lib/lancement-commande";
import { sizeRank } from "@/lib/size-order";

export interface ByStoreLine {
  clientName: string;
  clientCode: string;
  productReference: string;
  productColor: string;
  productColorLabel: string;
  productId: string;
  allocated: Record<string, number>;
  status: string;
}

export interface ByStoreSheet {
  name: string;
  /** Lignes du tableau, en-tête en premier (tableau de tableaux : l'ordre des colonnes est
   *  garanti, ce qui n'est pas le cas avec des objets dont les clés sont des tailles « 38 »). */
  aoa: (string | number)[][];
}

const cmp = (a: string, b: string) => a.localeCompare(b, "fr", { sensitivity: "base", numeric: true });

export function buildByStoreSheets(
  lines: ByStoreLine[]
): { sheets: ByStoreSheet[]; storeCount: number; total: number } {
  type Store = { name: string; code: string; lines: ByStoreLine[] };
  const stores = new Map<string, Store>();
  for (const l of lines) {
    if (l.status === "ANNULE") continue;
    if (!Object.values(l.allocated).some((q) => q > 0)) continue;
    const key = l.clientCode || l.clientName;
    if (!stores.has(key)) stores.set(key, { name: l.clientName, code: l.clientCode, lines: [] });
    stores.get(key)!.lines.push(l);
  }
  const ordered = [...stores.values()].sort((a, b) => cmp(a.name, b.name) || cmp(a.code, b.code));

  const taken = new Set<string>(["récapitulatif"]);
  const recap: (string | number)[][] = [["Boutique", "Code boutique", "Références × couleurs", "Pièces"]];
  const storeSheets: ByStoreSheet[] = [];
  let total = 0;

  for (const s of ordered) {
    s.lines.sort((a, b) => cmp(a.productReference, b.productReference) || cmp(a.productColor, b.productColor));
    // Colonnes de tailles : toutes celles réparties à cette boutique, dans l'ordre d'habillage.
    // (Pas de fusion des orthographes type XXL/2XL : chaque colonne lit sa clé telle quelle.)
    const sizes = [
      ...new Set(s.lines.flatMap((l) => Object.entries(l.allocated).filter(([, q]) => q > 0).map(([z]) => z))),
    ].sort((a, b) => sizeRank(a) - sizeRank(b) || a.localeCompare(b, "fr"));
    const aoa: (string | number)[][] = [["Référence", "Couleur", "Libellé couleur", ...sizes, "Total"]];
    const bySizeTotal = sizes.map(() => 0);
    let storeTotal = 0;
    for (const l of s.lines) {
      let lineTotal = 0;
      const cells = sizes.map((z, i) => {
        const q = l.allocated[z] || 0;
        if (q <= 0) return "";
        lineTotal += q;
        bySizeTotal[i] += q;
        return q;
      });
      aoa.push([l.productReference, l.productColor, l.productColorLabel || "", ...cells, lineTotal]);
      storeTotal += lineTotal;
    }
    aoa.push(["TOTAL", "", "", ...bySizeTotal.map((q) => q || ""), storeTotal]);
    total += storeTotal;
    recap.push([s.name, s.code, s.lines.length, storeTotal]);
    storeSheets.push({ name: safeSheetName(s.name || s.code, taken), aoa });
  }
  recap.push(["TOTAL", "", "", total]);

  return {
    sheets: [{ name: "Récapitulatif", aoa: recap }, ...storeSheets],
    storeCount: ordered.length,
    total,
  };
}
