"use client";

import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { AlertTriangle, Download, Loader2, Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { formatNumber } from "@/lib/utils";
import { fileStamp } from "@/lib/file-stamp";
import {
  buildPrRows,
  PR_LEVEL_LABELS,
  PR_LEVELS,
  prTotals,
  type PrItem,
  type PrLevel,
  type PrOptions,
  type PrRow,
} from "@/lib/preorder-restock";
import type { PrCatalog, PrSeason } from "@/lib/preorder-restock-db";

interface Data {
  seasons: PrSeason[];
  season: PrSeason | null;
  catalogs: PrCatalog[];
  items: PrItem[];
}

const PAGE = 100;
const pctTxt = (n: number | null, signed = false) =>
  n == null ? "—" : `${signed && n > 0 ? "+" : ""}${n.toLocaleString("fr-FR")} %`;
const dayTxt = (iso: string) => iso.split("-").reverse().join("/");
/** Dernier jour inclus d'une période dont la fin est exclue. */
const lastDay = (to: string) => {
  const d = new Date(`${to}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return dayTxt(d.toISOString().slice(0, 10));
};
const colorTxt = (r: PrRow) => (r.colorLabel ? `${r.colorLabel} (${r.color})` : r.color);

function rowTitle(r: PrRow, level: PrLevel): string {
  if (level === "category") return r.category;
  if (level === "subCategory") return `${r.category} › ${r.subCategory}`;
  if (level === "product") return r.label;
  return `${r.label} — ${colorTxt(r)}${level === "size" ? ` — ${r.size}` : ""}`;
}

export function PreorderRestock() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [seasonId, setSeasonId] = useState("");
  // Catalogues choisis ; vide = tous.
  const [picked, setPicked] = useState<string[]>([]);
  const [level, setLevel] = useState<PrLevel>("category");
  const [includeOtherStock, setIncludeOtherStock] = useState(false);
  const [includeNotPreordered, setIncludeNotPreordered] = useState(false);
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(PAGE);
  const loading = loadedId !== seasonId;

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/precommande-reassort${seasonId ? `?seasonId=${encodeURIComponent(seasonId)}` : ""}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((d: Data) => {
        if (cancelled) return;
        setData(d);
        setError(false);
      })
      .catch((e) => {
        console.error("Erreur chargement précommande / réassort:", e);
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoadedId(seasonId);
      });
    return () => {
      cancelled = true;
    };
  }, [seasonId]);

  const season = data?.season ?? null;
  const options: PrOptions = useMemo(
    () => ({
      catalogs: new Set(picked.length ? picked : (data?.catalogs ?? []).map((c) => c.id)),
      includeOtherStock,
      includeNotPreordered,
    }),
    [data, picked, includeOtherStock, includeNotPreordered]
  );
  // La recherche réduit les PRODUITS avant calcul : totaux et parts suivent le filtre.
  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    const all = data?.items ?? [];
    return q
      ? all.filter((i) =>
          `${i.label} ${i.reference} ${i.color} ${i.colorLabel ?? ""} ${i.category} ${i.subCategory}`.toLowerCase().includes(q)
        )
      : all;
  }, [data, search]);
  const rows = useMemo(() => buildPrRows(items, level, options), [items, level, options]);
  const totals = useMemo(() => prTotals(rows), [rows]);

  // Ce que les réglages laissent de côté, pour ne rien masquer en silence.
  const leftOut = useMemo(() => {
    const total = (o: PrOptions) => prTotals(buildPrRows(items, "category", o)).restockQty;
    const base = total(options);
    return {
      notPreordered: includeNotPreordered ? 0 : total({ ...options, includeNotPreordered: true }) - base,
      otherStock: includeOtherStock ? 0 : total({ ...options, includeOtherStock: true }) - base,
    };
  }, [items, options, includeNotPreordered, includeOtherStock]);

  const toggleCatalog = (id: string) => {
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
    setShown(PAGE);
  };

  const handleExport = () => {
    if (!data || !season) return;
    const wb = XLSX.utils.book_new();
    for (const l of PR_LEVELS) {
      const detail = l === "product" || l === "color" || l === "size";
      const sheet = XLSX.utils.json_to_sheet(
        buildPrRows(items, l, options).map((r) => ({
          Catégorie: r.category,
          ...(l !== "category" ? { "Sous-catégorie": r.subCategory } : {}),
          ...(detail ? { Référence: r.reference, Produit: r.label } : {}),
          ...(l === "color" || l === "size" ? { "Code couleur": r.color, Couleur: r.colorLabel ?? "" } : {}),
          ...(l === "size" ? { Taille: r.size } : {}),
          "Précommande (pcs)": r.preQty,
          "Réassort (pcs)": r.restockQty,
          "Réassort en % de la précommande": r.ratio ?? "",
          "Écart (%)": r.gap ?? "",
          "Part de la précommande (%)": r.preShare,
          "Part du réassort (%)": r.restockShare,
        }))
      );
      XLSX.utils.book_append_sheet(wb, sheet, PR_LEVEL_LABELS[l]);
    }
    const names = data.catalogs.filter((c) => options.catalogs.has(c.id)).map((c) => c.name);
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Saison", season.name],
        ["Période de réassort", `du ${dayTxt(season.from)} au ${lastDay(season.to)}${season.inProgress ? " (en cours)" : ""}`],
        ["Catalogues de précommande", names.join(", ")],
        ["Offres et promotions comptées", includeOtherStock ? "oui" : "non"],
        ["Produits non précommandés comptés", includeNotPreordered ? "oui" : "non"],
        ["Recherche", search.trim()],
        ["Source", "Commandes TIO, hors PLV et emballages"],
      ]),
      "Critères"
    );
    XLSX.writeFile(wb, `Précommande Réassort ${season.name} ${fileStamp()}.xlsx`);
  };

  return (
    <div className="space-y-6">
      <Card className="overflow-visible">
        <CardContent className="pt-6 space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-muted-foreground">Saison</label>
              <Select
                value={season?.id ?? ""}
                onValueChange={(v) => {
                  setSeasonId(String(v || ""));
                  setPicked([]);
                  setShown(PAGE);
                }}
              >
                <SelectTrigger className="w-44 h-9">
                  <span className="text-sm">{season ? `${season.name}${season.inProgress ? " (en cours)" : ""}` : "…"}</span>
                </SelectTrigger>
                <SelectContent>
                  {(data?.seasons ?? []).map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                      {s.inProgress ? " (en cours)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-muted-foreground">Détail par</label>
              <Select
                value={level}
                onValueChange={(v) => {
                  setLevel((v as PrLevel) || "category");
                  setShown(PAGE);
                }}
              >
                <SelectTrigger className="w-60 h-9">
                  <span className="text-sm">{PR_LEVEL_LABELS[level]}</span>
                </SelectTrigger>
                <SelectContent>
                  {PR_LEVELS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {PR_LEVEL_LABELS[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-muted-foreground">Contient</label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setShown(PAGE);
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
            {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          </div>
          <div className="space-y-1">
            <div className="text-xs font-medium text-muted-foreground">Catalogues de précommande</div>
            <div className="flex flex-wrap gap-1">
              <Button size="sm" variant={picked.length ? "outline" : "default"} onClick={() => setPicked([])}>
                Tous
              </Button>
              {(data?.catalogs ?? []).map((c) => (
                <Button
                  key={c.id}
                  size="sm"
                  variant={picked.includes(c.id) ? "default" : "outline"}
                  aria-pressed={picked.includes(c.id)}
                  onClick={() => toggleCatalog(c.id)}
                >
                  {c.name}
                </Button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={includeNotPreordered} onChange={(e) => setIncludeNotPreordered(e.target.checked)} />
              Ajouter les produits réassortis qui ne sont pas dans ces catalogues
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

      {season && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {season.name} : réassort du {dayTxt(season.from)} au {lastDay(season.to)}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Précommande" value={`${formatNumber(totals.preQty)} pcs`} />
              <Stat label="Réassort" value={`${formatNumber(totals.restockQty)} pcs`} />
              <Stat label="Réassort en % de la précommande" value={pctTxt(totals.ratio)} />
              <Stat label="Écart" value={pctTxt(totals.gap, true)} />
            </div>
            {season.inProgress && (
              <Warning>La période de réassort n&apos;est pas terminée : les pourcentages vont encore monter.</Warning>
            )}
            {season.partialHistory && (
              <Warning>Le début de cette période manque dans TIO : le réassort est sous-estimé.</Warning>
            )}
            <p className="text-sm text-muted-foreground">
              Commandes TIO, hors PLV et emballages. Un réassort n&apos;indique pas son catalogue d&apos;origine : avec un filtre
              catalogue, on compte tout le réassort des produits précommandés dans ce catalogue.
              {leftOut.notPreordered > 0 &&
                ` Non compté : ${formatNumber(leftOut.notPreordered)} pcs réassorties de produits absents de ces catalogues.`}
              {leftOut.otherStock > 0 &&
                ` Non compté : ${formatNumber(leftOut.otherStock)} pcs vendues en offres et promotions sur stock.`}
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Détail par {PR_LEVEL_LABELS[level].toLowerCase()}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {!rows.length ? (
            <p className="text-sm text-muted-foreground">{loading ? "Chargement…" : "Aucune donnée."}</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3">{PR_LEVEL_LABELS[level]}</th>
                  <th className="py-2 pr-3 text-right">Précommande</th>
                  <th className="py-2 pr-3 text-right">Réassort</th>
                  <th className="py-2 pr-3 text-right">Réassort / préco</th>
                  <th className="py-2 pr-3 text-right">Écart</th>
                  <th className="py-2 pr-3 text-right">Part préco</th>
                  <th className="py-2 text-right">Part réassort</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, shown).map((r) => (
                  <tr key={r.key} className="border-b last:border-0">
                    <td className="py-2 pr-3">
                      <div className="font-medium">{rowTitle(r, level)}</div>
                      {level !== "category" && level !== "subCategory" && (
                        <div className="text-xs text-muted-foreground">
                          {r.reference} · {r.category} › {r.subCategory}
                        </div>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(r.preQty)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(r.restockQty)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums font-semibold">{pctTxt(r.ratio)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{pctTxt(r.gap, true)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{pctTxt(r.preShare)}</td>
                    <td className="py-2 text-right tabular-nums">{pctTxt(r.restockShare)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {rows.length > shown && (
            <Button variant="outline" size="sm" className="mt-3" onClick={() => setShown((n) => n + PAGE)}>
              Afficher {Math.min(PAGE, rows.length - shown)} de plus ({formatNumber(rows.length - shown)} restantes)
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400">
      <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
