import { parseSizeScale, sumQuantities, type SizeQuantities } from "@/lib/utils";

// Pièces NON RÉPARTIES (laissées au fournisseur) d'une répartition : pour chaque produit,
// DISPONIBLE (reçu − échantillons − déjà réparti dans d'autres répartitions validées ; en
// base production : le prévu prod) − RÉPARTI dans la répartition en cours, taille par taille.
// Sert à l'export Excel « Pièces non réparties ».

export interface LeftoverProductInfo {
  reference: string;
  color: string;
  colorLabel: string | null;
  sizeScale: string;
}

export interface LeftoverRow {
  productId: string;
  supplier: string;
  reference: string;
  color: string;
  colorLabel: string;
  size: string;
  ean: string;
  available: number;
  allocated: number;
  leftover: number;
}

export interface LeftoverInput {
  // Disponible par produit et taille.
  available: Record<string, SizeQuantities>;
  // Réparti par produit et taille dans la répartition en cours (toutes boutiques).
  allocatedByProduct: Record<string, SizeQuantities>;
  products: Record<string, LeftoverProductInfo>;
  eansByProduct: Record<string, Record<string, string>>;
  // Nom(s) de fournisseur par produit (plusieurs → joints par « / »).
  supplierNamesByProduct: Record<string, string[]>;
  // Produits à garder (filtre fournisseur de l'export). Absent = tous.
  keepProduct?: (productId: string) => boolean;
}

export function buildLeftoverRows(input: LeftoverInput): LeftoverRow[] {
  const rows: LeftoverRow[] = [];
  for (const [pid, stock] of Object.entries(input.available)) {
    if (input.keepProduct && !input.keepProduct(pid)) continue;
    const used = input.allocatedByProduct[pid] || {};
    const info = input.products[pid];
    const scale = info ? parseSizeScale(info.sizeScale) : [];
    // Ordre des tailles : grille produit, puis tailles hors grille éventuelles.
    const sizes = [...scale, ...Object.keys(stock).filter((s) => !scale.includes(s))];
    for (const size of sizes) {
      const avail = stock[size] || 0;
      const alloc = used[size] || 0;
      const left = avail - alloc;
      if (left <= 0) continue;
      rows.push({
        productId: pid,
        supplier: (input.supplierNamesByProduct[pid] || []).join(" / ") || "—",
        reference: info?.reference || pid,
        color: info?.color || "",
        colorLabel: info?.colorLabel || "",
        size,
        ean: input.eansByProduct[pid]?.[size] || "",
        available: avail,
        allocated: alloc,
        leftover: left,
      });
    }
  }
  // Fournisseur, puis référence, puis couleur ; l'ordre des tailles (grille) est préservé.
  const order = new Map(rows.map((r, i) => [r, i]));
  rows.sort(
    (a, b) =>
      a.supplier.localeCompare(b.supplier, "fr") ||
      a.reference.localeCompare(b.reference, "fr") ||
      a.color.localeCompare(b.color, "fr") ||
      order.get(a)! - order.get(b)!
  );
  return rows;
}

// Synthèse par produit (une ligne par référence × couleur) : tailles en colonnes.
export function summarizeLeftover(rows: LeftoverRow[]): {
  supplier: string;
  reference: string;
  color: string;
  colorLabel: string;
  bySize: SizeQuantities;
  total: number;
}[] {
  const m = new Map<string, { supplier: string; reference: string; color: string; colorLabel: string; bySize: SizeQuantities }>();
  for (const r of rows) {
    const k = `${r.supplier}|${r.reference}|${r.color}`;
    const e = m.get(k) || { supplier: r.supplier, reference: r.reference, color: r.color, colorLabel: r.colorLabel, bySize: {} };
    e.bySize[r.size] = (e.bySize[r.size] || 0) + r.leftover;
    m.set(k, e);
  }
  return [...m.values()].map((e) => ({ ...e, total: sumQuantities(e.bySize) }));
}

// Contenu des deux onglets de l'Excel (commun à la simulation et à l'historique) :
// « Synthèse par produit » (tailles en colonnes) et « Détail par taille ».
export function leftoverSheets(
  rows: LeftoverRow[],
  availLabel: string
): { synth: Record<string, string | number>[]; detail: Record<string, string | number>[]; total: number; productCount: number } {
  const detail = rows.map((r) => ({
    Fournisseur: r.supplier,
    Référence: r.reference,
    Couleur: r.color,
    "Libellé couleur": r.colorLabel,
    Taille: r.size,
    EAN: r.ean,
    [availLabel]: r.available,
    Réparti: r.allocated,
    "Non réparti": r.leftover,
  }));
  const summary = summarizeLeftover(rows);
  const allSizes: string[] = [];
  for (const r of rows) if (!allSizes.includes(r.size)) allSizes.push(r.size);
  const synth = summary.map((p) => {
    const row: Record<string, string | number> = {
      Fournisseur: p.supplier,
      Référence: p.reference,
      Couleur: p.color,
      "Libellé couleur": p.colorLabel,
    };
    for (const sz of allSizes) row[sz] = p.bySize[sz] || "";
    row["Total non réparti"] = p.total;
    return row;
  });
  return { synth, detail, total: rows.reduce((a, r) => a + r.leftover, 0), productCount: summary.length };
}
