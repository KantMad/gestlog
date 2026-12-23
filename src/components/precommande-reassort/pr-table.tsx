"use client";

import { Fragment, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/utils";
import {
  buildPrRows,
  itemsOfRow,
  PR_LEVEL_LABELS,
  PR_NEXT_LEVEL,
  prClients,
  type PrItem,
  type PrLevel,
  type PrOptions,
  type PrRow,
  type PrTotals,
} from "@/lib/preorder-restock";
import type { PrClient } from "@/lib/preorder-restock-db";

const CLIENTS_SHOWN = 20;
const INDENT = 20; // px par niveau déplié

export const pctTxt = (n: number | null, signed = false) =>
  n == null ? "—" : `${signed && n > 0 ? "+" : ""}${n.toLocaleString("fr-FR")} %`;
const colorTxt = (r: PrRow) => (r.colorLabel ? `${r.colorLabel} (${r.color})` : r.color);

/** Titre d'une ligne ; dépliée sous son parent, elle ne répète pas ce que dit le parent. */
function rowTitle(r: PrRow, level: PrLevel, nested: boolean): string {
  if (level === "category") return r.category;
  if (level === "subCategory") return nested ? r.subCategory : `${r.category} › ${r.subCategory}`;
  if (level === "product") return r.label;
  if (nested) return colorTxt(r);
  return `${r.label} — ${colorTxt(r)}${level === "size" ? ` — ${r.size}` : ""}`;
}

interface Shared {
  options: PrOptions;
  totals: PrTotals;
  clients: PrClient[];
}

/** Tableau dépliable : catégorie → sous-catégorie → produit → couleur → clients. */
export function PrTable({ rows, items, level, ...shared }: Shared & { rows: PrRow[]; items: PrItem[]; level: PrLevel }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-left text-xs text-muted-foreground">
          <th className="py-2 pr-3">{PR_LEVEL_LABELS[level]}</th>
          <th className="py-2 pr-3 text-right">Précommande</th>
          <th className="py-2 pr-3 text-right">Réassort</th>
          <th className="py-2 pr-3 text-right">Réassort / préco</th>
          <th className="py-2 pr-3 text-right">Écart</th>
          <th className="py-2 pr-3 text-right">Part préco</th>
          <th className="py-2 pr-3 text-right">Part réassort</th>
          {level !== "size" && <th className="py-2 text-right">Clients</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <TreeRow key={r.key} row={r} items={items} level={level} depth={0} {...shared} />
        ))}
      </tbody>
    </table>
  );
}

