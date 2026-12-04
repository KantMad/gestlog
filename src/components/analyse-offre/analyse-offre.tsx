"use client";

import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { ArrowDown, ArrowUp, Download, Factory, Loader2, Package, PackageX, Plus, Store, Trash2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatNumber } from "@/lib/utils";
import { fileStamp } from "@/lib/file-stamp";
import { EXCLUDED, OFFER_STATUS_LABEL, offerStatus, TO_CLASSIFY, type DetailRow, type GroupDef, type GroupRow, type OfferStatus } from "@/lib/analyse-offre";

interface Data {
  seasons: string[];
  season: string | null;
  categories: { name: string; colors: number }[];
  category: string | null;
  catalogs: { tioCatalogId: number; name: string }[];
  groups: GroupDef[];
  groupsSaved?: boolean;
  mode?: "custom" | "subCategory";
  /** Rangement affiché : regroupements de la catégorie, ou sous-catégories TIO. */
  view?: "groups" | "subCategory";
  rows: GroupRow[];
  total: GroupRow | null;
  details: DetailRow[];
}

type Unit = "models" | "colors";
const AUTO = "__AUTO__";
const pctTxt = (v: number | null | undefined) => (v == null ? "—" : `${v.toLocaleString("fr-FR")} %`);
const unitWord = (u: Unit, n: number) => (u === "models" ? (n > 1 ? "modèles" : "modèle") : "coloris");

