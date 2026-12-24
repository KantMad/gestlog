"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import * as XLSX from "xlsx";
import { AlertTriangle, Download, Loader2, Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { formatNumber } from "@/lib/utils";
import { fileStamp } from "@/lib/file-stamp";
import { SeasonReportButton } from "@/components/precommande-reassort/season-report-button";
import { FilterSelect, names, Warning } from "@/components/precommande-reassort/preorder-restock";
import {
  CHART_VARS,
  ChangeChart,
  CumulChart,
  GroupedChart,
  seasonColor,
  TotalChart,
  valueTxt,
  type ValueKind,
} from "@/components/precommande-reassort/season-charts";
import {
  Change,
  changeBases,
  scTitle,
  SeasonTable,
  sortScRows,
  type ScSort,
  type ScView,
} from "@/components/precommande-reassort/season-table";
import type { ScData } from "@/lib/season-compare-db";
import {
  buildScRows,
  cumulativeRestock,
  PERIOD_MONTHS,
  SC_LEVEL_LABELS,
  SC_LEVELS,
  SC_MEASURE_LABELS,
  scChange,
  scTotals,
  scValue,
  selectLines,
  type ScCell,
  type ScLevel,
  type ScMeasure,
  type ScOptions,
  type ScSumUnit,
  type ScUnit,
} from "@/lib/season-compare";

const PAGE = 100;
const CHART_ROWS = 8;
const TYPE_LABELS: Record<string, string> = { AH: "Hiver", PE: "Été" };
const UNIT_TXT: Record<ScUnit, string> = { amount: " en €", qty: " en pièces", price: " : prix moyen d'une pièce" };
const MEASURES = Object.keys(SC_MEASURE_LABELS) as ScMeasure[];

export function SeasonCompare() {
  const [data, setData] = useState<ScData | null>(null);
  const [error, setError] = useState(false);
  const [type, setType] = useState("");
  const [loadedType, setLoadedType] = useState<string | null>(null);
  const [hidden, setHidden] = useState<number[]>([]); // saisons retirées de la comparaison
  const [families, setFamilies] = useState<string[]>([]); // vide = tous
  const [level, setLevel] = useState<ScLevel>("category");
  const [measure, setMeasure] = useState<ScMeasure>("total");
  const [unit, setUnit] = useState<ScUnit>("amount");
  const [sameDate, setSameDate] = useState(true);
  const [includeNotPreordered, setIncludeNotPreordered] = useState(true);
  const [includeOtherStock, setIncludeOtherStock] = useState(false);
  const [category, setCategory] = useState("");
  const [subCategory, setSubCategory] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<ScSort | null>(null);
  const [shown, setShown] = useState(PAGE);
  const loading = loadedType !== type;
  // Un prix moyen ne s'additionne pas : les graphiques de cumul restent en euros.
  const sumUnit: ScSumUnit = unit === "qty" ? "qty" : "amount";

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/precommande-reassort/saisons${type ? `?type=${type}` : ""}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((d: ScData) => {
        if (cancelled) return;
        setData(d);
        setError(false);
      })
      .catch((e) => {
        console.error("Erreur chargement comparaison des saisons:", e);
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoadedType(type);
      });
    return () => {
      cancelled = true;
    };
  }, [type]);

  const seasons = useMemo(
    () =>
      (data?.seasons ?? [])
        .map((s, index) => ({ ...s, index, age: (data?.seasons.length ?? 0) - 1 - index }))
        .filter((s) => !hidden.includes(s.index)),
    [data, hidden]
  );
  const indexes = useMemo(() => seasons.map((s) => s.index), [seasons]);
  const current = seasons.find((s) => s.inProgress);
  const untilDay = current && sameDate ? (data?.untilDay ?? null) : null;

  const options: ScOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return {
      seasons: indexes,
      families: new Set(families),
      includeOtherStock,
      includeNotPreordered,
      untilDay,
      keepProduct: (p) =>
        (!category || p.category === category) &&
        (!subCategory || p.subCategory === subCategory) &&
        (!q || `${p.label} ${p.reference} ${p.color} ${p.colorLabel ?? ""} ${p.category} ${p.subCategory}`.toLowerCase().includes(q)),
    };
  }, [indexes, families, includeOtherStock, includeNotPreordered, untilDay, category, subCategory, search]);

  const lines = useMemo(() => (data ? selectLines(data.lines, data.products, data.catalogs, options) : []), [data, options]);
  const totals = useMemo(() => scTotals(lines, indexes), [lines, indexes]);
  const view: ScView = useMemo(
    () => ({ products: data?.products ?? [], clients: data?.clients ?? [], seasons, measure, unit }),
    [data, seasons, measure, unit]
  );
  const rows = useMemo(
    () => sortScRows(buildScRows(lines, view.products, indexes, level), level, sort, view),
    [lines, view, indexes, level, sort]
  );
  // Courbes : toute la période, même « à date égale », pour voir ce que les saisons passées ont fait ensuite.
  const points = useMemo(() => {
    if (!data) return [];
    const full = selectLines(data.lines, data.products, data.catalogs, { ...options, untilDay: null });
    return cumulativeRestock(full, indexes, data.type, sumUnit, seasons.map((s) => (s.inProgress ? data.untilDay : null)));
  }, [data, options, indexes, sumUnit, seasons]);

  const categories = useMemo(() => names((data?.products ?? []).map((p) => p.category)), [data]);
  const subCategories = useMemo(
    () => names((data?.products ?? []).filter((p) => p.category === category).map((p) => p.subCategory)),
    [data, category]
  );
  const familyList = useMemo(() => {
    const by = new Map<string, { label: string; seasons: Set<number>; names: string[] }>();
    for (const c of data?.catalogs ?? []) {
      const f = by.get(c.family) ?? { label: c.family, seasons: new Set<number>(), names: [] };
      f.seasons.add(c.season);
      f.names.push(c.name);
      by.set(c.family, f);
    }
    return [...by.values()].sort((a, b) => b.seasons.size - a.seasons.size);
  }, [data]);

  // Un catalogue absent d'une saison fausse la comparaison : hausse ou baisse de périmètre.
  const uneven = familyList.filter(
    (f) => (!families.length || families.includes(f.label)) && indexes.some((i) => f.seasons.has(i)) && !indexes.every((i) => f.seasons.has(i))
  );

  const last = seasons.length - 1;
  const prev = last - 1;
  const kind: ValueKind = measure === "ratio" ? "percent" : unit;
  const chartLevel: ScLevel = subCategory ? "product" : category ? "subCategory" : "category";
  const chartRows = useMemo(() => {
    const all = buildScRows(lines, view.products, indexes, chartLevel);
    return {
      top: all.slice(0, CHART_ROWS).map((r) => ({
        name: scTitle(r, chartLevel, view, true),
        values: r.cells.map((c) => scValue(c, measure, unit)),
      })),
      changes:
        prev < 0
          ? []
          : (unit === "price" ? all.slice(0, CHART_ROWS) : all) // prix : les petites lignes varient trop
              .map((r) => ({ r, diff: scChange(r.cells[prev], r.cells[last], measure, unit).diff }))
              .filter((x): x is { r: (typeof all)[number]; diff: number } => !!x.diff)
              .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
              .slice(0, CHART_ROWS)
              .sort((a, b) => b.diff - a.diff)
              .map(({ r, diff }) => ({
                name: scTitle(r, chartLevel, view, true),
                diff,
                detail: `${valueTxt(scValue(r.cells[prev], measure, unit), kind)} → ${valueTxt(scValue(r.cells[last], measure, unit), kind)}`,
              })),
    };
  }, [lines, view, indexes, chartLevel, measure, unit, prev, last, kind]);

  const untilTxt = data && untilDay != null ? `${untilDay % 100} ${PERIOD_MONTHS[data.type][Math.floor(untilDay / 100)]}` : "";
  const levelTxt = SC_LEVEL_LABELS[chartLevel].toLowerCase();
  const measureTxt = `${SC_MEASURE_LABELS[measure]}${measure === "ratio" ? "" : UNIT_TXT[unit]}`;
  const reset = () => setShown(PAGE);

  const handleExport = () => {
    if (!data) return;
    const wb = XLSX.utils.book_new();
    const cents = (n: number) => Math.round(n * 100) / 100;
    const figures = (cells: ScCell[]) => {
      const out: Record<string, string | number> = {};
      const each = (label: string, f: (c: ScCell) => string | number) =>
        cells.forEach((c, i) => (out[`${label} ${seasons[i].name}`] = f(c)));
      each("Total (€)", (c) => cents(c.preAmount + c.restockAmount));
      for (const b of changeBases(cells.length)) {
        const c = scChange(cells[b], cells[last], "total", "amount");
        out[`Évolution ${seasons[last].name} / ${seasons[b].name} (€)`] = c.diff == null ? "" : cents(c.diff);
        out[`Évolution ${seasons[last].name} / ${seasons[b].name} (%)`] = c.pct ?? "";
      }
      each("Précommande (€)", (c) => cents(c.preAmount));
      each("Réassort (€)", (c) => cents(c.restockAmount));
      each("Réassort en % (€)", (c) => scValue(c, "ratio", "amount") ?? "");
      each("Total (pcs)", (c) => c.preQty + c.restockQty);
      each("Précommande (pcs)", (c) => c.preQty);
      each("Réassort (pcs)", (c) => c.restockQty);
      each("Réassort en % (pcs)", (c) => scValue(c, "ratio", "qty") ?? "");
      const avg = (m: ScMeasure) => (c: ScCell) => {
        const v = scValue(c, m, "price");
        return v == null ? "" : cents(v);
      };
      each("Prix moyen (€)", avg("total"));
      each("Prix moyen précommande (€)", avg("pre"));
      each("Prix moyen réassort (€)", avg("restock"));
      return out;
    };
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([{ ...figures(totals) }]), "Total");
    for (const l of SC_LEVELS) {
      const sheet = XLSX.utils.json_to_sheet(
        sortScRows(buildScRows(lines, view.products, indexes, l), l, sort, view).map((r) => {
          const p = view.products[r.product];
          const c = view.clients[r.client];
          return {
            ...(l === "client" ? { "Code client": c.code, Client: c.name } : { Catégorie: p.category }),
            ...(l !== "client" && l !== "category" ? { "Sous-catégorie": p.subCategory } : {}),
            ...(l === "product" || l === "color" || l === "size" ? { Référence: p.reference, Produit: p.label } : {}),
            ...(l === "color" || l === "size" ? { "Code couleur": p.color, Couleur: p.colorLabel ?? "" } : {}),
            ...(l === "size" ? { Taille: r.size } : {}),
            ...figures(r.cells),
            ...(l !== "client" ? Object.fromEntries(r.cells.map((x, i) => [`Clients ${seasons[i].name}`, x.clients])) : {}),
          };
        })
      );
      XLSX.utils.book_append_sheet(wb, sheet, SC_LEVEL_LABELS[l]);
    }
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Saisons", seasons.map((s) => s.name).join(", ")],
        ["Réassort arrêté au", untilTxt || "fin de chaque période"],
        ["Catalogues de précommande", families.join(", ") || "tous"],
        ["Catégorie", category || "toutes"],
        ["Sous-catégorie", subCategory || "toutes"],
        ["Recherche", search.trim()],
        ["Réassort des produits non précommandés", includeNotPreordered && !families.length ? "compté" : "non compté"],
        ["Offres et promotions", includeOtherStock ? "comptées" : "non comptées"],
        ["Source", "Commandes TIO, montants nets, hors PLV et emballages"],
      ]),
      "Critères"
    );
    XLSX.writeFile(wb, `Comparaison saisons ${seasons.map((s) => s.name).join(" ")} ${fileStamp()}.xlsx`, { compression: true });
  };

  return (
    <div className={`space-y-6 ${CHART_VARS}`}>
      <Card className="overflow-visible">
        <CardContent className="pt-6 space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <Group label="Période">
              {(data?.types ?? []).map((t) => (
                <Button
                  key={t}
                  size="sm"
                  variant={data?.type === t ? "default" : "outline"}
                  onClick={() => {
                    if (data?.type === t) return;
                    setType(t);
                    setHidden([]);
                    setFamilies([]);
                    setCategory("");
                    setSubCategory("");
                    setSort(null);
                    reset();
                  }}
                >
                  {TYPE_LABELS[t]}
                </Button>
              ))}
            </Group>
            <Group label="Saisons comparées">
              {(data?.seasons ?? []).map((s, i) => {
                const on = !hidden.includes(i);
                return (
                  <Button
                    key={s.id}
                    size="sm"
                    variant={on ? "default" : "outline"}
                    aria-pressed={on}
                    disabled={on && seasons.length <= 2}
                    onClick={() => {
                      setHidden((h) => (on ? [...h, i] : h.filter((x) => x !== i)));
                      setSort(null);
                    }}
                  >
                    {s.name}
                    {s.inProgress ? " (en cours)" : ""}
                  </Button>
                );
              })}
            </Group>
            <Group label="Chiffres en">
              <Button size="sm" variant={unit === "amount" ? "default" : "outline"} onClick={() => setUnit("amount")}>
                Montant (€)
              </Button>
              <Button size="sm" variant={unit === "qty" ? "default" : "outline"} onClick={() => setUnit("qty")}>
                Pièces
              </Button>
              <Button
                size="sm"
                variant={unit === "price" ? "default" : "outline"}
                onClick={() => {
                  setUnit("price");
                  if (measure === "ratio") setMeasure("total");
                }}
              >
                Prix moyen
              </Button>
            </Group>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-muted-foreground">Ce qu&apos;on compare</label>
              <Select value={measure} onValueChange={(v) => {
                  setMeasure((v as ScMeasure) || "total");
                  if (v === "ratio" && unit === "price") setUnit("amount");
                }}>
                <SelectTrigger className="w-64 h-9">
                  <span className="text-sm">{SC_MEASURE_LABELS[measure]}</span>
                </SelectTrigger>
                <SelectContent>
                  {MEASURES.map((m) => (
                    <SelectItem key={m} value={m}>
                      {SC_MEASURE_LABELS[m]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <FilterSelect
              label="Catégorie"
              all="Toutes"
              value={category}
              options={categories}
              onChange={(v) => {
                setCategory(v);
                setSubCategory("");
                if (v && level === "category") setLevel("subCategory");
                if (!v) setLevel("category");
                reset();
              }}
            />
            {category && (
              <FilterSelect
                label="Sous-catégorie"
                all="Toutes"
                value={subCategory}
                options={subCategories}
                onChange={(v) => {
                  setSubCategory(v);
                  if (v && level === "subCategory") setLevel("product");
                  reset();
                }}
              />
            )}
            <div className="space-y-1">
              <label className="block text-xs font-medium text-muted-foreground">Contient</label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    reset();
                  }}
                  placeholder="Pull, W001, marine…"
                  className="w-52 h-9 pl-8"
                />
              </div>
            </div>
            <Button onClick={handleExport} disabled={loading || !rows.length}>
              <Download className="h-4 w-4 mr-2" />
              Export Excel
            </Button>
            <SeasonReportButton />
            {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          </div>
          <Group label="Catalogues de précommande (rapprochés d'une saison à l'autre)">
            <Button size="sm" variant={families.length ? "outline" : "default"} onClick={() => setFamilies([])}>
              Tous
            </Button>
            {familyList.map((f) => {
              const on = families.includes(f.label);
              const partial = f.seasons.size < (data?.seasons.length ?? 0);
              return (
                <Button
                  key={f.label}
                  size="sm"
                  variant={on ? "default" : "outline"}
                  aria-pressed={on}
                  title={f.names.join(", ")}
                  onClick={() => setFamilies((l) => (on ? l.filter((x) => x !== f.label) : [...l, f.label]))}
                >
                  {f.label}
                  {partial && ` (${[...f.seasons].map((i) => data!.seasons[i].name).join(", ")})`}
                </Button>
              );
            })}
          </Group>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {current && (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={sameDate} onChange={(e) => setSameDate(e.target.checked)} />
                Comparer à date égale ({current.name} est en cours)
              </label>
            )}
            <label className={`flex items-center gap-2 ${families.length ? "opacity-50" : ""}`}>
              <input
                type="checkbox"
                checked={includeNotPreordered && !families.length}
                disabled={families.length > 0}
                onChange={(e) => setIncludeNotPreordered(e.target.checked)}
              />
              Compter le réassort des produits non précommandés dans la saison
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={includeOtherStock} onChange={(e) => setIncludeOtherStock(e.target.checked)} />
              Compter aussi les offres et promotions sur stock
            </label>
          </div>
        </CardContent>
      </Card>

      {error && (
        <p className="flex items-center gap-2 text-sm text-red-700 dark:text-red-400">
          <AlertTriangle className="h-4 w-4 shrink-0" /> Le chargement a échoué. Recharge la page pour réessayer.
        </p>
      )}

      {data && seasons.length < 2 && (
        <p className="text-sm text-muted-foreground">Il faut au moins deux saisons avec du réassort pour comparer.</p>
      )}

      {data && seasons.length >= 2 && (
        <div className={`space-y-6 ${loading ? "opacity-50" : ""}`}>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {seasons.map((s) => s.name).join(" / ")}
                {untilTxt && ` : réassort arrêté au ${untilTxt} pour chaque saison`}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="overflow-x-auto">
                <SummaryTable seasons={seasons} totals={totals} />
              </div>
              {current && !sameDate && (
                <Warning>
                  {current.name} n&apos;est pas terminée : son réassort est comparé à des saisons complètes, la baisse est donc exagérée.
                </Warning>
              )}
              {seasons.some((s) => s.partialHistory) && (
                <Warning>
                  {seasons.filter((s) => s.partialHistory).map((s) => s.name).join(", ")} : le début du réassort manque dans TIO,
                  il est donc sous-estimé.
                </Warning>
              )}
              {uneven.length > 0 && (
                <Warning>
                  Catalogues absents de certaines saisons :{" "}
                  {uneven
                    .map((f) => `${f.label} (seulement ${seasons.filter((s) => f.seasons.has(s.index)).map((s) => s.name).join(", ")})`)
                    .join(", ")}
                  . Ils faussent l&apos;évolution : pour comparer à périmètre égal, choisis au-dessus un catalogue présent partout.
                </Warning>
              )}
              <p className="text-sm text-muted-foreground">
                Montants nets des commandes TIO, hors PLV et emballages.{" "}
                {families.length
                  ? "Avec un filtre catalogue, on compte le réassort des produits précommandés dans ces catalogues."
                  : includeNotPreordered
                    ? "Tout le réassort de la période est compté, même celui d'anciens produits : il est donc plus élevé que dans l'onglet « Une saison »."
                    : "Seul le réassort des produits précommandés dans la saison est compté, comme dans l'onglet « Une saison »."}
              </p>
            </CardContent>
          </Card>

          <div className="grid gap-6 xl:grid-cols-2">
            <TotalChart seasons={seasons} totals={totals} unit={sumUnit} note={untilTxt ? `Réassort arrêté au ${untilTxt}` : undefined} />
            <CumulChart seasons={seasons} points={points} type={data.type} unit={sumUnit} />
            <ChangeChart
              title={`Ce qui monte, ce qui baisse : ${seasons[last].name} / ${seasons[prev].name}`}
              note={`${measureTxt}, par ${levelTxt} : les plus gros écarts`}
              rows={chartRows.changes}
              kind={measure === "ratio" ? "points" : unit}
            />
            <GroupedChart
              title={`Par ${levelTxt}, saison par saison`}
              note={`${measureTxt}${chartRows.top.length === CHART_ROWS ? ` : les ${CHART_ROWS} plus grosses lignes` : ""}`}
              seasons={seasons}
              rows={chartRows.top}
              kind={kind}
            />
          </div>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <CardTitle className="text-base">{measureTxt}</CardTitle>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-muted-foreground">Détail par</label>
                  <Select
                    value={level}
                    onValueChange={(v) => {
                      setLevel((v as ScLevel) || "category");
                      reset();
                    }}
                  >
                    <SelectTrigger className="w-60 h-9">
                      <span className="text-sm">{SC_LEVEL_LABELS[level]}</span>
                    </SelectTrigger>
                    <SelectContent>
                      {SC_LEVELS.map((l) => (
                        <SelectItem key={l} value={l}>
                          {SC_LEVEL_LABELS[l]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <p className="text-sm text-muted-foreground">
                Clique sur une ligne pour la déplier, sur un nombre de clients pour voir qui a commandé, et sur un titre de colonne pour
                trier.
                {level !== "category" && level !== "subCategory" && level !== "client" &&
                  " Beaucoup de références changent chaque saison : « nouveau » et « arrêté » sont donc fréquents à ce niveau."}
              </p>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {!rows.length ? (
                <p className="text-sm text-muted-foreground">Aucune donnée.</p>
              ) : (
                <SeasonTable
                  key={`${data.type}|${level}|${indexes.join()}`}
                  rows={rows.slice(0, shown)}
                  lines={lines}
                  level={level}
                  sort={sort}
                  onSort={setSort}
                  view={view}
                />
              )}
              {rows.length > shown && (
                <Button variant="outline" size="sm" className="mt-3" onClick={() => setShown((n) => n + PAGE)}>
                  Afficher {Math.min(PAGE, rows.length - shown)} de plus ({formatNumber(rows.length - shown)} restantes)
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="flex min-h-9 flex-wrap items-center gap-1">{children}</div>
    </div>
  );
}

/** Tous les chiffres d'une saison par colonne, avec l'évolution. */
function SummaryTable({ seasons, totals }: { seasons: { name: string; age: number }[]; totals: ScCell[] }) {
  const last = seasons.length - 1;
  const bases = changeBases(seasons.length);
  const measures: { label: string; measure: ScMeasure; unit: ScUnit; strong?: boolean }[] = [
    { label: "Total (€)", measure: "total", unit: "amount", strong: true },
    { label: "Précommande (€)", measure: "pre", unit: "amount" },
    { label: "Réassort (€)", measure: "restock", unit: "amount" },
    { label: "Réassort en % de la précommande (€)", measure: "ratio", unit: "amount" },
    { label: "Total (pièces)", measure: "total", unit: "qty", strong: true },
    { label: "Précommande (pièces)", measure: "pre", unit: "qty" },
    { label: "Réassort (pièces)", measure: "restock", unit: "qty" },
    { label: "Réassort en % de la précommande (pièces)", measure: "ratio", unit: "qty" },
    { label: "Prix moyen d'une pièce", measure: "total", unit: "price", strong: true },
    { label: "Prix moyen en précommande", measure: "pre", unit: "price" },
    { label: "Prix moyen en réassort", measure: "restock", unit: "price" },
  ];
  const cell = "py-2 pr-3 whitespace-nowrap text-right tabular-nums";
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-left text-xs text-muted-foreground">
          <th className="py-2 pr-3" />
          {seasons.map((s) => (
            <th key={s.name} className="py-2 pr-3 text-right">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: seasonColor(s.age) }} />
                {s.name}
              </span>
            </th>
          ))}
          {bases.map((b) => (
            <th key={b} className="py-2 pr-3 text-right">
              {seasons[last].name} / {seasons[b].name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {measures.map((m) => (
          <tr key={m.label} className={`border-b ${m.strong ? "font-semibold" : ""}`}>
            <td className="py-2 pr-3">{m.label}</td>
            {totals.map((c, i) => (
              <td key={i} className={cell}>
                {valueTxt(scValue(c, m.measure, m.unit), m.measure === "ratio" ? "percent" : m.unit)}
              </td>
            ))}
            {bases.map((b) => (
              <td key={b} className={cell}>
                <Change from={totals[b]} to={totals[last]} measure={m.measure} unit={m.unit} />
              </td>
            ))}
          </tr>
        ))}
        <PlainRow label="Clients" values={totals.map((c) => c.clients)} bases={bases} format={formatNumber} />
      </tbody>
    </table>
  );
}

function PlainRow({ label, values, bases, format }: {
  label: string;
  values: (number | null)[];
  bases: number[];
  format: (n: number) => string;
}) {
  const to = values.at(-1);
  return (
    <tr className="border-b last:border-0">
      <td className="py-2 pr-3">{label}</td>
      {values.map((v, i) => (
        <td key={i} className="py-2 pr-3 whitespace-nowrap text-right tabular-nums">{v == null ? "—" : format(v)}</td>
      ))}
      {bases.map((b) => {
        const from = values[b];
        const diff = from == null || to == null ? null : to - from;
        return (
          <td key={b} className="py-2 pr-3 whitespace-nowrap text-right tabular-nums text-muted-foreground">
            {diff == null ? "—" : `${diff > 0 ? "+" : ""}${format(diff)}`}
          </td>
        );
      })}
    </tr>
  );
}