function TreeRow({
  row: r,
  items,
  level,
  depth,
  ...shared
}: Shared & { row: PrRow; items: PrItem[]; level: PrLevel; depth: number }) {
  const [open, setOpen] = useState(false);
  const [showClients, setShowClients] = useState(false);
  const { options, totals } = shared;
  const next = PR_NEXT_LEVEL[level];
  const expandable = level !== "size";
  // La couleur est le dernier niveau : la déplier montre directement ses clients.
  const toggle = () => (next ? setOpen((v) => !v) : setShowClients((v) => !v));
  const expanded = next ? open : showClients;

  const own = useMemo(
    () => (open || showClients ? itemsOfRow(items, level, r) : []),
    [open, showClients, items, level, r]
  );
  const children = useMemo(
    () => (open && next ? buildPrRows(own, next, options, totals) : []),
    [open, next, own, options, totals]
  );
  const Chevron = expanded ? ChevronDown : ChevronRight;
  const title = (
    <>
      <span className={depth === 0 || next ? "font-medium" : ""}>{rowTitle(r, level, depth > 0)}</span>
      {(level === "product" || (depth === 0 && !next)) && (
        <span className="block text-xs font-normal text-muted-foreground">
          {r.reference}
          {depth === 0 && ` · ${r.category} › ${r.subCategory}`}
        </span>
      )}
    </>
  );

  return (
    <Fragment>
      <tr className={`border-b ${depth > 0 ? "bg-muted/30" : ""}`}>
        <td className="py-2 pr-3" style={{ paddingLeft: depth * INDENT }}>
          {expandable ? (
            <button type="button" onClick={toggle} aria-expanded={expanded} className="flex items-start gap-1 text-left hover:underline">
              <Chevron className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <span>{title}</span>
            </button>
          ) : (
            title
          )}
        </td>
        <td className="py-2 pr-3 whitespace-nowrap text-right tabular-nums">{formatNumber(r.preQty)}</td>
        <td className="py-2 pr-3 whitespace-nowrap text-right tabular-nums">{formatNumber(r.restockQty)}</td>
        <td className="py-2 pr-3 whitespace-nowrap text-right tabular-nums font-semibold">{pctTxt(r.ratio)}</td>
        <td className="py-2 pr-3 whitespace-nowrap text-right tabular-nums">{pctTxt(r.gap, true)}</td>
        <td className="py-2 pr-3 whitespace-nowrap text-right tabular-nums">{pctTxt(r.preShare)}</td>
        <td className="py-2 pr-3 whitespace-nowrap text-right tabular-nums">{pctTxt(r.restockShare)}</td>
        {expandable && (
          <td className="py-2 whitespace-nowrap text-right tabular-nums">
            <button
              type="button"
              onClick={() => setShowClients((v) => !v)}
              aria-expanded={showClients}
              aria-label={`${r.clients} clients : ${showClients ? "masquer" : "voir"} la liste`}
              className="text-right hover:underline"
            >
              <span className="inline-flex items-center gap-1 font-medium">
                <Users className="h-3.5 w-3.5 text-muted-foreground" />
                {formatNumber(r.clients)}
              </span>
              <span className="block whitespace-nowrap text-xs text-muted-foreground">
                {formatNumber(r.preClients)} préco · {formatNumber(r.restockClients)} réassort
              </span>
            </button>
          </td>
        )}
      </tr>
      {showClients && (
        <tr className="border-b bg-muted/30">
          <td colSpan={8} className="py-2 pr-3" style={{ paddingLeft: (depth + 1) * INDENT }}>
            <ClientList items={own} options={options} clients={shared.clients} />
          </td>
        </tr>
      )}
      {next &&
        children.map((c) => <TreeRow key={c.key} row={c} items={own} level={next} depth={depth + 1} {...shared} />)}
    </Fragment>
  );
}

function ClientList({ items, options, clients }: { items: PrItem[]; options: PrOptions; clients: PrClient[] }) {
  const [all, setAll] = useState(false);
  const rows = useMemo(() => prClients(items, options), [items, options]);
  return (
    <div className="max-w-2xl rounded-md border bg-background p-3">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="py-1 pr-3">Client</th>
            <th className="py-1 pr-3 text-right">Précommande</th>
            <th className="py-1 pr-3 text-right">Réassort</th>
            <th className="py-1 text-right">Réassort / préco</th>
          </tr>
        </thead>
        <tbody>
          {(all ? rows : rows.slice(0, CLIENTS_SHOWN)).map((c) => (
            <tr key={c.client} className="border-b last:border-0">
              <td className="py-1 pr-3">
                {clients[c.client]?.name ?? "Client inconnu"}{" "}
                <span className="text-xs text-muted-foreground">{clients[c.client]?.code}</span>
              </td>
              <td className="py-1 pr-3 whitespace-nowrap text-right tabular-nums">{formatNumber(c.preQty)}</td>
              <td className="py-1 pr-3 whitespace-nowrap text-right tabular-nums">{formatNumber(c.restockQty)}</td>
              <td className="py-1 whitespace-nowrap text-right tabular-nums">{pctTxt(c.ratio)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > CLIENTS_SHOWN && (
        <Button variant="outline" size="sm" className="mt-2" onClick={() => setAll((v) => !v)}>
          {all ? "Réduire la liste" : `Voir les ${formatNumber(rows.length)} clients`}
        </Button>
      )}
    </div>
  );
}
