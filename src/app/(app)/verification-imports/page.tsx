"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSeason, formatSeasonLabel } from "@/lib/season-context";
import { Topbar } from "@/components/layout/topbar";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  AlertTriangle, ChevronDown, ChevronRight, Download, FileCheck2, Info, Loader2, RefreshCw,
  Search, Upload, X,
} from "lucide-react";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { STATUS_LABEL, type CompareLine, type LineStatus } from "@/lib/verification-imports/compare";

type Kind = "client" | "supplier";

interface ImportRow {
  id: string;
  fileName: string;
  importedAt: string;
  rowCount: number;
  errors: string[];
}
interface OrderRow {
  id: string;
  orderNumber: string;
  partyCode: string;
  partyName: string;
  tioOrderNumber: string | null;
  status: string;
  amount: number | null;
  lines: number;
  pieces: number;
  cancelled: number;
  importLogId: string | null;
  importFile: string | null;
  updatedAt: string;
}
interface LineRow {
  reference: string;
  label: string | null;
  color: string;
  colorLabel: string | null;
  sizeScale: string[];
  sizes: Record<string, number>;
  total: number;
  amount: number | null;
  cancelled: number;
}
interface CompareData {
  fileName: string;
  lines: CompareLine[];
  counts: Record<LineStatus, number>;
  orders: { inFile: number; missing: number; otherSeason: { orderNumber: string; season: string }[] };
  pieces: { file: number; db: number };
}

const KIND_LABEL: Record<Kind, { tab: string; party: string; ref: string }> = {
  client: { tab: "Commandes clients Texas", party: "Client", ref: "Réf. TIO" },
  supplier: { tab: "Commandes fournisseurs", party: "Fournisseur", ref: "Saison fichier" },
};

const STATUS_STYLE: Record<LineStatus, string> = {
  OK: "border-emerald-300 text-emerald-700",
  ECART: "border-amber-300 text-amber-700",
  ABSENTE_GESTLOG: "border-red-300 text-red-700",
  COMMANDE_ABSENTE: "border-red-300 text-red-700",
  PRODUIT_INTROUVABLE: "border-red-300 text-red-700",
  EN_TROP_GESTLOG: "border-violet-300 text-violet-700",
};
const PROBLEMS: LineStatus[] = [
  "COMMANDE_ABSENTE", "PRODUIT_INTROUVABLE", "ABSENTE_GESTLOG", "ECART", "EN_TROP_GESTLOG",
];

const fmtDate = (d: string) =>
  new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const fmtEur = (n: number | null) =>
  n == null ? "—" : n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const fmtSizes = (q: Record<string, number>) =>
  Object.entries(q).filter(([, v]) => v > 0).map(([k, v]) => `${k}:${v}`).join(" ");

