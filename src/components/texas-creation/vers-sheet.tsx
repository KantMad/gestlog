"use client";

import { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { ClipboardCopy, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fileStamp } from "@/lib/file-stamp";
import { clipboardText, sheetProductRows, versSheet, type VersSheetInput } from "@/lib/texas-creation/vers-sheet";

/**
 * Produits créés directement dans Texas, absents de la sheet : lignes au format de la sheet, à
 * copier-coller dessous (ou à télécharger en Excel).
 */
export function VersSheet({ header, sheetBrand, codes, season, products, descriptions, lines, lists, tarifs }: VersSheetInput) {
  const items = useMemo(
    () => versSheet({ header, sheetBrand, codes, season, products, descriptions, lines, lists, tarifs }),
    [header, sheetBrand, codes, season, products, descriptions, lines, lists, tarifs]
  );
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const chosen = items.filter((p) => !excluded.has(p.code));
  const rows = sheetProductRows(chosen);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(clipboardText(rows));
      toast.success(`${chosen.length} produit(s) copié(s), ${rows.length} lignes`, {
        description: "Dans la sheet, clique sur la colonne A de la première ligne libre, puis colle.",
      });
    } catch {
      toast.error("Copie refusée par le navigateur : utilise le fichier Excel");
    }
  };

  const exportExcel = () => {
    const head = Array.from(header, (h) => (h === null || h === undefined ? "" : String(h)));
    const ws = XLSX.utils.aoa_to_sheet([head, ...rows.map((r) => r.map((c) => (c === "" ? null : c)))]);
    ws["!cols"] = head.map((h) => ({ wch: Math.min(40, Math.max(8, h.length + 2)) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "À coller dans la sheet");
    XLSX.writeFile(wb, `texas_vers_sheet_${season || "saison"}_${fileStamp()}.xlsx`);
  };

  if (!items.length) return null;
  return (
    <div className="space-y-3 rounded-md border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <p className="text-sm font-medium">{items.length} produit(s) dans Texas à ajouter à la sheet</p>
          <p className="text-sm text-muted-foreground">
            Lignes au format de ta sheet, colonne par colonne. Copie, puis colle dans la colonne A de la première ligne
            libre. Ce que Texas ne connaît pas reste vide.
            {!descriptions && " Dépose aussi l'export des descriptions pour les remplir."}
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" className="gap-2" onClick={copy} disabled={!chosen.length}>
            <ClipboardCopy className="h-4 w-4" /> Copier pour la sheet ({chosen.length})
          </Button>
          <Button variant="outline" size="sm" className="gap-2" onClick={exportExcel} disabled={!chosen.length}>
            <Download className="h-4 w-4" /> Excel
          </Button>
        </div>
      </div>
      <div className="max-h-80 overflow-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8">
                <input
                  type="checkbox"
                  aria-label="Tout cocher ou décocher"
                  checked={chosen.length === items.length}
                  onChange={(e) => setExcluded(e.target.checked ? new Set() : new Set(items.map((p) => p.code)))}
                />
              </TableHead>
              <TableHead>Référence</TableHead>
              <TableHead>Rayon</TableHead>
              <TableHead>Libellé</TableHead>
              <TableHead>Couleurs</TableHead>
              <TableHead>À compléter ou vérifier</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((p) => (
              <TableRow key={p.code}>
                <TableCell>
                  <input
                    type="checkbox"
                    aria-label={`Prendre ${p.code}`}
                    checked={!excluded.has(p.code)}
                    onChange={(e) => {
                      const next = new Set(excluded);
                      if (e.target.checked) next.delete(p.code);
                      else next.add(p.code);
                      setExcluded(next);
                    }}
                  />
                </TableCell>
                <TableCell className="whitespace-nowrap font-mono text-xs">{p.code}</TableCell>
                <TableCell className="whitespace-nowrap text-sm">{p.category}</TableCell>
                <TableCell className="text-sm">{p.libelle}</TableCell>
                <TableCell className="text-sm">{p.colors}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{p.notes.join(" · ")}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
