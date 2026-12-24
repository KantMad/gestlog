"use client";

import { Fragment, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SortTh } from "@/components/precommande-reassort/pr-table";
import { valueTxt, type ValueKind } from "@/components/precommande-reassort/season-charts";
import { sortPr, type Sort } from "@/lib/preorder-restock";
import type { PrClient } from "@/lib/preorder-restock-db";
import { formatNumber } from "@/lib/utils";
import {
  buildScRows,
  linesOfRow,
  SC_LEVEL_LABELS,
  SC_NEXT_LEVEL,
  scChange,
  scValue,
  type ScCell,
  type ScChange,
  type ScLevel,
  type ScLine,
  type ScMeasure,
  type ScProduct,
  type ScRow,
  type ScUnit,
} from "@/lib/season-compare";

const INDENT = 20;
const SHOWN = 20; // lignes dépliées affichées d'un coup

/** Colonnes triables : « name », « clients », « s0 » (valeur d'une saison), « d0 » (évolution depuis elle). */
export type ScSort = Sort<string>;

export interface ScView {
  products: ScProduct[];
  clients: PrClient[];
  seasons: { index: number; name: string }[];
  measure: ScMeasure;
  unit: ScUnit;
}

export function scTitle(r: ScRow, level: ScLevel, v: Pick<ScView, "products" | "clients">, nested = false): string {
  const p = v.products[r.product];
  const color = p.colorLabel ? `${p.colorLabel} (${p.color})` : p.color;
  if (level === "client") return v.clients[r.client].name;
  if (level === "category") return p.category;
  if (level === "subCategory") return nested ? p.subCategory : `${p.category} › ${p.subCategory}`;
  if (level === "product") return p.label;
  if (nested) return color;
  return `${p.label} — ${color}${level === "size" ? ` — ${r.size}` : ""}`;
}

/** Saisons de départ des colonnes d'évolution : la précédente, puis la plus ancienne. */
export const changeBases = (count: number): number[] => (count < 2 ? [] : count === 2 ? [0] : [count - 2, 0]);

export function sortScRows(rows: ScRow[], level: ScLevel, sort: ScSort | null, v: ScView): ScRow[] {
  const last = v.seasons.length - 1;
  return sortPr(rows, sort, (r, key) => {
    if (key === "name") return scTitle(r, level, v);
    if (key === "clients") return r.cells[last].clients;
    const i = Number(key.slice(1));
    if (key[0] === "s") return r.cells[i] ? scValue(r.cells[i], v.measure, v.unit) : null;
    return r.cells[i] ? scChange(r.cells[i], r.cells[last], v.measure, v.unit).diff : null;
  });
}

const tone = (n: number | null) =>
  !n ? "text-muted-foreground" : n > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400";

/** « −12 000 € » et dessous « −8,5 % », ou « nouveau » / « arrêté » quand un % n'a pas de sens. */
export function Change({ from, to, measure, unit }: { from: ScCell; to: ScCell; measure: ScMeasure; unit: ScUnit }) {
  const c: ScChange = scChange(from, to, measure, unit);
  const kind: ValueKind = measure === "ratio" ? "points" : unit;
  const a = scValue(from, measure, unit);
  const b = scValue(to, measure, unit);
  const word = measure === "ratio" || (!a && !b) ? null : !a ? "nouveau" : !b ? "arrêté" : null;
  return (
    <span className={tone(c.diff)}>
      {valueTxt(c.diff, kind, true)}
      {measure !== "ratio" && <span className="block text-xs">{word ?? valueTxt(c.pct, "percent", true)}</span>}
    </span>
  );
}

const NUM = "py-2 pr-3 whitespace-nowrap text-right tabular-nums";

export function SeasonTable({ rows, lines, level, sort, onSort, view }: {
  rows: ScRow[];
  lines: ScLine[];
  level: ScLevel;
  sort: ScSort | null;
  onSort: (s: ScSort) => void;
  view: ScView;
}) {
  const last = view.seasons.length - 1;
  const head = { sort, onSort };
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-left text-xs text-muted-foreground">
          <SortTh label={SC_LEVEL_LABELS[level]} sortKey="name" className="py-2 pr-3" {...head} />
          {view.seasons.map((s, i) => (
            <SortTh key={s.index} label={s.name} sortKey={`s${i}`} className="py-2 pr-3 text-right" {...head} />
          ))}
          {changeBases(view.seasons.length).map((b) => (
            <SortTh
              key={b}
              label={`${view.seasons[last].name} / ${view.seasons[b].name}`}
              sortKey={`d${b}`}
              className="py-2 pr-3 text-right"
              {...head}
            />
          ))}
          {level !== "client" && <SortTh label="Clients" sortKey="clients" className="py-2 text-right" {...head} />}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <Row key={r.key} row={r} lines={lines} level={level} path={[level]} sort={sort} view={view} />
        ))}
      </tbody>
    </table>
  );
}