export default function VerificationImportsPage() {
  const { activeSeason } = useSeason();
  const [kind, setKind] = useState<Kind>("client");
  const [imports, setImports] = useState<ImportRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [importFilter, setImportFilter] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [lines, setLines] = useState<Record<string, LineRow[]>>({});

  const [cmp, setCmp] = useState<CompareData | null>(null);
  const [comparing, setComparing] = useState(false);
  const [showOk, setShowOk] = useState(false);
  const [cmpStatus, setCmpStatus] = useState<LineStatus | "">("");
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    setOpen(null);
    setLines({});
    if (!activeSeason) {
      setImports([]);
      setOrders([]);
      return;
    }
    setLoading(true);
    fetch(`/api/verification-imports?seasonId=${activeSeason.id}&kind=${kind}`)
      .then((r) => r.json())
      .then((d) => {
        setImports(d.data?.imports || []);
        setOrders(d.data?.orders || []);
      })
      .catch(() => toast.error("Chargement impossible"))
      .finally(() => setLoading(false));
  }, [activeSeason, kind]);

  useEffect(() => {
    load();
    setImportFilter("");
    setCmp(null);
  }, [load]);

  const toggle = (o: OrderRow) => {
    if (open === o.id) return setOpen(null);
    setOpen(o.id);
    if (lines[o.id] || !activeSeason) return;
    fetch(`/api/verification-imports?seasonId=${activeSeason.id}&kind=${kind}&orderId=${o.id}`)
      .then((r) => r.json())
      .then((d) => setLines((prev) => ({ ...prev, [o.id]: d.data || [] })))
      .catch(() => toast.error("Lignes illisibles"));
  };

  const q = search.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      orders.filter(
        (o) =>
          (!importFilter || o.importLogId === importFilter) &&
          (!q ||
            o.orderNumber.toLowerCase().includes(q) ||
            o.partyCode.toLowerCase().includes(q) ||
            o.partyName.toLowerCase().includes(q) ||
            (o.tioOrderNumber || "").toLowerCase().includes(q))
      ),
    [orders, importFilter, q]
  );
  const totals = useMemo(
    () => ({
      orders: filtered.length,
      parties: new Set(filtered.map((o) => o.partyCode)).size,
      lines: filtered.reduce((s, o) => s + o.lines, 0),
      pieces: filtered.reduce((s, o) => s + o.pieces, 0),
      amount: filtered.reduce((s, o) => s + (o.amount || 0), 0),
    }),
    [filtered]
  );
  const selectedImport = imports.find((i) => i.id === importFilter);
  const L = KIND_LABEL[kind];

  const exportOrders = () => {
    const ws = XLSX.utils.json_to_sheet(
      filtered.map((o) => ({
        "N° commande": o.orderNumber,
        [`Code ${L.party.toLowerCase()}`]: o.partyCode,
        [L.party]: o.partyName,
        [L.ref]: o.tioOrderNumber || "",
        Statut: o.status,
        Lignes: o.lines,
        Pièces: o.pieces,
        ...(kind === "client" ? { "Pièces soldées": o.cancelled, "Montant net": o.amount ?? "" } : {}),
        "Fichier d'import": o.importFile || "",
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Commandes");
    XLSX.writeFile(wb, `verification_${kind === "client" ? "clients" : "fournisseurs"}_${activeSeason?.name || ""}.xlsx`);
  };

  const runCompare = async (file: File) => {
    if (!activeSeason) return;
    setComparing(true);
    setCmp(null);
    setCmpStatus("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("seasonId", activeSeason.id);
      fd.append("kind", kind);
      const res = await fetch("/api/verification-imports", { method: "POST", body: fd });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Comparaison impossible");
      setCmp(d.data);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Comparaison impossible");
    } finally {
      setComparing(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const cmpLines = useMemo(
    () =>
      (cmp?.lines || []).filter(
        (l) => (cmpStatus ? l.status === cmpStatus : showOk || l.status !== "OK") &&
          (!q || l.orderNumber.toLowerCase().includes(q) || l.reference.toLowerCase().includes(q) ||
            l.partyCode.toLowerCase().includes(q))
      ),
    [cmp, showOk, cmpStatus, q]
  );
  const problems = cmp ? PROBLEMS.reduce((s, k) => s + cmp.counts[k], 0) : 0;

  const exportCompare = () => {
    if (!cmp) return;
    const ws = XLSX.utils.json_to_sheet(
      cmp.lines.map((l) => ({
        Résultat: STATUS_LABEL[l.status],
        "N° commande": l.orderNumber,
        [L.party]: l.partyCode,
        Référence: l.reference,
        Couleur: l.color,
        "Libellé couleur": l.colorLabel,
        "Qté fichier": l.fileTotal,
        "Qté GestLog": l.dbTotal,
        "Tailles fichier": fmtSizes(l.fileSizes),
        "Tailles GestLog": fmtSizes(l.dbSizes),
        "Écart (fichier → GestLog)": l.diff,
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Comparaison");
    XLSX.writeFile(wb, `comparaison_${cmp.fileName.replace(/\.[^.]+$/, "")}.xlsx`);
  };

  return (
    <div>
      <Topbar title="Vérification imports Texas" />
      <div className="p-4 sm:p-6 lg:p-8 space-y-6">
        <PageHeader
          title="Vérification des imports Texas"
          description="Ce que GestLog contient après l'import des commandes Texas, commande par commande, et la comparaison avec un fichier Texas."
          action={
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-2">
                <RefreshCw className="h-4 w-4" />
                Rafraîchir
              </Button>
              {filtered.length > 0 && (
                <Button variant="outline" size="sm" onClick={exportOrders} className="gap-2">
                  <Download className="h-4 w-4" />
                  Exporter Excel
                </Button>
              )}
            </div>
          }
        />

        <div className="flex flex-wrap gap-2">
          {(["client", "supplier"] as Kind[]).map((k) => (
            <Button key={k} size="sm" variant={kind === k ? "default" : "outline"} onClick={() => setKind(k)}>
              {KIND_LABEL[k].tab}
            </Button>
          ))}
        </div>

        {!activeSeason ? (
          <Card className="border-dashed">
            <CardContent className="py-16 text-center text-sm text-muted-foreground">
              Sélectionne une saison.
            </CardContent>
          </Card>
        ) : (
          <>
            {/* ── Comparaison avec un fichier ─────────────────────────────── */}
            <Card>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2 text-sm">
                    <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                    <span>
                      <strong>Comparer avec un fichier Texas</strong> : dépose l&apos;export{" "}
                      {kind === "client" ? "« commande client »" : "« commande fournisseur »"} pour voir ce
                      qui manque ou diffère dans GestLog ({formatSeasonLabel(activeSeason)}). Rien n&apos;est
                      modifié.
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && runCompare(e.target.files[0])}
                    />
                    <Button size="sm" onClick={() => fileRef.current?.click()} disabled={comparing} className="gap-2">
                      {comparing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                      Choisir le fichier
                    </Button>
                    {cmp && (
                      <>
                        <Button size="sm" variant="outline" onClick={exportCompare} className="gap-2">
                          <Download className="h-4 w-4" />
                          Rapport Excel
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setCmp(null)} aria-label="Fermer la comparaison">
                          <X className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {cmp && (
                  <>
                    <div className={`rounded-lg border p-3 text-sm ${problems ? "border-amber-300 bg-amber-50" : "border-emerald-300 bg-emerald-50"}`}>
                      <strong>{cmp.fileName}</strong> : {cmp.orders.inFile} commande(s), {cmp.pieces.file} pièces dans le
                      fichier, {cmp.pieces.db} dans GestLog pour ces commandes.{" "}
                      {problems ? (
                        <strong className="text-amber-800">{problems} ligne(s) à regarder.</strong>
                      ) : (
                        <strong className="text-emerald-800">Tout est conforme.</strong>
                      )}
                      {cmp.orders.otherSeason.length > 0 && (
                        <div className="mt-1 text-red-700">
                          Commandes présentes dans une autre saison :{" "}
                          {cmp.orders.otherSeason.map((o) => `${o.orderNumber} (${o.season})`).join(", ")}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(["OK", ...PROBLEMS] as LineStatus[]).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setCmpStatus(cmpStatus === s ? "" : s)}
                          className={`rounded-md border px-2.5 py-1 text-xs ${STATUS_STYLE[s]} ${cmpStatus === s ? "ring-2 ring-offset-1" : ""} ${cmp.counts[s] ? "" : "opacity-40"}`}
                        >
                          {STATUS_LABEL[s]} : <strong>{cmp.counts[s]}</strong>
                        </button>
                      ))}
                      {!cmpStatus && (
                        <label className="ml-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                          <input type="checkbox" checked={showOk} onChange={(e) => setShowOk(e.target.checked)} />
                          Afficher aussi les lignes conformes
                        </label>
                      )}
                    </div>
                    {cmpLines.length === 0 ? (
                      <p className="py-4 text-center text-sm text-muted-foreground">Aucune ligne à afficher.</p>
                    ) : (
                      <div className="max-h-[480px] overflow-auto rounded-md border">
                        <table className="w-full text-sm">
                          <thead className="sticky top-0 border-b bg-muted text-left text-xs uppercase text-muted-foreground">
                            <tr>
                              <th className="px-3 py-2 font-medium">Résultat</th>
                              <th className="px-3 py-2 font-medium">N° commande</th>
                              <th className="px-3 py-2 font-medium">{L.party}</th>
                              <th className="px-3 py-2 font-medium">Référence</th>
                              <th className="px-3 py-2 font-medium">Couleur</th>
                              <th className="px-3 py-2 text-right font-medium">Fichier</th>
                              <th className="px-3 py-2 text-right font-medium">GestLog</th>
                              <th className="px-3 py-2 font-medium">Détail</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y">
                            {cmpLines.slice(0, 1000).map((l, i) => (
                              <tr key={`${l.orderNumber}-${l.reference}-${l.color}-${i}`}>
                                <td className="px-3 py-2">
                                  <Badge variant="outline" className={STATUS_STYLE[l.status]}>
                                    {STATUS_LABEL[l.status]}
                                  </Badge>
                                </td>
                                <td className="px-3 py-2 font-medium">{l.orderNumber}</td>
                                <td className="px-3 py-2 text-xs">{l.partyCode}</td>
                                <td className="px-3 py-2 font-mono text-xs">{l.reference}</td>
                                <td className="px-3 py-2">
                                  {l.color}
                                  {l.colorLabel && <span className="ml-1 text-xs text-muted-foreground">({l.colorLabel})</span>}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums">{l.fileTotal || "—"}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{l.dbTotal || "—"}</td>
                                <td className="px-3 py-2 text-xs text-muted-foreground">
                                  {l.diff || (l.status === "OK" ? fmtSizes(l.dbSizes) : fmtSizes(l.status === "EN_TROP_GESTLOG" ? l.dbSizes : l.fileSizes))}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {cmpLines.length > 1000 && (
                          <p className="py-2 text-center text-xs text-muted-foreground">
                            1 000 premières lignes affichées : le rapport Excel contient tout.
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </CardContent>
            </Card>

            {/* ── Contenu de GestLog ─────────────────────────────────────── */}
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={importFilter}
                onChange={(e) => setImportFilter(e.target.value)}
                className="h-9 max-w-md rounded-md border bg-background px-2 text-sm"
                aria-label="Filtrer par import"
              >
                <option value="">Toutes les commandes de la saison</option>
                {imports.map((i) => (
                  <option key={i.id} value={i.id}>
                    {fmtDate(i.importedAt)} · {i.fileName}
                    {i.errors.length ? ` · ${i.errors.length} erreur(s)` : ""}
                  </option>
                ))}
              </select>
              <div className="relative w-full max-w-xs">
                <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`N° commande, ${L.party.toLowerCase()}, référence…`}
                  className="h-9 pl-9 text-sm"
                />
              </div>
            </div>

            {selectedImport && (
              <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                <div className="flex items-start gap-2">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                  <span>
                    Import du <strong>{fmtDate(selectedImport.importedAt)}</strong> ({selectedImport.fileName}) :{" "}
                    {selectedImport.rowCount} ligne(s) importée(s). Ne sont listées ici que les commandes dont il est le
                    dernier import (une commande réimportée ensuite apparaît sous l&apos;import le plus récent).
                  </span>
                </div>
                {selectedImport.errors.length > 0 && (
                  <div className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2">
                    <div className="mb-1 flex items-center gap-1.5 font-medium text-amber-800">
                      <AlertTriangle className="h-4 w-4" />
                      Messages de l&apos;import ({selectedImport.errors.length}) : ces lignes n&apos;ont pas été importées
                    </div>
                    <ul className="max-h-40 list-disc overflow-auto pl-6 text-xs text-amber-900">
                      {selectedImport.errors.map((e, i) => (
                        <li key={i}>{e}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <div className={`grid gap-4 ${kind === "client" ? "sm:grid-cols-5" : "sm:grid-cols-4"}`}>
              {[
                ["Commandes", totals.orders],
                [kind === "client" ? "Clients" : "Fournisseurs", totals.parties],
                ["Lignes produit", totals.lines],
                ["Pièces", totals.pieces.toLocaleString("fr-FR")],
                ...(kind === "client" ? [["Montant net", fmtEur(totals.amount)]] : []),
              ].map(([label, value]) => (
                <Card key={label as string}>
                  <CardContent>
                    <div className="text-2xl font-bold">{value}</div>
                    <p className="text-sm text-muted-foreground">{label}</p>
                  </CardContent>
                </Card>
              ))}
            </div>

            <Card>
              <CardContent className="p-0">
                {loading ? (
                  <p className="py-12 text-center text-sm text-muted-foreground animate-pulse">Chargement…</p>
                ) : filtered.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted-foreground">
                    {orders.length === 0
                      ? `Aucune ${kind === "client" ? "commande client Texas" : "commande fournisseur"} dans ${formatSeasonLabel(activeSeason)}.`
                      : "Aucune commande pour ce filtre."}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                        <tr>
                          <th className="w-8 px-2 py-2.5" />
                          <th className="px-3 py-2.5 font-medium">N° commande</th>
                          <th className="px-3 py-2.5 font-medium">{L.party}</th>
                          <th className="px-3 py-2.5 font-medium">{L.ref}</th>
                          <th className="px-3 py-2.5 font-medium">Statut</th>
                          <th className="px-3 py-2.5 text-right font-medium">Lignes</th>
                          <th className="px-3 py-2.5 text-right font-medium">Pièces</th>
                          {kind === "client" && <th className="px-3 py-2.5 text-right font-medium">Montant net</th>}
                          <th className="px-3 py-2.5 font-medium">Dernier import</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {filtered.map((o) => (
                          <Fragment key={o.id}>
                            <tr className="cursor-pointer hover:bg-muted/20" onClick={() => toggle(o)}>
                              <td className="px-2 py-2.5 text-muted-foreground">
                                {open === o.id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                              </td>
                              <td className="px-3 py-2.5 font-medium">{o.orderNumber}</td>
                              <td className="px-3 py-2.5">
                                {o.partyCode}
                                {o.partyName && <span className="ml-1 text-xs text-muted-foreground">{o.partyName}</span>}
                              </td>
                              <td className="px-3 py-2.5 text-xs">{o.tioOrderNumber || "—"}</td>
                              <td className="px-3 py-2.5 text-xs">{o.status}</td>
                              <td className="px-3 py-2.5 text-right tabular-nums">{o.lines}</td>
                              <td className="px-3 py-2.5 text-right font-medium tabular-nums">
                                {o.pieces}
                                {o.cancelled > 0 && (
                                  <span className="ml-1 text-xs text-muted-foreground">(dont {o.cancelled} soldées)</span>
                                )}
                              </td>
                              {kind === "client" && <td className="px-3 py-2.5 text-right tabular-nums">{fmtEur(o.amount)}</td>}
                              <td className="px-3 py-2.5 text-xs text-muted-foreground">{o.importFile || "—"}</td>
                            </tr>
                            {open === o.id && (
                              <tr>
                                <td colSpan={kind === "client" ? 9 : 8} className="bg-muted/20 px-4 py-3">
                                  <OrderLines rows={lines[o.id]} kind={kind} />
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}

function OrderLines({ rows, kind }: { rows: LineRow[] | undefined; kind: Kind }) {
  if (!rows) return <p className="text-xs text-muted-foreground animate-pulse">Chargement des lignes…</p>;
  if (rows.length === 0) return <p className="text-xs text-muted-foreground">Aucune ligne dans GestLog.</p>;
  return (
    <table className="w-full text-xs">
      <thead className="text-left text-muted-foreground">
        <tr>
          <th className="py-1 pr-3 font-medium">Référence</th>
          <th className="py-1 pr-3 font-medium">Couleur</th>
          <th className="py-1 pr-3 font-medium">Quantités par taille</th>
          <th className="py-1 pr-3 text-right font-medium">Total</th>
          {kind === "client" && <th className="py-1 text-right font-medium">Montant</th>}
        </tr>
      </thead>
      <tbody className="divide-y">
        {rows.map((r) => {
          const extra = Object.keys(r.sizes).filter((s) => !r.sizeScale.includes(s));
          return (
            <tr key={`${r.reference}-${r.color}`}>
              <td className="py-1.5 pr-3">
                <span className="font-mono">{r.reference}</span>
                {r.label && <span className="ml-2 text-muted-foreground">{r.label}</span>}
              </td>
              <td className="py-1.5 pr-3">
                {r.color}
                {r.colorLabel && <span className="ml-1 text-muted-foreground">({r.colorLabel})</span>}
              </td>
              <td className="py-1.5 pr-3">
                <div className="flex flex-wrap gap-1">
                  {[...r.sizeScale, ...extra].map((s) => (
                    <span
                      key={s}
                      className={`rounded border px-1.5 py-0.5 tabular-nums ${r.sizes[s] ? "bg-background font-medium" : "text-muted-foreground/50"}`}
                    >
                      {s} {r.sizes[s] || 0}
                    </span>
                  ))}
                </div>
              </td>
              <td className="py-1.5 pr-3 text-right font-medium tabular-nums">
                {r.total}
                {r.cancelled > 0 && <span className="ml-1 font-normal text-muted-foreground">(−{r.cancelled} soldées)</span>}
              </td>
              {kind === "client" && <td className="py-1.5 text-right tabular-nums">{fmtEur(r.amount)}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
