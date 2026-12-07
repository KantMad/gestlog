"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, ClipboardList, Download, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { FixKind, ProblemGroup, ProblemLevel } from "@/lib/texas-creation/problems";

const DOT: Record<ProblemLevel, string> = {
  missing: "bg-red-500",
  soft: "bg-red-300",
  guess: "bg-amber-400",
  info: "bg-sky-400",
};

const SHOWN = 12;

/** Encadré « À corriger » : chaque sorte de problème expliquée, avec ses références (un clic
 *  ouvre la fenêtre du produit). */
export function ProblemsCard({
  groups,
  onOpen,
  onFix,
  onExport,
}: {
  groups: ProblemGroup[];
  /** Télécharge l'Excel des anomalies (à transmettre aux collègues). */
  onExport: () => void;
  onOpen: (key: string) => void;
  /** Ouvre la fenêtre « Ajouter une correspondance », pré-remplie. */
  onFix: (kind: FixKind, key: string) => void;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [all, setAll] = useState<Record<string, boolean>>({});
  if (groups.length === 0) return null;
  const red = groups.filter((g) => g.level === "missing");
  const redRefs = new Set(red.flatMap((g) => g.refs.map((r) => r.key))).size;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <ClipboardList className="h-4 w-4" /> À corriger
          </CardTitle>
          <Button variant="outline" size="sm" onClick={onExport} className="gap-2">
            <Download className="h-4 w-4" /> Exporter les anomalies (Excel)
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          {redRefs > 0
            ? `${redRefs} produit(s) bloqué(s) par au moins une case rouge bloquante, à corriger avant de générer. `
            : "Aucune case rouge bloquante : tout peut être généré. "}
          {groups.some((g) => g.level === "soft") &&
            "Code douane, composition, fournisseur et origine ne bloquent pas : s'ils manquent, la case sort vide, à compléter dans Texas. "}
          Cliquer sur une ligne pour l&apos;explication, puis sur une référence pour ouvrir le produit.
        </p>
      </CardHeader>
      <CardContent className="space-y-1">
        {groups.map((g) => {
          const isOpen = open[g.id] ?? false;
          const refs = all[g.id] ? g.refs : g.refs.slice(0, SHOWN);
          return (
            <div key={g.id} className="rounded-md border">
              <button
                type="button"
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted/40"
                onClick={() => setOpen((o) => ({ ...o, [g.id]: !isOpen }))}
                aria-expanded={isOpen}
              >
                {isOpen ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", DOT[g.level])} />
                <span className="font-medium">{g.title}</span>
                {g.level === "soft" && (
                  <span className="shrink-0 rounded bg-muted px-1.5 text-[11px] text-muted-foreground">non bloquant</span>
                )}
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">{g.refs.length} produit(s)</span>
              </button>
              {isOpen && (
                <div className="space-y-2 border-t px-3 py-3 text-sm">
                  <p>
                    <span className="font-medium">Ce que ça veut dire : </span>
                    {g.why}
                  </p>
                  <p>
                    <span className="font-medium">À faire : </span>
                    {g.todo}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {refs.map((r) => (
                      <button
                        key={r.key}
                        type="button"
                        onClick={() => onOpen(r.key)}
                        className="rounded border bg-muted/40 px-2 py-0.5 text-xs hover:bg-muted"
                        title="Ouvrir le produit"
                      >
                        <span className="font-mono">{r.reference}</span>
                        {r.detail && <span className="text-muted-foreground"> — {r.detail}</span>}
                      </button>
                    ))}
                    {g.refs.length > SHOWN && !all[g.id] && (
                      <button
                        type="button"
                        onClick={() => setAll((a) => ({ ...a, [g.id]: true }))}
                        className="px-2 py-0.5 text-xs text-muted-foreground underline"
                      >
                        + {g.refs.length - SHOWN} autre(s)
                      </button>
                    )}
                  </div>
                  {g.fix && (
                    <div className="flex flex-wrap items-center gap-1.5 border-t pt-2">
                      <span className="text-xs font-medium">Ajouter la correspondance :</span>
                      {[...new Set(g.refs.flatMap((r) => r.fixKeys ?? []))].map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => onFix(g.fix!, k)}
                          className="inline-flex items-center gap-1 rounded border border-primary/40 px-2 py-0.5 text-xs text-primary hover:bg-primary/10"
                        >
                          <Plus className="h-3 w-3" /> {k}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