export function AnalyseOffre() {
  const [season, setSeason] = useState("");
  const [category, setCategory] = useState("");
  const [unit, setUnit] = useState<Unit>("models");
  const [view, setView] = useState<"groups" | "subCategory">("groups");
  const [data, setData] = useState<Data | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const queryKey = `${season}|${category}|${view}|${reload}`;
  const loading = loadedKey !== queryKey;

  useEffect(() => {
    let cancelled = false;
    const p = new URLSearchParams();
    if (season) p.set("season", season);
    if (category) p.set("category", category);
    if (view === "subCategory") p.set("view", "subCategory");
    fetch(`/api/analyse-offre?${p}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((d: Data) => {
        if (!cancelled) setData(d);
      })
      .catch((e) => {
        console.error("Erreur chargement analyse de l'offre:", e);
        if (!cancelled) setError("Chargement impossible. Réessaie dans un instant.");
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(queryKey);
      });
    return () => {
      cancelled = true;
    };
  }, [queryKey, season, category, view]);

  const total = data?.total;
  const pending = (data?.details ?? []).filter((d) => d.group === TO_CLASSIFY).length;
  const rowTitle = data?.mode === "subCategory" ? "Sous-catégorie" : "Regroupement";
  const groupLabel = (k: string) =>
    k === TO_CLASSIFY ? "À classer" : k === EXCLUDED ? "Hors analyse" : (data?.rows.find((r) => r.group === k)?.label ?? data?.groups.find((g) => g.key === k)?.label ?? k);

  const handleExport = () => {
    if (!data?.season || !data.category) return;
    const wb = XLSX.utils.book_new();
    const toRow = (r: GroupRow) => ({
      [rowTitle]: r.label,
      "Modèles montrés": r.shown.models,
      "Modèles fabriqués": r.made.models,
      "% modèles fabriqués": r.madeRate.models ?? "",
      "Coloris montrés": r.shown.colors,
      "Coloris fabriqués": r.made.colors,
      "% coloris fabriqués": r.madeRate.colors ?? "",
      "Modèles non fabriqués, jamais commandés": r.notMadeNeverOrdered.models,
      "Modèles non fabriqués, commandés": r.notMadeOrdered.models,
      "Coloris non fabriqués, jamais commandés": r.notMadeNeverOrdered.colors,
      "Coloris non fabriqués, commandés": r.notMadeOrdered.colors,
      "Pièces commandées sur coloris non fabriqués": r.notMadeOrderedPieces,
      "Coloris commandés par les boutiques": r.ordered.colors,
      "Coloris fabriqués hors catalogue": r.madeOutsideCatalog.colors,
      "Pièces commandées (boutiques)": r.clientPieces,
      "Pièces fabriquées": r.factoryPieces,
      "% pièces commandées / fabriquées": r.piecesRate ?? "",
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...data.rows.map(toRow), ...(data.total ? [toRow(data.total)] : [])]), "Résultats");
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
          Regroupement: groupLabel(d.group),
          Classement: d.manual ? "à la main" : "automatique",
          "Montré au catalogue": d.inCatalog ? (d.removedFromCatalog ? "oui (retiré ensuite)" : "oui") : "non",
          État: OFFER_STATUS_LABEL[offerStatus(d)],
          "Pièces commandées (boutiques)": d.clientPieces,
          "Pièces fabriquées": d.factoryPieces,
        }))
      ),
      "Détail"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        { Information: "Saison", Valeur: data.season },
        { Information: "Catégorie", Valeur: data.category },
        ...data.catalogs.map((c) => ({ Information: "Catalogue TIO retenu", Valeur: c.name })),
        ...data.groups.map((g) => ({ Information: `Regroupement « ${g.label} »`, Valeur: g.keywords.join(", ") })),
      ]),
      "Source"
    );
    XLSX.writeFile(wb, `Analyse offre ${data.category} ${data.season} ${fileStamp()}.xlsx`);
  };

  return (
    <div className="space-y-6">
      {/* 1. Ce qu'on regarde */}
      <Card className="overflow-visible">
        <CardContent className="pt-6">
          <div className="flex flex-wrap items-end gap-3">
            <Picker label="Saison" value={data?.season ?? ""} options={data?.seasons ?? []} onChange={(v) => setSeason(v)} width="w-28" />
            <Picker
              label="Catégorie"
              value={data?.category ?? ""}
              options={(data?.categories ?? []).map((c) => c.name)}
              onChange={(v) => setCategory(v)}
              width="w-48"
            />
            <div className="space-y-1">
              <label className="block text-xs font-medium text-muted-foreground">Compter en</label>
              <div className="flex gap-1">
                <Button size="sm" variant={unit === "models" ? "default" : "outline"} onClick={() => setUnit("models")}>
                  Modèles
                </Button>
                <Button size="sm" variant={unit === "colors" ? "default" : "outline"} onClick={() => setUnit("colors")}>
                  Coloris
                </Button>
              </div>
            </div>
            {!!data?.groups.length && (
              <div className="space-y-1">
                <label className="block text-xs font-medium text-muted-foreground">Ranger par</label>
                <div className="flex gap-1">
                  <Button size="sm" variant={view === "groups" ? "default" : "outline"} onClick={() => setView("groups")}>
                    Regroupements
                  </Button>
                  <Button size="sm" variant={view === "subCategory" ? "default" : "outline"} onClick={() => setView("subCategory")}>
                    Sous-catégories
                  </Button>
                </div>
              </div>
            )}
            <Button variant="outline" onClick={handleExport} disabled={loading || !data?.details.length}>
              <Download className="h-4 w-4 mr-2" />
              Export Excel
            </Button>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Un <b>modèle</b> = une référence, toutes couleurs confondues. Un <b>coloris</b> = une référence dans une couleur.
          </p>
          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        </CardContent>
      </Card>

      {/* 2. Les chiffres clés */}
      {total && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <BigNumber
            icon={<Store className="h-4 w-4" />}
            title="Montrés aux boutiques"
            value={total.shown[unit]}
            unit={unitWord(unit, total.shown[unit])}
            line="dans les catalogues TIO de la saison"
          />
          <BigNumber
            icon={<Factory className="h-4 w-4" />}
            title="Fabriqués"
            value={total.made[unit]}
            unit={unitWord(unit, total.made[unit])}
            line={`soit ${pctTxt(total.madeRate[unit])} de ceux montrés`}
            extra={total.madeOutsideCatalog[unit] ? `+ ${formatNumber(total.madeOutsideCatalog[unit])} fabriqués sans avoir été montrés` : undefined}
          />
          <BigNumber
            icon={<PackageX className="h-4 w-4" />}
            title="Montrés, pas fabriqués"
            value={total.notMadeNeverOrdered[unit] + total.notMadeOrdered[unit]}
            unit={unitWord(unit, total.notMadeNeverOrdered[unit] + total.notMadeOrdered[unit])}
            line={`${formatNumber(total.notMadeNeverOrdered[unit])} jamais commandés · ${formatNumber(total.notMadeOrdered[unit])} commandés quand même`}
            extra={total.notMadeOrderedPieces ? `${formatNumber(total.notMadeOrderedPieces)} pièces commandées n'ont pas été fabriquées` : undefined}
          />
          <BigNumber
            icon={<Package className="h-4 w-4" />}
            title="Pièces"
            value={total.clientPieces}
            unit="commandées par les boutiques"
            line={`${formatNumber(total.factoryPieces)} fabriquées`}
            extra={total.piecesRate != null ? `Les commandes couvrent ${pctTxt(total.piecesRate)} de la fabrication` : undefined}
          />
        </div>
      )}

      {/* 3. Le détail */}
      <Tabs defaultValue="resultats">
        <TabsList>
          <TabsTrigger value="resultats">Résultats</TabsTrigger>
          <TabsTrigger value="classement">Détail et classement{pending ? ` (${pending} à classer)` : ""}</TabsTrigger>
          <TabsTrigger value="regroupements">Regroupements</TabsTrigger>
        </TabsList>

        <TabsContent value="resultats" className="mt-4">
          <Card>
            <CardContent className="pt-6 space-y-3 overflow-x-auto">
              {pending > 0 && (
                <p className="text-sm text-amber-700 dark:text-amber-400">
                  {formatNumber(pending)} coloris ne sont rangés nulle part : les chiffres par regroupement sont incomplets tant qu&apos;ils ne
                  sont pas classés (onglet Détail et classement).
                </p>
              )}
              {!data?.rows.length ? (
                <p className="text-sm text-muted-foreground">{loading ? "Chargement…" : "Rien à afficher pour cette saison et cette catégorie."}</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th className="pt-2 pr-3" colSpan={4} />
                      <th className="pt-2 px-3 text-center border-x border-t rounded-t" colSpan={3}>
                        Montrés mais pas fabriqués
                      </th>
                      <th className="pt-2" colSpan={2} />
                    </tr>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3">{rowTitle}</th>
                      <th className="py-2 pr-3 text-right">Montrés</th>
                      <th className="py-2 pr-3 text-right">Fabriqués</th>
                      <th className="py-2 pr-3 text-right">% fabriqué</th>
                      <th className="py-2 px-3 text-right border-l">Jamais commandés</th>
                      <th className="py-2 px-3 text-right">Commandés</th>
                      <th className="py-2 px-3 text-right border-r">Pièces commandées perdues</th>
                      <th className="py-2 px-3 text-right">Pièces commandées</th>
                      <th className="py-2 text-right">Pièces fabriquées</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...data.rows, ...(data.total ? [data.total] : [])].map((r) => (
                      <tr key={r.group} className={`border-b last:border-0 ${r.group === "TOTAL" ? "font-semibold" : ""}`}>
                        <td className="py-2 pr-3">{r.label}</td>
                        <Num v={r.shown[unit]} />
                        <Num v={r.made[unit]} />
                        <td className="py-2 pr-3 text-right tabular-nums">{pctTxt(r.madeRate[unit])}</td>
                        <td className="py-2 px-3 text-right tabular-nums border-l">{formatNumber(r.notMadeNeverOrdered[unit])}</td>
                        <td className="py-2 px-3 text-right tabular-nums">{formatNumber(r.notMadeOrdered[unit])}</td>
                        <td className="py-2 px-3 text-right tabular-nums border-r">{formatNumber(r.notMadeOrderedPieces)}</td>
                        <td className="py-2 px-3 text-right tabular-nums">{formatNumber(r.clientPieces)}</td>
                        <td className="py-2 text-right tabular-nums">{formatNumber(r.factoryPieces)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground space-y-1">
                <p>
                  <b>Comment lire une ligne</b> — « Rayures : 30 montrés, 15 fabriqués, 50 % » : on a montré 30 {unitWord(unit, 2)} rayés aux
                  boutiques et on en a fait fabriquer 15, soit la moitié.
                </p>
                <p>
                  <b>Montrés mais pas fabriqués</b> = les 15 autres, en deux parts : <b>jamais commandés</b> (aucune boutique n&apos;en a
                  voulu) et <b>commandés</b> (des boutiques en ont commandé, mais la fabrication n&apos;a pas été lancée — sans doute trop peu
                  de pièces). <b>Pièces commandées perdues</b> = les pièces commandées sur ces derniers.
                  {unit === "models" && " En modèles : un modèle compte comme « pas fabriqué » si aucune de ses couleurs ne l'a été."}
                </p>
                <p>
                  <b>Montrés</b> = présents dans un catalogue TIO de collection de la saison, même retirés ensuite.{" "}
                  <b>Fabriqués</b> = montrés et présents dans une commande fournisseur de la saison (écran Import).{" "}
                  <b>Pièces commandées</b> = commandes des boutiques ; <b>pièces fabriquées</b> = commandes à l&apos;usine.
                </p>
                {!!data?.catalogs.length && <p>Catalogues retenus : {data.catalogs.map((c) => c.name).join(" · ")}.</p>}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="classement" className="mt-4">
          {data && <Classement data={data} groupLabel={groupLabel} onSaved={() => setReload((n) => n + 1)} />}
        </TabsContent>

        <TabsContent value="regroupements" className="mt-4">
          {data?.category && <Regroupements key={`${data.category}|${reload}`} data={data} onSaved={() => setReload((n) => n + 1)} />}
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ─── Onglet Classement ─────────────────────────────────────────────────────

function Classement({ data, groupLabel, onSaved }: { data: Data; groupLabel: (k: string) => string; onSaved: () => void }) {
  const [filter, setFilter] = useState("ALL");
  const [status, setStatus] = useState<OfferStatus | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Regroupements proposés : les personnalisés, ou les sous-catégories rencontrées.
  const choices = useMemo(() => {
    const keys = data.mode === "custom" ? data.groups.map((g) => g.key) : [...new Set(data.details.map((d) => d.auto))].sort();
    return [...keys, EXCLUDED];
  }, [data]);
  const filters = ["ALL", ...data.rows.map((r) => r.group), ...(data.details.some((d) => d.group === EXCLUDED) ? [EXCLUDED] : [])];

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.details.filter(
      (d) =>
        (filter === "ALL" || d.group === filter) &&
        (status === "ALL" || offerStatus(d) === status) &&
        (!q || [d.reference, d.label, d.colorLabel, d.colorCode].some((x) => String(x ?? "").toLowerCase().includes(q)))
    );
  }, [data, filter, status, search]);

  const classify = async (keys: string[], tag: string) => {
    if (!keys.length || !data.category) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/analyse-offre", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: data.category, keys, tag: tag === AUTO ? null : tag }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSelected(new Set());
      onSaved();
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

  return (
    <Card>
      <CardContent className="pt-6 space-y-3">
        <p className="text-sm text-muted-foreground">
          Chaque ligne est un coloris. GestLog le range tout seul ({data.mode === "custom" ? "d'après les mots-clés des regroupements" : "d'après sa sous-catégorie TIO"}
          ). Si c&apos;est faux, choisis le bon regroupement : ton choix est gardé. « Hors analyse » retire la ligne des comptes. Rien ne change
          dans les catégories produit.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {filters.map((k) => (
            <Button key={k} size="sm" variant={filter === k ? "default" : "outline"} onClick={() => setFilter(k)}>
              {k === "ALL" ? "Tous" : groupLabel(k)}
            </Button>
          ))}
          <select
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={status}
            onChange={(e) => setStatus(e.target.value as OfferStatus | "ALL")}
            aria-label="État"
          >
            <option value="ALL">Tous les états</option>
            {(Object.keys(OFFER_STATUS_LABEL) as OfferStatus[]).map((k) => (
              <option key={k} value={k}>
                {OFFER_STATUS_LABEL[k]}
              </option>
            ))}
          </select>
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Référence, produit, couleur…" className="w-56 h-9" />
        </div>
        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span>{formatNumber(selected.size)} coloris cochés → ranger dans :</span>
            {choices.map((k) => (
              <Button key={k} size="sm" variant="outline" disabled={saving} onClick={() => classify([...selected], k)}>
                {groupLabel(k)}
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
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={() => setSelected(allVisibleSelected ? new Set() : new Set(visible.map((d) => d.key)))}
                    aria-label="Tout cocher"
                  />
                </th>
                <th className="py-2 pr-3">Produit</th>
                <th className="py-2 pr-3">Couleur</th>
                <th className="py-2 pr-3">Regroupement</th>
                <th className="py-2 pr-3">État</th>
                <th className="py-2 pr-3 text-right">Pièces commandées</th>
                <th className="py-2 text-right">Pièces fabriquées</th>
              </tr>
            </thead>
            <tbody>
              {visible.slice(0, 1000).map((d) => (
                <tr key={d.key} className="border-b last:border-0">
                  <td className="py-2 pr-2">
                    <input type="checkbox" checked={selected.has(d.key)} onChange={() => toggle(d.key)} aria-label={`Cocher ${d.reference ?? d.key}`} />
                  </td>
                  <td className="py-2 pr-3">
                    {d.label ?? d.reference ?? d.key}
                    <div className="text-xs text-muted-foreground">
                      {d.reference}
                      {d.subCategory ? ` · ${d.subCategory}` : ""}
                    </div>
                  </td>
                  <td className="py-2 pr-3">
                    {d.colorLabel ?? "—"}
                    <div className="text-xs text-muted-foreground">{d.colorCode}</div>
                  </td>
                  <td className="py-2 pr-3">
                    <select
                      className="h-8 max-w-56 rounded-md border bg-background px-2 text-sm"
                      value={d.manual ? d.group : AUTO}
                      disabled={saving}
                      onChange={(e) => classify([d.key], e.target.value)}
                    >
                      <option value={AUTO}>Auto : {groupLabel(d.auto)}</option>
                      {choices.map((k) => (
                        <option key={k} value={k}>
                          {groupLabel(k)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2 pr-3">
                    {OFFER_STATUS_LABEL[offerStatus(d)]}
                    {d.removedFromCatalog && <div className="text-xs text-muted-foreground">retiré du catalogue</div>}
                  </td>
                  <Num v={d.clientPieces} />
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
          {!visible.length && <p className="pt-2 text-sm text-muted-foreground">Aucun coloris pour ce filtre.</p>}
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Onglet Regroupements ──────────────────────────────────────────────────

interface EditGroup {
  key?: string;
  label: string;
  keywords: string;
}

function Regroupements({ data, onSaved }: { data: Data; onSaved: () => void }) {
  const [list, setList] = useState<EditGroup[]>(() => data.groups.map((g) => ({ key: g.key, label: g.label, keywords: g.keywords.join(", ") })));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const save = async (groups: EditGroup[]) => {
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch("/api/analyse-offre/regroupements", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: data.category, groups: groups.filter((g) => g.label.trim()) }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      onSaved();
    } catch (e) {
      console.error(e);
      setMessage("L'enregistrement a échoué. Réessaie.");
    } finally {
      setSaving(false);
    }
  };

  const move = (i: number, d: -1 | 1) =>
    setList((cur) => {
      const j = i + d;
      if (j < 0 || j >= cur.length) return cur;
      const next = [...cur];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const update = (i: number, patch: Partial<EditGroup>) => setList((cur) => cur.map((g, k) => (k === i ? { ...g, ...patch } : g)));

  return (
    <Card>
      <CardContent className="pt-6 space-y-4">
        <div className="text-sm text-muted-foreground space-y-1">
          <p>
            Les regroupements de la catégorie <b>{data.category}</b> servent uniquement à cette analyse : ils ne changent pas les catégories
            produit de TIO.
          </p>
          <p>
            {data.mode === "custom"
              ? data.groupsSaved
                ? "Regroupements personnalisés."
                : "Regroupements proposés par défaut pour cette catégorie (pas encore modifiés)."
              : "Aucun regroupement personnalisé : les produits sont rangés par sous-catégorie TIO. Ajoute des regroupements pour ranger autrement (par motif, par coupe…)."}
          </p>
          <p>
            Pour chaque regroupement, donne des <b>mots-clés</b> séparés par des virgules. Un produit va dans le <b>premier</b> regroupement
            dont un mot-clé apparaît dans son nom, sa couleur ou sa sous-catégorie (majuscules et accents ignorés ; « uni » trouve aussi «
            unie », « unis »). Sinon il est « À classer ».
          </p>
        </div>

        <div className="space-y-2">
          {list.map((g, i) => (
            <div key={i} className="flex flex-wrap items-start gap-2 rounded-md border p-2">
              <span className="pt-2 text-xs text-muted-foreground w-5 text-right">{i + 1}.</span>
              <Input value={g.label} onChange={(e) => update(i, { label: e.target.value })} placeholder="Nom (ex. Rayures)" className="w-44 h-9" />
              <textarea
                value={g.keywords}
                onChange={(e) => update(i, { keywords: e.target.value })}
                placeholder="Mots-clés : rayure, rayé, stripe"
                rows={2}
                className="min-w-64 flex-1 rounded-md border bg-background px-2 py-1 text-sm"
              />
              <div className="flex gap-1">
                <Button size="icon" variant="ghost" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Monter">
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="ghost" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label="Descendre">
                  <ArrowDown className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="ghost" onClick={() => setList((cur) => cur.filter((_, k) => k !== i))} aria-label="Supprimer">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setList((cur) => [...cur, { label: "", keywords: "" }])}>
            <Plus className="h-4 w-4 mr-2" />
            Ajouter un regroupement
          </Button>
          <Button onClick={() => save(list)} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Enregistrer
          </Button>
          {data.groupsSaved && (
            <Button variant="ghost" onClick={() => save([])} disabled={saving}>
              Revenir au rangement par défaut
            </Button>
          )}
        </div>
        {message && <p className="text-sm text-red-600">{message}</p>}
      </CardContent>
    </Card>
  );
}

// ─── Petits composants ─────────────────────────────────────────────────────

function Picker({ label, value, options, onChange, width }: { label: string; value: string; options: string[]; onChange: (v: string) => void; width: string }) {
  return (
    <div className="space-y-1">
      <label className="block text-xs font-medium text-muted-foreground">{label}</label>
      <Select value={value} onValueChange={(v) => onChange(String(v || ""))}>
        <SelectTrigger className={`${width} h-9`}>
          <span className="truncate text-sm">{value || "…"}</span>
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o} value={o}>
              {o}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function BigNumber({ icon, title, value, unit, line, extra }: { icon: React.ReactNode; title: string; value: number; unit: string; line: string; extra?: string }) {
  return (
    <Card>
      <CardContent className="pt-5 space-y-1">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {icon}
          {title}
        </div>
        <div className="text-2xl font-semibold tabular-nums">
          {formatNumber(value)} <span className="text-base font-normal text-muted-foreground">{unit}</span>
        </div>
        <div className="text-sm text-muted-foreground">{line}</div>
        {extra && <div className="text-xs text-muted-foreground">{extra}</div>}
      </CardContent>
    </Card>
  );
}

function Num({ v }: { v: number }) {
  return <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(v)}</td>;
}

