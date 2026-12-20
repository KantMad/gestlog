"use client";

import { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { Download, Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { fileStamp } from "@/lib/file-stamp";
import type { TexasLine } from "@/lib/texas-creation/deduction";
import type { RefItem, RefList } from "@/lib/texas-creation/referentiels";
import {
  COHERENCE_TOPIC_LABEL,
  EMPTY_COHERENCE,
  coherence,
  coherenceSheet,
  type CoherenceBase,
  type CoherenceTopic,
} from "@/lib/texas-creation/coherence";

const TOPICS: CoherenceTopic[] = ["categorie", "tailles", "poids", "matiere", "prix"];

/**
 * « Incohérences à vérifier » : ce qui sort de l'habitude, comparé aux produits déjà créés
 * dans Texas et aux autres produits de la sheet. Rien n'est corrigé automatiquement.
 */
export function CoherenceCard({
  lines,
  base,
  lists,
  sheetName,
  onOpen,
}: {
  lines: TexasLine[];
  base: CoherenceBase | undefined;
  lists: Partial<Record<RefList, RefItem[]>>;
  sheetName: string;
  onOpen: (key: string) => void;
}) {
  const findings = useMemo(() => coherence({ lines, base: base ?? EMPTY_COHERENCE, lists }), [lines, base, lists]);
  const [topic, setTopic] = useState<CoherenceTopic | "all">("all");
  if (findings.length === 0) return null;
  const counts = Object.fromEntries(TOPICS.map((t) => [t, findings.filter((f) => f.topic === t).length])) as Record<CoherenceTopic, number>;
  const shown = findings.filter((f) => topic === "all" || f.topic === topic);
  const products = new Set(findings.map((f) => f.key)).size;

  const exportExcel = () => {
    const rows = coherenceSheet(findings);
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = rows[0].map((h) => ({ wch: h === "Pourquoi" ? 80 : ["Ce produit", "D'habitude", "Libellé"].includes(h) ? 30 : 14 }));
    ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: rows[0].length - 1 } }) };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Incohérences");
    XLSX.writeFile(wb, `incoherences_${sheetName.replace(/[^\w-]+/g, "_") || "sheet"}_${fileStamp()}.xlsx`);
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Scale className="h-4 w-4" /> Incohérences à vérifier
          </CardTitle>
          <Button variant="outline" size="sm" onClick={exportExcel} className="gap-2">
            <Download className="h-4 w-4" /> Exporter les incohérences (Excel)
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          {products} produit(s) sortent de l&apos;habitude, comparés aux produits déjà créés dans Texas et aux autres
          produits de la sheet. Rien n&apos;est corrigé automatiquement et rien ne bloque : c&apos;est peut-être voulu,
          ou une erreur de saisie dans la sheet. Cliquer sur une référence ouvre le produit.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {(["all", ...TOPICS] as const).map((t) => (
            <Button
              key={t}
              size="sm"
              variant={topic === t ? "default" : "outline"}
              onClick={() => setTopic(t)}
              disabled={t !== "all" && counts[t] === 0}
            >
              {t === "all" ? `Tout (${findings.length})` : `${COHERENCE_TOPIC_LABEL[t]} (${counts[t]})`}
            </Button>
          ))}
        </div>
        <div className="max-h-[420px] overflow-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Référence</TableHead>
                <TableHead>Sujet</TableHead>
                <TableHead>Ce produit</TableHead>
                <TableHead>D&apos;habitude</TableHead>
                <TableHead>Pourquoi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((f, i) => (
                <TableRow key={i}>
                  <TableCell className="whitespace-nowrap font-mono text-xs">
                    <button type="button" className="underline-offset-2 hover:underline" onClick={() => onOpen(f.key)} title={`${f.libelle} — ligne ${f.row}`}>
                      {f.code}
                    </button>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {COHERENCE_TOPIC_LABEL[f.topic]}
                    <span className={cn("ml-1.5 rounded px-1 text-[11px]", f.source === "Texas" ? "bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200" : "bg-muted text-muted-foreground")}>
                      vs {f.source === "Texas" ? "Texas" : "sheet"}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-52 truncate text-sm font-medium text-amber-800 dark:text-amber-300" title={f.value}>{f.value}</TableCell>
                  <TableCell className="max-w-52 truncate text-sm" title={f.usual}>{f.usual}</TableCell>
                  <TableCell className="min-w-80 text-xs text-muted-foreground">{f.why}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
