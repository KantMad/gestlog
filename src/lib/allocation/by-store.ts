// Export « par boutique » d'une répartition : un onglet récapitulatif, puis un onglet par
// boutique avec ce qui lui a été réparti (référence, couleur, taille, EAN, quantité).
// Fonction pure : l'écran lui passe les lignes de la session, elle rend les onglets.

import { safeSheetName } from "@/lib/lancement-commande";

export interface ByStoreLine {
  clientName: string;
  clientCode: string;
  productReference: string;
  productColor: string;
  productColorLabel: string;
  productId: string;
  sizeScale: string[];
  allocated: Record<string, number>;
  status: string;
}

export interface ByStoreSheet {
  name: string;
  rows: Record<string, string | number>[];
}

const cmp = (a: string, b: string) => a.localeCompare(b, "fr", { sensitivity: "base", numeric: true });

export function buildByStoreSheets(
  lines: ByStoreLine[],
  eansByProduct: Record<string, Record<string, string>>
): { sheets: ByStoreSheet[]; storeCount: number; total: number; missingEans: number } {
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
  const recap: Record<string, string | number>[] = [];
  const storeSheets: ByStoreSheet[] = [];
  let total = 0;
  let missingEans = 0;

  for (const s of ordered) {
    s.lines.sort((a, b) => cmp(a.productReference, b.productReference) || cmp(a.productColor, b.productColor));
    const rows: Record<string, string | number>[] = [];
    let storeTotal = 0;
    for (const l of s.lines) {
      const eans = eansByProduct[l.productId] || {};
      // Tailles dans l'ordre de la grille du produit, puis celles hors grille.
      const sizes = [...l.sizeScale, ...Object.keys(l.allocated).filter((z) => !l.sizeScale.includes(z))];
      for (const size of sizes) {
        const qty = l.allocated[size] || 0;
        if (qty <= 0) continue;
        const ean = eans[size];
        if (!ean) missingEans++;
        rows.push({
          Référence: l.productReference,
          Couleur: l.productColor,
          "Libellé couleur": l.productColorLabel || "",
          Taille: size,
          EAN: ean || `MANQUANT_${l.productReference}_${l.productColor}_${size}`,
          Quantité: qty,
        });
        storeTotal += qty;
      }
    }
    rows.push({ Référence: "TOTAL", Couleur: "", "Libellé couleur": "", Taille: "", EAN: "", Quantité: storeTotal });
    total += storeTotal;
    recap.push({
      Boutique: s.name,
      "Code boutique": s.code,
      "Références × couleurs": s.lines.length,
      Pièces: storeTotal,
    });
    storeSheets.push({ name: safeSheetName(s.name || s.code, taken), rows });
  }
  recap.push({ Boutique: "TOTAL", "Code boutique": "", "Références × couleurs": "", Pièces: total });

  return {
    sheets: [{ name: "Récapitulatif", rows: recap }, ...storeSheets],
    storeCount: ordered.length,
    total,
    missingEans,
  };
}
