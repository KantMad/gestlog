"use client";

import { useState } from "react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { CheckCircle2, Database, Plus, Trash2, Upload, XCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { parseTexasFile, REF_LISTS, REF_LIST_LABELS } from "@/lib/texas-creation/referentiels";
import { saveRule, sheetRows, type TexasContextResponse } from "./shared";
import { CorrespondanceDialog } from "./correspondance-dialog";

const RULE_LABELS: Record<string, string> = {
  TYPE: "Type de référence",
  COULEUR: "Couleur",
  COMPOSITION: "Composition",
  FOURNISSEUR: "Origine du fournisseur",
  FOURNISSEUR_CODE: "Code fournisseur",
  TAILLES: "Tailles",
};

interface Report {
  file: string;
  ok: boolean;
  text: string;
}

export function ReferentielsTab({
  ctx,
  onChanged,
}: {
  ctx: TexasContextResponse;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [reports, setReports] = useState<Report[]>([]);
  const [adding, setAdding] = useState(false);

  const handleFiles = async (files: FileList) => {
    setBusy(true);
    const out: Report[] = [];
    try {
      for (const f of Array.from(files)) {
        try {
          const wb = XLSX.read(await f.arrayBuffer());
          const name = wb.SheetNames[0];
          const parsed = parseTexasFile(name, sheetRows(wb, name));
          if (!parsed) {
            out.push({ file: f.name, ok: false, text: "fichier non reconnu (ce n'est pas un export Texas attendu)" });
            continue;
          }
          const r = await fetch("/api/texas-creation/referentiels", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(parsed),
          });
          if (!r.ok) throw new Error();
          const res: { templateKept?: boolean } = await r.json();
          const kept = res.templateKept ? " (export d'historique : trame actuelle conservée)" : "";
          out.push({
            file: f.name,
            ok: true,
            text:
              parsed.kind === "LIST"
                ? `${REF_LIST_LABELS[parsed.list]} : ${parsed.items.length} codes`
                : parsed.template === "PRODUITS"
                  ? `Trame produits + ${parsed.articles.length} produits Texas pour l'apprentissage${kept}`
                  : `Trame descriptions + ${parsed.articles.length} codes produits existants${kept}`,
          });
        } catch {
          out.push({ file: f.name, ok: false, text: "erreur de lecture ou d'enregistrement" });
        }
      }
      setReports(out);
      await onChanged();
      const okCount = out.filter((r) => r.ok).length;
      if (okCount) toast.success(`${okCount} fichier(s) enregistré(s)`);
    } finally {
      setBusy(false);
    }
  };

  const forget = async (kind: string, key: string) => {
    try {
      await saveRule({ kind, key, value: {}, remove: true });
      await onChanged();
      toast.success("Règle oubliée");
    } catch {
      toast.error("Impossible d'oublier la règle");
    }
  };

  const seasons = Object.entries(ctx.summary.seasons).sort((a, b) => b[1].produits - a[1].produits);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Déposer des fichiers Texas</CardTitle>
          <p className="text-sm text-muted-foreground">
            Listes exportées de Texas (CFamCol, FamStat, SFamStat, FamVCpta, GTaille, Marque,
            Origine, Composit, Fourniss) et exports produits (ExpPFTar, ExpPFComplements). Tu peux tout
            déposer d&apos;un coup : chaque fichier est reconnu à ses colonnes. Un fichier redéposé
            remplace l&apos;ancien. Les colonnes et valeurs par défaut des trames viennent d&apos;un
            export de <strong>saison</strong> (ex. S27) ; un export d&apos;historique (saison 000)
            sert seulement à l&apos;apprentissage.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <label
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center transition-colors",
              busy ? "opacity-60" : "hover:bg-muted/40"
            )}
          >
            <Upload className="h-6 w-6 text-muted-foreground" />
            <span className="text-sm font-medium">Choisir un ou plusieurs fichiers .xlsx</span>
            <span className="text-xs text-muted-foreground">{busy ? "Enregistrement…" : "Cliquer pour sélectionner"}</span>
            <input
              type="file"
              accept=".xlsx,.xls"
              multiple
              className="hidden"
              disabled={busy}
              onChange={(e) => {
                if (e.target.files?.length) handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
          {reports.length > 0 && (
            <ul className="space-y-1 text-sm">
              {reports.map((r) => (
                <li key={r.file} className="flex items-start gap-2">
                  {r.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  )}
                  <span>
                    <span className="font-medium">{r.file}</span> — {r.text}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Database className="h-4 w-4" /> Listes Texas
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableBody>
                {REF_LISTS.map((l) => (
                  <TableRow key={l}>
                    <TableCell>{REF_LIST_LABELS[l]}</TableCell>
                    <TableCell className="text-right">
                      {ctx.summary.lists[l] ? (
                        <Badge variant="secondary">{ctx.summary.lists[l]} codes</Badge>
                      ) : (
                        <Badge variant="destructive">manquante</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {(["PRODUITS", "DESCRIPTIONS"] as const).map((k) => {
                  const t = ctx.templates[k];
                  return (
                    <TableRow key={k}>
                      <TableCell>Trame {k === "PRODUITS" ? "produits (ExpPFTar)" : "descriptions (ExpPFComplements)"}</TableCell>
                      <TableCell className="text-right">
                        {t ? (
                          <Badge variant="secondary">{t.headers.length} colonnes</Badge>
                        ) : (
                          <Badge variant="destructive">manquante</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Apprentissage</CardTitle>
            <p className="text-sm text-muted-foreground">
              Produits déjà créés dans Texas, d&apos;où GestLog apprend les correspondances
              ({ctx.learned.articleCount} fiches complètes, {Object.keys(ctx.learned.byType).length} types de
              référence). Plus il y a de saisons dans l&apos;export ExpPFTar, moins il y a de cases à
              corriger.
            </p>
          </CardHeader>
          <CardContent>
            {seasons.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucun export produits déposé.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Saison</TableHead>
                    <TableHead className="text-right">Fiches complètes</TableHead>
                    <TableHead className="text-right">Codes connus</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {seasons.slice(0, 12).map(([s, v]) => (
                    <TableRow key={s}>
                      <TableCell className="font-mono">{s}</TableCell>
                      <TableCell className="text-right">{v.produits}</TableCell>
                      <TableCell className="text-right">{v.produits + v.descriptions}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Corrections mémorisées ({ctx.rules.length})</CardTitle>
            <Button size="sm" onClick={() => setAdding(true)} className="gap-1">
              <Plus className="h-4 w-4" /> Ajouter une correspondance
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Chaque correction faite à l&apos;écran de création est réappliquée aux saisons suivantes.
            « Ajouter une correspondance » permet d&apos;en saisir une à la main (pays d&apos;origine
            d&apos;un fournisseur, code douane d&apos;un type de produit…). « Oublier » revient à la
            déduction automatique.
          </p>
        </CardHeader>
        <CardContent>
          {ctx.rules.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune correction pour l&apos;instant.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Sorte</TableHead>
                    <TableHead>Pour</TableHead>
                    <TableHead>Valeurs</TableHead>
                    <TableHead>Par</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ctx.rules.map((r) => (
                    <TableRow key={`${r.kind}|${r.key}`}>
                      <TableCell className="whitespace-nowrap">{RULE_LABELS[r.kind] ?? r.kind}</TableCell>
                      <TableCell className="font-mono text-xs">{r.key}</TableCell>
                      <TableCell className="text-xs">
                        {Object.entries(r.value)
                          .map(([k, v]) => `${k} = ${v}`)
                          .join(" · ")}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{r.updatedBy ?? "—"}</TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="xs" onClick={() => forget(r.kind, r.key)} className="gap-1">
                          <Trash2 className="h-3 w-3" /> Oublier
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
      {adding && <CorrespondanceDialog ctx={ctx} onClose={() => setAdding(false)} onSaved={onChanged} />}
    </div>
  );
}
