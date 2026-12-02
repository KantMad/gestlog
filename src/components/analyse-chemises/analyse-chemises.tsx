"use client";

import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { Download, Loader2, Shirt } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { formatNumber } from "@/lib/utils";
import { fileStamp } from "@/lib/file-stamp";
import { EXCLUDED, MOTIFS, motifLabel, TO_CLASSIFY, type DetailRow, type MotifRow } from "@/lib/chemises-motifs";

interface Data {
  seasons: string[];
  season: string | null;
  catalogs: { tioCatalogId: number; name: string }[];
  rows: MotifRow[];
  total: MotifRow | null;
  details: DetailRow[];
}

const pctTxt = (v: number | null) => (v == null ? "—" : `${v.toLocaleString("fr-FR")} %`);
const AUTO = "__AUTO__";
const CHOICES = [...MOTIFS.map((m) => m.key), EXCLUDED] as string[];

export function AnalyseChemises() {
  const [season, setSeason] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [filter, setFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const queryKey = `${season}#${reload}`;
  const loading = loadedKey !== queryKey;

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/analyse-chemises${season ? `?season=${encodeURIComponent(season)}` : ""}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((d: Data) => {
        if (!cancelled) setData(d);
      })
      .catch((e) => console.error("Erreur chargement analyse chemises:", e))
      .finally(() => {
        if (!cancelled) setLoadedKey(queryKey);
      });
    return () => {
      cancelled = true;
    };
  }, [queryKey, season]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.details ?? []).filter(
      (d) =>
        (filter === "ALL" || d.motif === filter) &&
        (!q || [d.reference, d.label, d.colorLabel, d.colorCode].some((x) => String(x ?? "").toLowerCase().includes(q)))
    );
  }, [data, filter, search]);

  const pending = (data?.details ?? []).filter((d) => d.motif === TO_CLASSIFY).length;

  const classify = async (keys: string[], tag: string) => {
    if (!keys.length) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/analyse-chemises", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keys, tag: tag === AUTO ? null : tag }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSelected(new Set());
      setReload((n) => n + 1);
    } catch (e) {
      console.error(e);
      setError("Le classement n'a pas pu être enregistré. Réessaie.");
    } finally {
      setSaving(false);
    }
  };

  const toggle = (key: string) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const allVisibleSelected = visible.length > 0 && visible.every((d) => selected.has(d.key));
  const toggleAll = () => setSelected(allVisibleSelected ? new Set() : new Set(visible.map((d) => d.key)));

  const handleExport = () => {
    if (!data?.season) return;
    const wb = XLSX.utils.book_new();
    const toRow = (r: MotifRow) => ({
      Motif: r.label,
      "Modèles proposés": r.proposedRefs,
      "Coloris proposés": r.proposedColors,
      "Modèles commandés clients": r.orderedRefs,
      "Coloris commandés clients": r.orderedColors,
      "Modèles produits": r.producedRefs,
      "Coloris produits": r.producedColors,
      "% coloris proposés produits": r.productionRate ?? "",
      "Coloris produits hors catalogue": r.producedOutsideCatalogColors,
      "Pièces précommandées": r.clientPieces,
      "Pièces produites": r.factoryPieces,
      "% précommandé / produit": r.piecesRatio ?? "",
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...data.rows.map(toRow), ...(data.total ? [toRow(data.total)] : [])]), "Par motif");
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        data.details.map((d) => ({
          Référence: d.reference ?? "",
          Produit: d.label ?? "",
          "Code couleur": d.colorCode ?? "",
          Couleur: d.colorLabel ?? "",
          Catégorie: d.category ?? "",
          "Sous-catégorie": d.subCategory ?? "",
          Motif: motifLabel(d.motif),
          Classement: d.manual ? "manuel" : "automatique",
          "Proposé au catalogue": d.inCatalog ? (d.removedFromCatalog ? "oui (retiré)" : "oui") : "non",
          "Pièces précommandées": d.clientPieces,
          "Pièces produites": d.factoryPieces,
        }))
      ),
      "Détail coloris"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(data.catalogs.map((c) => ({ "Catalogue TIO retenu": c.name, Id: c.tioCatalogId }))),
      "Source"
    );
    XLSX.writeFile(wb, `Analyse chemises ${data.season} ${fileStamp()}.xlsx`);
  };

  return (
    <div className="space-y-6">
      <Card className="overflow-visible">
        <CardContent className="pt-6 space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-muted-foreground">Saison</label>
              <Select value={data?.season ?? ""} onValueChange={(v) => setSeason(String(v || ""))}>
                <SelectTrigger className="w-32 h-9">
                  <span className="text-sm">{data?.season ?? "…"}</span>
                </SelectTrigger>
                <SelectContent>
                  {(data?.seasons ?? []).map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button onClick={handleExport} disabled={loading || !data?.details.length}>
              <Download className="h-4 w-4 mr-2" />
              Export Excel
            </Button>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          </div>
          {!!data?.catalogs.length && (
            <p className="text-xs text-muted-foreground">
              Catalogues TIO retenus : {data.catalogs.map((c) => c.name).join(" · ")}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Shirt className="h-4 w-4" />
            {data?.season ? `Chemises ${data.season} : proposé, commandé, produit` : "Synthèse"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 overflow-x-auto">
          <p className="text-sm text-muted-foreground">
            Un modèle = une référence ; un coloris = une référence dans une couleur. Proposé = présent dans un catalogue TIO de
            collection de la saison (même retiré ensuite). Commandé = au moins une pièce commandée par une boutique. Produit = présent
            dans une commande fournisseur de la saison.
          </p>
          {pending > 0 && (
            <p className="text-sm text-amber-700 dark:text-amber-400">
              {formatNumber(pending)} coloris n&apos;ont pas pu être classés automatiquement : classe-les dans le détail ci-dessous
              (filtre « À classer »).
            </p>
          )}
          {!data?.rows.length ? (
            <p className="text-sm text-muted-foreground">{loading ? "Chargement…" : "Aucune chemise trouvée pour cette saison."}</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3">Motif</th>
                  <th className="py-2 pr-3 text-right">Proposés</th>
                  <th className="py-2 pr-3 text-right">Commandés clients</th>
                  <th className="py-2 pr-3 text-right">Produits</th>
                  <th className="py-2 pr-3 text-right">Proposé → produit</th>
                  <th className="py-2 pr-3 text-right">Produits hors catalogue</th>
                  <th className="py-2 pr-3 text-right">Pièces précommandées</th>
                  <th className="py-2 pr-3 text-right">Pièces produites</th>
                  <th className="py-2 text-right">Précommandé / produit</th>
                </tr>
              </thead>
              <tbody>
                {[...data.rows, ...(data.total ? [data.total] : [])].map((r) => (
                  <tr key={r.motif} className={`border-b last:border-0 ${r.motif === "TOTAL" ? "font-semibold" : ""}`}>
                    <td className="py-2 pr-3">{r.label}</td>
                    <Cell refs={r.proposedRefs} colors={r.proposedColors} />
                    <Cell refs={r.orderedRefs} colors={r.orderedColors} />
                    <Cell refs={r.producedRefs} colors={r.producedColors} />
                    <td className="py-2 pr-3 text-right tabular-nums">{pctTxt(r.productionRate)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(r.producedOutsideCatalogColors)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(r.clientPieces)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(r.factoryPieces)}</td>
                    <td className="py-2 text-right tabular-nums">{pctTxt(r.piecesRatio)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="text-xs text-muted-foreground">
            Chaque case : modèles / coloris. « Proposé → produit » = part des coloris proposés qui ont été produits. « Précommandé /
            produit » = pièces commandées par les boutiques ÷ pièces commandées à l&apos;usine.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Classement par motif (catégories d&apos;analyse)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Le motif est proposé d&apos;après le nom du produit et de la couleur. Corrige-le ici : ta correction est gardée et
            l&apos;emporte sur le classement automatique. Ces motifs ne servent qu&apos;à cette analyse : les catégories produit ne
            changent pas.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {["ALL", ...MOTIFS.map((m) => m.key), TO_CLASSIFY, EXCLUDED].map((k) => (
              <Button key={k} size="sm" variant={filter === k ? "default" : "outline"} onClick={() => setFilter(k)}>
                {k === "ALL" ? "Tous" : motifLabel(k)}
              </Button>
            ))}
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Référence, produit, couleur…" className="w-56 h-9" />
          </div>
          {selected.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
              <span>{formatNumber(selected.size)} coloris sélectionnés → classer en :</span>
              {CHOICES.map((k) => (
                <Button key={k} size="sm" variant="outline" disabled={saving} onClick={() => classify([...selected], k)}>
                  {motifLabel(k)}
                </Button>
              ))}
              <Button size="sm" variant="ghost" disabled={saving} onClick={() => classify([...selected], AUTO)}>
                Revenir à l&apos;automatique
              </Button>
            </div>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-2">
                    <input type="checkbox" checked={allVisibleSelected} onChange={toggleAll} aria-label="Tout sélectionner" />
                  </th>
                  <th className="py-2 pr-3">Produit</th>
                  <th className="py-2 pr-3">Couleur</th>
                  <th className="py-2 pr-3">Motif</th>
                  <th className="py-2 pr-3">Catalogue</th>
                  <th className="py-2 pr-3 text-right">Précommandé</th>
                  <th className="py-2 text-right">Produit</th>
                </tr>
              </thead>
              <tbody>
                {visible.slice(0, 1000).map((d) => (
                  <tr key={d.key} className="border-b last:border-0">
                    <td className="py-2 pr-2">
                      <input type="checkbox" checked={selected.has(d.key)} onChange={() => toggle(d.key)} aria-label={`Sélectionner ${d.reference ?? d.key}`} />
                    </td>
                    <td className="py-2 pr-3">
                      {d.label ?? d.reference ?? d.key}
                      <div className="text-xs text-muted-foreground">
                        {d.reference} {d.subCategory ? `· ${d.subCategory}` : ""}
                      </div>
                    </td>
                    <td className="py-2 pr-3">
                      {d.colorLabel ?? "—"}
                      <div className="text-xs text-muted-foreground">{d.colorCode}</div>
                    </td>
                    <td className="py-2 pr-3">
                      <select
                        className="h-8 rounded-md border bg-background px-2 text-sm"
                        value={d.manual ? d.motif : AUTO}
                        disabled={saving}
                        onChange={(e) => classify([d.key], e.target.value)}
                      >
                        <option value={AUTO}>Auto : {motifLabel(d.auto)}</option>
                        {CHOICES.map((k) => (
                          <option key={k} value={k}>
                            {motifLabel(k)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 pr-3">{d.inCatalog ? (d.removedFromCatalog ? "oui (retiré)" : "oui") : "non"}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(d.clientPieces)}</td>
                    <td className="py-2 text-right tabular-nums">{formatNumber(d.factoryPieces)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visible.length > 1000 && (
              <p className="pt-2 text-xs text-muted-foreground">
                1 000 premiers coloris affichés sur {formatNumber(visible.length)} : affine avec les filtres (l&apos;export Excel contient tout).
              </p>
            )}
            {!visible.length && !loading && <p className="pt-2 text-sm text-muted-foreground">Aucun coloris pour ce filtre.</p>}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Cell({ refs, colors }: { refs: number; colors: number }) {
  return (
    <td className="py-2 pr-3 text-right tabular-nums">
      {formatNumber(refs)} / {formatNumber(colors)}
    </td>
  );
}
