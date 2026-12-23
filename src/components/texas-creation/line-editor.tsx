"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { CONTROLE_LEVEL_LABEL, type ControleFinding } from "@/lib/texas-creation/controle";
import { norm, type RefList } from "@/lib/texas-creation/referentiels";
import {
  compositionKey,
  LIBELLE_MAX,
  TARIF_LABELS,
  supplierKey,
  type Field,
  type LineField,
  type LineOverrides,
  type TexasContext,
  type TexasLine,
} from "@/lib/texas-creation/deduction";
import { saveRule, STATUS_STYLE, StatusDot } from "./shared";

const LABELS: Record<LineField, string> = {
  code: "Code produit",
  libelle: "Libellé (40 caractères max., espaces compris)",
  famStat: "Famille statistique",
  sFamStat: "Sous-famille statistique",
  famCpta: "Famille comptable",
  ncee: "Code interne NCEE (douane)",
  gamme: "Gamme de tailles",
  tailleDebut: "Taille début (n°)",
  tailleFin: "Taille fin (n°)",
  composition: "Composition",
  fournisseur: "Code fournisseur",
  origine: "Pays d'origine",
  poids: "Poids (kg)",
};

const LISTS: Partial<Record<LineField, string>> = {
  famStat: "texas-FAMSTAT",
  sFamStat: "texas-SFAMSTAT",
  famCpta: "texas-FAMCPTA",
  gamme: "texas-GTAILLE",
  composition: "texas-COMPOSIT",
  origine: "texas-ORIGINE",
  fournisseur: "texas-FOURNISSEURS",
};

const TYPE_GROUP: LineField[] = ["famStat", "sFamStat", "famCpta", "ncee", "poids"];
const SIZE_GROUP: LineField[] = ["gamme", "tailleDebut", "tailleFin"];

function labelOf(ctx: TexasContext, list: RefList, code: string) {
  return ctx.lists[list]?.find((i) => i.code === code)?.label;
}

