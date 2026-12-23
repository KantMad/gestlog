"use client";

import * as XLSX from "xlsx";
import type { Status, TexasContext, TexasRuleValue } from "@/lib/texas-creation/deduction";
import type { TemplateDef } from "@/lib/texas-creation/trames";
import type { CoherenceBase } from "@/lib/texas-creation/coherence";
import { REF_LISTS, type RefList } from "@/lib/texas-creation/referentiels";
import { cn } from "@/lib/utils";

export interface StoredTemplate extends TemplateDef {
  sampleCount: number;
  updatedAt: string;
}
export interface TexasContextResponse extends TexasContext {
  /** Habitudes des produits Texas, pour signaler les incohérences (absent sur un vieux serveur). */
  coherence?: CoherenceBase;
  rules: (TexasRuleValue & { updatedBy: string | null; updatedAt: string })[];
  templates: Partial<Record<"PRODUITS" | "DESCRIPTIONS", StoredTemplate>>;
  summary: {
    lists: Record<RefList, number>;
    seasons: Record<string, { produits: number; descriptions: number }>;
  };
}

export async function fetchTexasContext(): Promise<TexasContextResponse> {
  const r = await fetch("/api/texas-creation/contexte", { cache: "no-store" });
  if (!r.ok) throw new Error("Chargement des référentiels Texas impossible");
  return r.json();
}

export async function saveRule(rule: { kind: string; key: string; value: Record<string, string>; remove?: boolean }) {
  const r = await fetch("/api/texas-creation/regles", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(rule),
  });
  if (!r.ok) throw new Error("Enregistrement de la règle impossible");
}

/** Lit la 1re ligne utile d'un classeur en TEXTE (les codes Texas ont des zéros de tête). */
export function sheetRows(wb: XLSX.WorkBook, name: string): unknown[][] {
  return XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: null, raw: false });
}

/** « 23/12 à 16:40 » : date de dépôt d'un fichier gardé d'une visite à l'autre. */
export function depositLabel(ms: number): string {
  const d = new Date(ms);
  return `${d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

export const STATUS_STYLE: Record<Status, string> = {
  ok: "",
  guess: "bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
  missing: "bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-200",
};

export const STATUS_LABEL: Record<Status, string> = {
  ok: "Prêt",
  guess: "À relire",
  missing: "À compléter",
};

export function StatusDot({ status, className }: { status: Status; className?: string }) {
  return (
    <span
      className={cn(
        "inline-block h-2.5 w-2.5 shrink-0 rounded-full",
        status === "ok" && "bg-emerald-500",
        status === "guess" && "bg-amber-400",
        status === "missing" && "bg-red-500",
        className
      )}
      aria-label={STATUS_LABEL[status]}
    />
  );
}

/** Listes déroulantes partagées (`<input list="texas-FAMSTAT">`). */
export function TexasDatalists({ ctx }: { ctx: TexasContext }) {
  return (
    <>
      {REF_LISTS.map((l) => (
        <datalist key={l} id={`texas-${l}`}>
          {(ctx.lists[l] ?? []).map((i) => (
            <option key={i.code} value={i.code}>
              {i.label}
            </option>
          ))}
        </datalist>
      ))}
      <datalist id="texas-FOURNISSEURS">
        {(ctx.lists.FOURNISS ?? []).map((i) => (
          <option key={i.code} value={i.code}>
            {i.label}
          </option>
        ))}
        {ctx.learned.suppliers
          .filter((s) => !ctx.lists.FOURNISS?.some((i) => i.code === s))
          .map((s) => (
            <option key={s} value={s} />
          ))}
      </datalist>
    </>
  );
}
