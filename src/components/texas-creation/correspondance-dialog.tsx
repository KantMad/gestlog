"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { norm, type RefList } from "@/lib/texas-creation/referentiels";
import { compositionKey, supplierKey, type TexasContext, type TypeField } from "@/lib/texas-creation/deduction";
import { saveRule } from "./shared";

/** Sortes de correspondances saisissables à la main (= règles mémorisées). */
export type CorrespondanceKind = "FOURNISSEUR" | "TYPE" | "COULEUR" | "COMPOSITION" | "FOURNISSEUR_CODE";

export const CORRESPONDANCE_LABELS: Record<CorrespondanceKind, string> = {
  FOURNISSEUR: "Pays d'origine d'un fournisseur",
  TYPE: "Classement d'un type de produit (familles, code douane…)",
  COULEUR: "Code Texas d'une couleur de la sheet",
  COMPOSITION: "Code Texas d'une composition de la sheet",
  FOURNISSEUR_CODE: "Code Texas d'un fournisseur de la sheet",
};

const HELP: Record<CorrespondanceKind, string> = {
  FOURNISSEUR:
    "Le pays d'origine est mis sur tous les produits de ce fournisseur. Indiquer le code fournisseur Texas (ex. BARON1983).",
  TYPE:
    "Le type = les 4 lettres de la référence après le préfixe (THTCRAV_901 → CRAV, TMPTCH_C001 → PTCH). Ne remplir que ce qu'on veut fixer : les cases vides gardent la valeur déjà connue.",
  COULEUR: "Écriture exacte de la sheet (ex. « Bleu ») → code coloris Texas. Appliqué partout où la sheet écrit la même chose.",
  COMPOSITION:
    "Composition telle qu'écrite dans la sheet → code de la composition Texas. Appliqué partout où la sheet écrit la même composition.",
  FOURNISSEUR_CODE: "Fournisseur tel qu'écrit dans la sheet (ex. « Baron 1983 ») → code fournisseur Texas.",
};

const TYPE_INPUTS: { field: TypeField; label: string; list?: RefList }[] = [
  { field: "famStat", label: "Famille statistique", list: "FAMSTAT" },
  { field: "sFamStat", label: "Sous-famille statistique", list: "SFAMSTAT" },
  { field: "famCpta", label: "Famille comptable", list: "FAMCPTA" },
  { field: "ncee", label: "Code douane (NCEE)" },
  { field: "gamme", label: "Gamme de tailles", list: "GTAILLE" },
  { field: "poids", label: "Poids (kg)" },
];

function labelOf(ctx: TexasContext, list: RefList, code: string) {
  return ctx.lists[list]?.find((i) => i.code === code)?.label;
}

