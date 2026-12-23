"use client";

import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { Download, ShieldCheck, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { fileStamp } from "@/lib/file-stamp";
import { TARIF_LABELS, type TexasLine } from "@/lib/texas-creation/deduction";
import type { RefItem, RefList } from "@/lib/texas-creation/referentiels";
import {
  CONTROLE_LEVEL_LABEL,
  controle,
  controleSheets,
  exportKind,
  exportRows,
  type ControleFinding,
  type ControleLevel,
  type TexasRow,
} from "@/lib/texas-creation/controle";
import type { CollectionBrand } from "@/lib/texas-creation/collection";
import { loadTravail, saveTravail } from "@/lib/texas-creation/travail";
import { depositLabel, sheetRows } from "./shared";
import { VersSheet } from "./vers-sheet";

const LEVEL_STYLE: Record<ControleLevel, string> = {
  produit: "bg-red-600 text-white dark:bg-red-700",
  absent: "bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-200",
  ecart: "bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-200",
  vide: "bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200",
  incoherent: "bg-purple-100 text-purple-800 dark:bg-purple-950/50 dark:text-purple-200",
  info: "bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200",
};

/** Export Texas déposé, gardé d'une visite à l'autre. */
interface SavedExport {
  name: string;
  rows: TexasRow[];
  at: number;
}
interface SavedControle {
  products: SavedExport | null;
  descriptions: SavedExport | null;
}

const LEVELS: ControleLevel[] = ["produit", "absent", "ecart", "vide", "incoherent", "info"];

/**
 * Contrôle après import : on dépose l'export Texas de la saison (produits, et si possible
 * descriptions) ; GestLog le compare à la sheet chargée au-dessus.
 */
export function ControleCard({
  userId,
  lines,
  season,
  collection,
  brand,
  struck,
  lists,
  sheetName,
  header,
  sheetBrand,
  tarifs,
  onOpen,
}: {
  userId: string;
  lines: TexasLine[];
  season: string;
  collection: string;
  brand: string;
  /** Références entièrement barrées dans la sheet : hors comparaison. */
  struck: string[];
  lists: Partial<Record<RefList, RefItem[]>>;
  sheetName: string;
  /** Ligne d'en-tête de la sheet : colonnes des lignes à y coller. */
  header: unknown[];
  sheetBrand: CollectionBrand;
  tarifs: Record<string, string>;
  /** Ouvre la fenêtre du produit, avec toutes les remarques du contrôle sur lui. */
  onOpen: (key: string, findings: ControleFinding[]) => void;
}) {
  const [{ products, descriptions }, setFiles] = useState<SavedControle>({ products: null, descriptions: null });
  const [restoring, setRestoring] = useState(true);
  const keep = (next: SavedControle) => {
    setFiles(next);
    void saveTravail(userId, "controle", next);
  };
  // Retour sur l'écran : on reprend les exports Texas déjà déposés.
  useEffect(() => {
    let current = true;
    loadTravail<SavedControle>(userId, "controle").then((saved) => {
      if (!current) return;
      if (saved) setFiles(saved);
      setRestoring(false);
    });
    return () => {
      current = false;
    };
  }, [userId]);
  const [filter, setFilter] = useState<ControleLevel | "all">("all");

  const result = useMemo(
    () =>
      products
        ? controle({ lines, season, collection, brand, struck, products: products.rows, descriptions: descriptions?.rows, lists })
        : null,
    [lines, season, collection, brand, struck, products, descriptions, lists]
  );

  const handleFiles = async (files: FileList) => {
    const next: SavedControle = { products, descriptions };
    for (const f of Array.from(files)) {
      try {
        const wb = XLSX.read(await f.arrayBuffer());
        const name = wb.SheetNames.find((n) => exportKind(sheetRows(wb, n)));
        const rows = name ? sheetRows(wb, name) : [];
        const kind = name ? exportKind(rows) : null;
        if (kind === "PRODUITS") next.products = { name: f.name, rows: exportRows(rows), at: Date.now() };
        else if (kind === "DESCRIPTIONS") next.descriptions = { name: f.name, rows: exportRows(rows), at: Date.now() };
        else toast.error(`« ${f.name} » n'est pas un export produits (ExpPFTar) ni descriptions (ExpPFComplements) de Texas`);
      } catch {
        toast.error(`Impossible de lire « ${f.name} »`);
      }
    }
    keep(next);
  };

  const exportExcel = () => {
    if (!result) return;
    const wb = XLSX.utils.book_new();
    for (const { name, rows } of controleSheets(result)) {
      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws["!cols"] = rows[0].map((h) => ({ wch: ["Remarques", "Remarque", "Attendu (sheet)", "Dans Texas"].includes(h) ? 45 : Math.max(12, h.length + 2) }));
      ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: rows[0].length - 1 } }) };
      XLSX.utils.book_append_sheet(wb, ws, name);
    }
    XLSX.writeFile(wb, `controle_texas_${season.trim().toUpperCase() || "saison"}_${fileStamp()}.xlsx`);
  };

  const keyOf = useMemo(() => new Map(lines.map((l) => [l.fields.code.value.toUpperCase(), l.key])), [lines]);
  const counts = Object.fromEntries(LEVELS.map((lv) => [lv, result?.findings.filter((f) => f.level === lv).length ?? 0])) as Record<ControleLevel, number>;
  const shown = (result?.findings ?? []).filter((f) => filter === "all" || f.level === filter);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-50">
              <ShieldCheck className="h-5 w-5 text-sky-600" />
            </div>
            <div>
              <CardTitle className="text-base">Contrôle après import dans Texas</CardTitle>
              <p className="text-sm text-muted-foreground">
                Après l&apos;import, exporte de Texas les produits de la saison {season || "…"} (ExpPFTar, avec les
                tarifs) et leurs descriptions (ExpPFComplements), puis dépose-les ici : GestLog les compare à la sheet
                « {sheetName} ».
              </p>
            </div>
          </div>
          {result && result.findings.length > 0 && (
            <Button variant="outline" size="sm" className="gap-2" onClick={exportExcel}>
              <Download className="h-4 w-4" /> Exporter le contrôle (Excel)
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed px-4 py-3 text-sm transition-colors hover:bg-muted/40">
            <Upload className="h-4 w-4 text-muted-foreground" />
            Déposer les exports Texas (.xlsx)
            <input
              type="file"
              accept=".xlsx,.xls"
              multiple
              className="hidden"
              disabled={restoring}
              onChange={(e) => {
                if (e.target.files?.length) handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
          {[
            ["Produits", products, () => keep({ products: null, descriptions })] as const,
            ["Descriptions", descriptions, () => keep({ products, descriptions: null })] as const,
          ].map(([label, f, clear]) => (
            <span key={label} className={cn("flex items-center gap-1 rounded-md border px-2 py-1 text-xs", !f && "text-muted-foreground")}>
              {label} : {f ? `${f.name} (${depositLabel(f.at)})` : "non déposé"}
              {f && (
                <button type="button" onClick={clear} aria-label={`Retirer ${label}`}>
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
        </div>

        {result && (
          <>
            <p className="text-sm">
              <b>{result.found}</b> produit(s) de la sheet sur {result.checked} trouvés dans Texas (saison {season}),{" "}
              <b>{result.clean}</b> sans aucune remarque. {result.texasCount} produit(s) de la saison dans l&apos;export.
              {result.struckInTexas.length > 0 && (
                <span className="text-muted-foreground" title={result.struckInTexas.join(", ")}>
                  {" "}
                  {result.struckInTexas.length} produit(s) barré(s) dans la sheet, laissé(s) hors comparaison.
                </span>
              )}
              {!result.hasPrices && (
                <span className="text-amber-700"> L&apos;export ne contient aucun tarif : les prix ne sont pas contrôlés.</span>
              )}
              {!result.hasDescriptions && (
                <span className="text-muted-foreground"> Descriptions non contrôlées (export ExpPFComplements non déposé).</span>
              )}
            </p>
            {result.uncheckedTarifs.length > 0 && (
              <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <b>Prix non contrôlés : {result.uncheckedTarifs.map((t) => (TARIF_LABELS[t] ? `${t} (${TARIF_LABELS[t]})` : t)).join(", ")}.</b>{" "}
                {result.exportTarifs.length > 0
                  ? `L'export Texas déposé ne contient que le(s) tarif(s) ${result.exportTarifs.join(", ")}, quel que soit le produit.`
                  : "L'export Texas déposé ne contient aucun tarif pour cette saison."}{" "}
                Ces prix sont peut-être bien dans Texas : pour les contrôler, dépose un export qui contient tous les tarifs.
              </p>
            )}
            {products && result.extraCodes.length > 0 && (
              <VersSheet
                header={header}
                sheetBrand={sheetBrand}
                codes={result.extraCodes}
                season={season}
                products={products.rows}
                descriptions={descriptions?.rows}
                lines={lines}
                lists={lists}
                tarifs={tarifs}
              />
            )}
            {result.findings.length === 0 ? (
              <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                Tout correspond : chaque produit de la sheet est dans Texas, avec les mêmes informations
                {result.uncheckedTarifs.length > 0 ? " (hors prix non contrôlés)" : ""}.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {(["all", ...LEVELS] as const).map((lv) => (
                    <Button
                      key={lv}
                      size="sm"
                      variant={filter === lv ? "default" : "outline"}
                      onClick={() => setFilter(lv)}
                      disabled={lv !== "all" && counts[lv] === 0}
                    >
                      {lv === "all" ? `Tout (${result.findings.length})` : `${CONTROLE_LEVEL_LABEL[lv]} (${counts[lv]})`}
                    </Button>
                  ))}
                </div>
                <div className="max-h-[480px] overflow-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Référence</TableHead>
                        <TableHead>Résultat</TableHead>
                        <TableHead>Contrôle</TableHead>
                        <TableHead>Attendu (sheet)</TableHead>
                        <TableHead>Dans Texas</TableHead>
                        <TableHead>Remarque</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shown.map((f, i) => {
                        const key = keyOf.get(f.code);
                        return (
                          <TableRow key={i}>
                            <TableCell className="whitespace-nowrap font-mono text-xs">
                              {key ? (
                                <button type="button" className="underline-offset-2 hover:underline" onClick={() => onOpen(key, result.findings.filter((x) => x.code === f.code))} title={f.libelle}>
                                  {f.code}
                                </button>
                              ) : (
                                <span title={f.libelle}>{f.code}</span>
                              )}
                            </TableCell>
                            <TableCell>
                              <span className={cn("whitespace-nowrap rounded px-1.5 py-0.5 text-xs", LEVEL_STYLE[f.level])}>{CONTROLE_LEVEL_LABEL[f.level]}</span>
                            </TableCell>
                            <TableCell className="min-w-36 whitespace-normal text-sm">{f.what}</TableCell>
                            <TableCell className="min-w-48 max-w-80 whitespace-normal break-words text-sm">{f.expected}</TableCell>
                            <TableCell className="min-w-40 max-w-80 whitespace-normal break-words text-sm">{f.texas}</TableCell>
                            <TableCell className="min-w-40 max-w-72 whitespace-normal text-xs text-muted-foreground">{f.note}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
