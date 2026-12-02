"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { COLUMN_FALLBACK, DEFAULT_TARIFS, TARIF_LABELS, tarifColumns } from "@/lib/texas-creation/deduction";
import { saveRule } from "./shared";

// Tarifs générés dans la trame produits : chaque tarif = une ligne de plus par produit
// (« Tarif-Saison tarif » = <code>-<saison>), son prix lu dans la colonne choisie de la
// sheet. Mémorisé une fois pour toutes (règle TARIFS|config).
export function TarifsCard({
  tarifs,
  headers,
  onSaved,
}: {
  tarifs: Record<string, string>;
  headers: { label: string; key: string }[];
  onSaved: () => Promise<void>;
}) {
  const initial = Object.entries(tarifs).map(([code, column]) => ({ code, column }));
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(rows) !== JSON.stringify(initial);

  const save = async () => {
    const clean = rows.map((r) => ({ code: r.code.trim(), column: r.column })).filter((r) => r.code && r.column);
    if (clean.some((r) => !/^[A-Z0-9]{3}$/i.test(r.code))) {
      toast.error("Un code tarif fait 3 caractères (ex. 000)");
      return;
    }
    setBusy(true);
    try {
      await saveRule({
        kind: "TARIFS",
        key: "config",
        value: Object.fromEntries(clean.map((r) => [r.code.toUpperCase(), r.column])),
      });
      await onSaved();
      toast.success("Tarifs enregistrés");
    } catch {
      toast.error("Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  };

  const known = new Set(headers.map((h) => h.key));

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Tarifs</CardTitle>
        <p className="text-sm text-muted-foreground">
          Un tarif = une ligne de plus par produit dans la trame, avec le prix de la colonne
          choisie (arrondi à 2 décimales) recopié sur toutes ses tailles.
        </p>
      </CardHeader>
      <CardContent className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <Input
              value={r.code}
              onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, code: e.target.value.toUpperCase() } : x)))}
              placeholder="000"
              list="texas-tarifs"
              className="h-8 w-20 font-mono"
              aria-label="Code tarif"
            />
            <span className="w-44 truncate text-xs text-muted-foreground">
              {TARIF_LABELS[r.code.trim()] ?? (r.code.trim() ? "code inconnu de la liste Texas" : "")}
            </span>
            <span className="text-sm text-muted-foreground">←</span>
            {[0, 1].map((slot) => {
              const cols = tarifColumns(r.column);
              const value = cols[slot] ?? "";
              const set = (v: string) => {
                const next = [...cols];
                next[slot] = v;
                const column = [next[0] ?? "", next[1] ?? ""].filter(Boolean).join(COLUMN_FALLBACK);
                setRows((rs) => rs.map((x, j) => (j === i ? { ...x, column } : x)));
              };
              return (
                <span key={slot} className="flex items-center gap-2">
                  {slot === 1 && <span className="text-xs text-muted-foreground">sinon</span>}
                  <select
                    className="h-8 max-w-56 rounded-md border bg-background px-2 text-sm"
                    value={value}
                    onChange={(e) => set(e.target.value)}
                    aria-label={slot === 0 ? "Colonne de prix" : "Colonne si la première est vide"}
                  >
                    {slot === 0 && !known.has(value) && <option value={value}>{value || "— choisir une colonne —"}</option>}
                    {slot === 1 && <option value="">— aucune —</option>}
                    {slot === 1 && value && !known.has(value) && <option value={value}>{value}</option>}
                    {headers.map((h) => (
                      <option key={h.key} value={h.key}>
                        {h.label}
                      </option>
                    ))}
                  </select>
                </span>
              );
            })}
            <Button variant="ghost" size="icon-sm" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} aria-label="Retirer ce tarif">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <datalist id="texas-tarifs">
          {Object.entries(TARIF_LABELS).map(([c, l]) => (
            <option key={c} value={c}>
              {l}
            </option>
          ))}
        </datalist>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button variant="outline" size="sm" className="gap-1" onClick={() => setRows((rs) => [...rs, { code: "", column: "" }])}>
            <Plus className="h-4 w-4" /> Ajouter un tarif
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setRows(Object.entries(DEFAULT_TARIFS).map(([code, column]) => ({ code, column })))}
          >
            Reprendre les tarifs proposés
          </Button>
          {dirty && (
            <Button size="sm" onClick={save} disabled={busy}>
              {busy ? "Enregistrement…" : "Enregistrer les tarifs"}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