export function CorrespondanceDialog({
  ctx,
  initial,
  onClose,
  onSaved,
}: {
  ctx: TexasContext;
  initial?: { kind: CorrespondanceKind; key?: string };
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [kind, setKind] = useState<CorrespondanceKind>(initial?.kind ?? "FOURNISSEUR");
  const [key, setKey] = useState(initial?.key ?? "");
  const [code, setCode] = useState("");
  const [typeValues, setTypeValues] = useState<Partial<Record<TypeField, string>>>({});
  const [busy, setBusy] = useState(false);

  const k = key.trim();
  const typeKey = k.toUpperCase();
  const known = (field: TypeField) =>
    ctx.rules.find((r) => r.kind === "TYPE" && r.key === typeKey)?.value[field] ?? ctx.learned.byType[typeKey]?.[field]?.value;

  // Contrôle : un code de liste Texas doit exister (Texas le refuserait).
  const listOf: Partial<Record<CorrespondanceKind, RefList>> = { FOURNISSEUR: "ORIGINE", COULEUR: "COLORIS", COMPOSITION: "COMPOSIT" };
  const unknownCode = (list: RefList | undefined, v: string) =>
    !!list && !!v && (ctx.lists[list]?.length ?? 0) > 0 && !labelOf(ctx, list, v);

  const save = async () => {
    let rule: { kind: string; key: string; value: Record<string, string> } | null = null;
    if (!k) return toast.error(kind === "TYPE" ? "Indiquer le type (ex. CRAV)" : "Indiquer ce qu'on fait correspondre");
    if (kind === "TYPE") {
      const value = Object.fromEntries(
        Object.entries(typeValues).map(([f, v]) => [f, (v ?? "").trim().toUpperCase()]).filter(([, v]) => v)
      );
      if (!Object.keys(value).length) return toast.error("Remplir au moins une valeur");
      for (const t of TYPE_INPUTS)
        if (unknownCode(t.list, value[t.field] ?? "")) return toast.error(`« ${value[t.field]} » n'existe pas dans la liste Texas (${t.label})`);
      if (value.poids) value.poids = value.poids.replace(",", ".");
      rule = { kind, key: typeKey, value };
    } else {
      const v = code.trim().toUpperCase();
      if (!v) return toast.error("Indiquer le code Texas");
      if (unknownCode(listOf[kind], v)) return toast.error(`« ${v} » n'existe pas dans la liste Texas`);
      if (kind === "FOURNISSEUR") rule = { kind, key: supplierKey(k), value: { origine: v } };
      else if (kind === "COULEUR") rule = { kind, key: norm(k), value: { code: v } };
      else if (kind === "COMPOSITION") rule = { kind, key: compositionKey(k), value: { code: v } };
      else rule = { kind, key: norm(k), value: { code: v } };
    }
    setBusy(true);
    try {
      await saveRule(rule);
      await onSaved();
      toast.success("Correspondance enregistrée");
      onClose();
    } catch {
      toast.error("Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  };

  const codeList: Partial<Record<CorrespondanceKind, string>> = {
    FOURNISSEUR: "texas-ORIGINE",
    COULEUR: "texas-COLORIS",
    COMPOSITION: "texas-COMPOSIT",
    FOURNISSEUR_CODE: "texas-FOURNISSEURS",
  };
  const codeLabel = listOf[kind] && code.trim() ? labelOf(ctx, listOf[kind]!, code.trim().toUpperCase()) : undefined;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Ajouter une correspondance Texas</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium">Sorte de correspondance</label>
            <select
              className="h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as CorrespondanceKind);
                setCode("");
                setTypeValues({});
              }}
            >
              {(Object.keys(CORRESPONDANCE_LABELS) as CorrespondanceKind[]).map((c) => (
                <option key={c} value={c}>
                  {CORRESPONDANCE_LABELS[c]}
                </option>
              ))}
            </select>
            <p className="text-[11px] leading-snug text-muted-foreground">{HELP[kind]}</p>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">
              {kind === "TYPE" ? "Type de produit (4 lettres)" : kind === "FOURNISSEUR" ? "Code fournisseur Texas" : "Écriture dans la sheet"}
            </label>
            <Input
              className="h-8"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              list={kind === "FOURNISSEUR" ? "texas-FOURNISSEURS" : undefined}
              placeholder={kind === "TYPE" ? "CRAV" : kind === "FOURNISSEUR" ? "BARON1983" : kind === "COULEUR" ? "Bleu" : ""}
            />
          </div>

          {kind === "TYPE" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {TYPE_INPUTS.map((t) => {
                const v = (typeValues[t.field] ?? "").trim().toUpperCase();
                const lbl = t.list && v ? labelOf(ctx, t.list, v) : undefined;
                const now = typeKey ? known(t.field) : undefined;
                return (
                  <div key={t.field} className="space-y-1">
                    <label className="text-xs font-medium">{t.label}</label>
                    <Input
                      className="h-8"
                      value={typeValues[t.field] ?? ""}
                      list={t.list ? `texas-${t.list}` : undefined}
                      placeholder={now ? `actuel : ${now}` : "inconnu"}
                      onChange={(e) => setTypeValues((x) => ({ ...x, [t.field]: e.target.value }))}
                    />
                    {lbl && <p className="text-[11px] text-muted-foreground">{lbl}</p>}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-1">
              <label className="text-xs font-medium">
                {kind === "FOURNISSEUR" ? "Pays d'origine (code Texas)" : "Code Texas"}
              </label>
              <Input
                className="h-8"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                list={codeList[kind]}
                placeholder={kind === "FOURNISSEUR" ? "ex. CN, TR, IT" : ""}
              />
              {codeLabel && <p className="text-[11px] text-muted-foreground">{codeLabel}</p>}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Annuler
            </Button>
            <Button onClick={save} disabled={busy}>
              {busy ? "Enregistrement…" : "Enregistrer"}
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Les correspondances sont retenues pour toutes les saisons. On les retrouve (et on peut les
            oublier) dans Référentiels Texas › Corrections mémorisées.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