export function LineEditor({
  line,
  ctx,
  controle = [],
  onClose,
  onSaved,
}: {
  line: TexasLine;
  ctx: TexasContext;
  /** Remarques du contrôle Texas, quand le produit est ouvert depuis cette carte. */
  controle?: ControleFinding[];
  onClose: () => void;
  /** Saisies propres à ce produit + rechargement des règles. */
  onSaved: (local: LineOverrides) => Promise<void>;
}) {
  const initial = Object.fromEntries(
    Object.entries(line.fields).map(([k, f]) => [k, f.value])
  ) as Record<LineField, string>;
  const [values, setValues] = useState(initial);
  const [colors, setColors] = useState(line.colors.map((c) => c.code));
  const [onlyThis, setOnlyThis] = useState(false);
  const initialPrices = Object.fromEntries(line.prices.map((p) => [p.tarif, p.value]));
  const [prices, setPrices] = useState<Record<string, string>>(initialPrices);
  const [descFr, setDescFr] = useState(line.descriptionFr);
  const [descEn, setDescEn] = useState(line.descriptionEn);
  const [busy, setBusy] = useState(false);

  const changed = (k: LineField) => values[k].trim() !== initial[k];
  const src = line.source;
  // Toutes les colonnes de prix / marge de la sheet, pour info (achat, gros, PVC, EU…).
  const sheetPrices = Object.entries(src.values ?? {}).filter(
    ([k, v]) => /^(prix|paht|pv|tx mb)/.test(k) && v.trim() !== "" && v.trim() !== "0"
  );

  const save = async () => {
    setBusy(true);
    try {
      const local: LineOverrides = {};
      const rules: { kind: string; key: string; value: Record<string, string> }[] = [];
      for (const k of ["code", "libelle"] as const) if (changed(k)) local[k] = values[k];
      if (Object.entries(prices).some(([t, v]) => v.trim() !== (initialPrices[t] ?? ""))) local.prices = prices;
      if (descFr !== line.descriptionFr) local.descriptionFr = descFr;
      if (descEn !== line.descriptionEn) local.descriptionEn = descEn;

      const typeChanges = TYPE_GROUP.filter(changed);
      if (typeChanges.length) {
        if (onlyThis || !line.type) for (const k of typeChanges) local[k] = values[k];
        else rules.push({ kind: "TYPE", key: line.type, value: Object.fromEntries(typeChanges.map((k) => [k, values[k].trim()])) });
      }
      if (SIZE_GROUP.some(changed)) {
        if (onlyThis) for (const k of SIZE_GROUP) local[k] = values[k];
        else
          rules.push({
            kind: "TAILLES",
            key: `${line.type}|${norm(src.sizes)}`,
            value: { gamme: values.gamme.trim(), debut: values.tailleDebut.trim(), fin: values.tailleFin.trim() },
          });
      }
      if (changed("composition")) {
        if (onlyThis || !src.composition) local.composition = values.composition;
        else rules.push({ kind: "COMPOSITION", key: compositionKey(src.composition), value: { code: values.composition.trim() } });
      }
      if (changed("fournisseur")) {
        if (onlyThis || !src.supplier) local.fournisseur = values.fournisseur;
        else rules.push({ kind: "FOURNISSEUR_CODE", key: norm(src.supplier), value: { code: values.fournisseur.trim().toUpperCase() } });
      }
      if (changed("origine")) {
        const supplier = values.fournisseur.trim();
        if (onlyThis || !supplier) local.origine = values.origine;
        else rules.push({ kind: "FOURNISSEUR", key: supplierKey(supplier), value: { origine: values.origine.trim().toUpperCase() } });
      }
      line.colors.forEach((c, i) => {
        const code = colors[i].trim();
        if (code && code !== c.code) rules.push({ kind: "COULEUR", key: norm(c.raw), value: { code } });
      });

      for (const r of rules) await saveRule(r);
      await onSaved(local);
      if (rules.length) toast.success(`${rules.length} correction(s) mémorisée(s)`);
      onClose();
    } catch {
      toast.error("Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  };

  const input = (k: LineField) => {
    const f: Field = line.fields[k];
    const list = LISTS[k];
    const refList = list?.replace("texas-", "") as RefList | undefined;
    const lbl = refList && values[k] ? labelOf(ctx, refList, values[k].trim()) : undefined;
    return (
      <div key={k} className="space-y-1">
        <label className="flex items-center gap-2 text-xs font-medium">
          <StatusDot status={changed(k) ? "ok" : f.status} />
          {LABELS[k]}
        </label>
        <Input
          value={values[k]}
          list={list}
          onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))}
          maxLength={k === "libelle" ? LIBELLE_MAX : undefined}
          className={cn("h-8", !changed(k) && STATUS_STYLE[f.status])}
        />
        {k === "libelle" && (
          <p className="text-[11px] text-muted-foreground">
            {values.libelle.trim().length}/{LIBELLE_MAX} caractères, espaces compris
          </p>
        )}
        {(lbl || f.note) && (
          <p className="text-[11px] leading-snug text-muted-foreground">
            {lbl && <span className="font-medium text-foreground">{lbl}</span>}
            {lbl && f.note && " — "}
            {!changed(k) && f.note}
          </p>
        )}
      </div>
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {line.fields.code.value || src.reference} <span className="font-normal text-muted-foreground">— ligne {src.row} de la sheet</span>
          </DialogTitle>
        </DialogHeader>

        <div className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
          <p>
            <strong>Sheet :</strong> « {src.designation} » · tailles « {src.sizes || "—"} » · composition «{" "}
            {src.composition || "—"} » · fournisseur « {src.supplier || "—"} »
            {src.weightGrams ? ` · ${src.weightGrams} g` : ""}
          </p>
          {line.existsIn.length > 0 && (
            <p className="mt-1 text-amber-700">
              Ce code existe déjà dans Texas (saison {line.existsIn.join(", ")}) : il n&apos;est pas
              généré par défaut.
            </p>
          )}
        </div>

        {controle.length > 0 && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <p className="font-semibold">Contrôle avec Texas : {controle.length} remarque(s)</p>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              {controle.map((f, i) => (
                <li key={i} className="break-words">
                  <strong>{f.what}</strong> ({CONTROLE_LEVEL_LABEL[f.level].toLowerCase()})
                  {f.expected && <> — sheet : {f.expected}</>}
                  {f.texas && <> — Texas : {f.texas}</>}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-5">
          <section className="grid gap-3 sm:grid-cols-2">{(["code", "libelle"] as const).map(input)}</section>

          <section>
            <h3 className="mb-2 text-sm font-semibold">
              Classement {line.type && <span className="font-normal text-muted-foreground">— type {line.type}</span>}
            </h3>
            <div className="grid gap-3 sm:grid-cols-3">{TYPE_GROUP.map(input)}</div>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-semibold">Tailles</h3>
            <div className="grid gap-3 sm:grid-cols-3">{SIZE_GROUP.map(input)}</div>
          </section>

          <section className="grid gap-3 sm:grid-cols-3">{(["composition", "fournisseur", "origine"] as const).map(input)}</section>

          <section>
            <h3 className="mb-2 text-sm font-semibold">Prix</h3>
            <div className="flex flex-wrap gap-3">
              {line.prices.map((p) => (
                <div key={p.tarif} className="space-y-1">
                  <label className="flex items-center gap-2 text-xs font-medium">
                    <StatusDot status={prices[p.tarif]?.trim() ? "ok" : "guess"} />
                    Tarif {p.tarif}
                    {TARIF_LABELS[p.tarif] && <span className="font-normal text-muted-foreground">{TARIF_LABELS[p.tarif]}</span>}
                  </label>
                  <Input
                    value={prices[p.tarif] ?? ""}
                    inputMode="decimal"
                    onChange={(e) => {
                      const v = e.target.value;
                      // Le 003 (Monde) est égal au 001 : il suit la saisie tant qu'ils sont identiques.
                      setPrices((x) => ({ ...x, [p.tarif]: v, ...(p.tarif === "001" && x["003"] !== undefined && x["003"] === x["001"] ? { "003": v } : {}) }));
                    }}
                    className="h-8 w-28"
                  />
                  {p.split && prices[p.tarif] === initialPrices[p.tarif] && (
                    <p className={cn("max-w-56 text-[11px] leading-snug", p.status === "missing" ? "text-red-600" : "text-muted-foreground")}>
                      Par taille : {p.split}
                      {p.status === "missing" && <> — {p.note}</>}. Un prix saisi ici remplace celui de toutes les tailles.
                    </p>
                  )}
                </div>
              ))}
            </div>
            {sheetPrices.length > 0 && (
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                <span className="font-medium text-foreground">Prix de la sheet :</span>{" "}
                {sheetPrices.map(([k, v]) => `${k} ${v}`).join(" · ")}
              </p>
            )}
            <p className="mt-1 text-[11px] text-muted-foreground">
              Les tarifs et leur colonne se règlent dans la carte « Tarifs » ; un prix saisi ici ne
              vaut que pour ce produit.
            </p>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-semibold">Descriptions (trame ComplémentsPF)</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["Français", descFr, setDescFr],
                  ["Anglais", descEn, setDescEn],
                ] as const
              ).map(([lbl, v, set]) => (
                <div key={lbl} className="space-y-1">
                  <label className="text-xs font-medium">{lbl}</label>
                  <textarea
                    value={v}
                    onChange={(e) => set(e.target.value)}
                    rows={8}
                    placeholder="Pas de description dans la sheet"
                    className="w-full rounded-md border bg-background px-2 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-semibold">Couleurs</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {line.colors.map((c, i) => {
                const lbl = labelOf(ctx, "COLORIS", colors[i].trim());
                const isChanged = colors[i].trim() !== c.code;
                return (
                  <div key={c.raw + i} className="flex items-center gap-2">
                    <StatusDot status={isChanged ? "ok" : c.status} />
                    <span className="w-36 truncate text-xs" title={c.raw}>
                      {c.raw}
                    </span>
                    <Input
                      value={colors[i]}
                      list="texas-COLORIS"
                      onChange={(e) => setColors((cs) => cs.map((x, j) => (j === i ? e.target.value : x)))}
                      className={cn("h-8 w-20", !isChanged && STATUS_STYLE[c.status])}
                    />
                    <span className="truncate text-xs text-muted-foreground" title={c.note}>
                      {lbl ?? c.note}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={onlyThis} onChange={(e) => setOnlyThis(e.target.checked)} />
            Seulement pour ce produit (ne pas mémoriser)
          </label>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Annuler
            </Button>
            <Button onClick={save} disabled={busy}>
              {busy ? "Enregistrement…" : "Enregistrer"}
            </Button>
          </div>
        </div>
        {!onlyThis && (
          <p className="-mt-2 text-[11px] text-muted-foreground">
            Classement : appliqué à toutes les références du type {line.type || "—"}. Tailles,
            composition, fournisseur, origine et couleurs : appliqués partout où la sheet écrit la
            même chose. Le code produit et le libellé ne concernent que ce produit.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