function Row({ row: r, lines, level, path, sort, view }: {
  row: ScRow;
  lines: ScLine[];
  level: ScLevel;
  path: ScLevel[]; // niveaux déjà dépliés au-dessus, celui-ci compris
  sort: ScSort | null;
  view: ScView;
}) {
  // Niveau ouvert sous la ligne : le suivant, ou directement les clients.
  const [open, setOpen] = useState<ScLevel | null>(null);
  const [all, setAll] = useState(false);
  const depth = path.length - 1;
  const nested = depth > 0;
  // On ne repasse pas par un niveau déjà ouvert plus haut (client → catégorie → … → client).
  const candidate = SC_NEXT_LEVEL[level];
  const next = candidate && !path.includes(candidate) ? candidate : undefined;
  const last = view.seasons.length - 1;

  const own = useMemo(() => (open ? linesOfRow(lines, view.products, level, r.key) : []), [open, lines, view.products, level, r.key]);
  const children = useMemo(
    () =>
      open
        ? sortScRows(buildScRows(own, view.products, view.seasons.map((s) => s.index), open), open, sort, view)
        : [],
    [open, own, sort, view]
  );
  const toggle = (l: ScLevel) => setOpen((o) => (o === l ? null : l));
  const Chevron = next && open === next ? ChevronDown : ChevronRight;
  const p = view.products[r.product];
  const showClients = level !== "client" && level !== "size" && !path.includes("client");
  const title = (
    <span>
      <span className={!nested || next ? "font-medium" : ""}>{scTitle(r, level, view, nested)}</span>
      {(level === "product" || (!nested && (level === "color" || level === "size"))) && (
        <span className="block text-xs font-normal text-muted-foreground">
          {p.reference}
          {!nested && ` · ${p.category} › ${p.subCategory}`}
        </span>
      )}
      {level === "client" && <span className="ml-1 text-xs font-normal text-muted-foreground">{view.clients[r.client].code}</span>}
    </span>
  );
  return (
    <Fragment>
      <tr className={`border-b ${nested ? "bg-muted/30" : ""}`}>
        <td className="py-2 pr-3" style={{ paddingLeft: depth * INDENT }}>
          {next ? (
            <button type="button" onClick={() => toggle(next)} aria-expanded={open === next} className="flex items-start gap-1 text-left hover:underline">
              <Chevron className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              {title}
            </button>
          ) : (
            title
          )}
        </td>
        {r.cells.map((c, i) => (
          <td key={i} className={`${NUM} ${i === last ? "font-semibold" : ""}`}>
            {valueTxt(scValue(c, view.measure, view.unit), view.measure === "ratio" ? "percent" : view.unit)}
          </td>
        ))}
        {changeBases(r.cells.length).map((b) => (
          <td key={b} className={NUM}>
            <Change from={r.cells[b]} to={r.cells[last]} measure={view.measure} unit={view.unit} />
          </td>
        ))}
        {path[0] !== "client" && (
          <td className="py-2 whitespace-nowrap text-right tabular-nums">
            {level !== "client" &&
              (showClients ? (
                <button
                  type="button"
                  onClick={() => toggle("client")}
                  aria-expanded={open === "client"}
                  title="Clients par saison, de la plus ancienne à la plus récente"
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  <Users className="h-3.5 w-3.5 text-muted-foreground" />
                  {r.cells.map((c) => formatNumber(c.clients)).join(" → ")}
                </button>
              ) : (
                r.cells.map((c) => formatNumber(c.clients)).join(" → ")
              ))}
          </td>
        )}
      </tr>
      {open &&
        (all ? children : children.slice(0, SHOWN)).map((c) => (
          <Row key={`${open}|${c.key}`} row={c} lines={own} level={open} path={[...path, open]} sort={sort} view={view} />
        ))}
      {open && children.length > SHOWN && (
        <tr className="border-b bg-muted/30">
          <td colSpan={9} className="py-2" style={{ paddingLeft: (depth + 1) * INDENT }}>
            <Button variant="outline" size="sm" onClick={() => setAll((v) => !v)}>
              {all ? "Réduire la liste" : `Voir les ${formatNumber(children.length)} lignes`}
            </Button>
          </td>
        </tr>
      )}
    </Fragment>
  );
}
