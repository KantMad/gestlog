"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { AlertTriangle, Download, FileSpreadsheet, Upload, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { fileStamp } from "@/lib/file-stamp";
import {
  collectionHeaders,
  findHeaderRow,
  checkCollectionSheet,
  collectionBrand,
  isCollectionSheet,
  parseCollection,
  seasonFromFileName,
  type CollectionProduct,
} from "@/lib/texas-creation/collection";
import {
  deduceAll,
  tarifsOf,
  worst,
  type Field,
  type LineOverrides,
  type Status,
  type TexasLine,
} from "@/lib/texas-creation/deduction";
import { isRealSeason, norm } from "@/lib/texas-creation/referentiels";
import { struckCells } from "@/lib/texas-creation/strike";
import { buildDescriptionRows, buildProductRows } from "@/lib/texas-creation/trames";
import { LineEditor } from "./line-editor";
import { TarifsCard } from "./tarifs-card";
import { ProblemsCard } from "./problems-card";
import { ControleCard } from "./controle-card";
import { CoherenceCard } from "./coherence-card";
import { CorrespondanceDialog, type CorrespondanceKind } from "./correspondance-dialog";
import type { ControleFinding } from "@/lib/texas-creation/controle";
import { anomalySheets, explainProblems } from "@/lib/texas-creation/problems";
import { clearTravail, loadTravail, saveTravail } from "@/lib/texas-creation/travail";
import { depositLabel, sheetRows, STATUS_LABEL, STATUS_STYLE, StatusDot, type TexasContextResponse } from "./shared";

type Filter = "all" | Status | "selected";

/** Sheet déposée, gardée d'une visite à l'autre. */
interface SavedFile {
  /** Date du dépôt (ms) : relie les corrections au fichier sur lequel elles ont été faites. */
  at: number;
  name: string;
  data: ArrayBuffer;
}
interface SavedInput {
  at: number;
  sheet: string;
  season: string;
  collection: string;
  brand: string;
  overrides: Record<string, LineOverrides>;
  toggles: Record<string, boolean>;
  filter: Filter;
}

/** Styles + fichiers bruts : nécessaires pour repérer les couleurs barrées. */
const readCollection = (data: ArrayBuffer) => XLSX.read(data, { cellStyles: true, bookFiles: true });
const usableSheets = (wb: XLSX.WorkBook) => wb.SheetNames.filter((n) => isCollectionSheet(sheetRows(wb, n)));

function download(rows: string[][], sheetName: string, fileName: string) {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = rows[0].map((h) => ({ wch: Math.min(40, Math.max(8, h.length + 2)) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, fileName);
}

function Cell({ f, children, className }: { f: Field | Field[]; children: React.ReactNode; className?: string }) {
  const fs = Array.isArray(f) ? f : [f];
  const s = worst(...fs.map((x) => x.status));
  const notes = fs.map((x) => x.note).filter(Boolean).join(" · ");
  return (
    <TableCell className={cn("whitespace-nowrap text-sm", STATUS_STYLE[s], className)} title={notes || undefined}>
      {children}
    </TableCell>
  );
}

export function CreationTab({
  ctx,
  reload,
  userId,
}: {
  ctx: TexasContextResponse;
  reload: () => Promise<void>;
  userId: string;
}) {
  // Date de dépôt de la sheet (0 = aucune) ; `restoring` : reprise du travail en cours.
  const [depositedAt, setDepositedAt] = useState(0);
  const [restoring, setRestoring] = useState(true);
  const [fileName, setFileName] = useState("");
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheets, setSheets] = useState<string[]>([]);
  const [sheet, setSheet] = useState("");
  const [products, setProducts] = useState<CollectionProduct[]>([]);
  // Produits dont toutes les couleurs sont barrées dans la sheet : supprimés, jamais importés.
  const [removed, setRemoved] = useState<CollectionProduct[]>([]);
  const [headers, setHeaders] = useState<{ label: string; key: string }[]>([]);
  const [season, setSeason] = useState("");
  // Collection (W27) : = saison pour MCS ; TDH est rangé en saison « TDH » dans Texas, avec la
  // collection en « Libellé 2 » et en code marque (relevé sur l'export Texas TDH).
  const [collection, setCollection] = useState("");
  const [brand, setBrand] = useState("000");
  const [overrides, setOverrides] = useState<Record<string, LineOverrides>>({});
  const [toggles, setToggles] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<string | null>(null);
  // Remarques du contrôle Texas sur le produit ouvert depuis la carte de contrôle.
  const [editNotes, setEditNotes] = useState<ControleFinding[]>([]);
  const [fixing, setFixing] = useState<{ kind: CorrespondanceKind; key: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const struckRefs = useMemo(() => removed.map((p) => p.reference), [removed]);
  const lines = useMemo(() => deduceAll(products, ctx, overrides), [products, ctx, overrides]);
  const tarifs = useMemo(() => tarifsOf(ctx), [ctx]);
  // En-tête brut et marque de la sheet : format des lignes Texas à coller dedans.
  const sheetHead = useMemo(() => {
    const rows = workbook && sheet ? sheetRows(workbook, sheet) : [];
    return { header: rows[findHeaderRow(rows)] ?? [], brand: collectionBrand(rows) };
  }, [workbook, sheet]);
  const isSelected = (l: TexasLine) =>
    l.status !== "missing" && (toggles[l.key] ?? l.existsIn.length === 0);
  const chosen = lines.filter(isSelected);
  // Compositions de la sheet absentes de Texas (hors « ? ») : à créer dans Texas.
  const compoToCreate = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const l of lines) {
      const t = l.source.composition.trim();
      if (l.fields.composition.status !== "missing" || !t || /^\?+$/.test(t)) continue;
      m.set(t, [...(m.get(t) ?? []), l.fields.code.value]);
    }
    return [...m.entries()];
  }, [lines]);

  const downloadCompoToCreate = () =>
    download(
      [["Composition à créer dans Texas", "Références concernées"], ...compoToCreate.map(([t, refs]) => [t, refs.join(", ")])],
      "Compositions",
      `compositions_a_creer_${season.trim().toUpperCase() || "saison"}_${fileStamp()}.xlsx`
    );
  const problems = useMemo(() => explainProblems(lines), [lines]);
  const downloadAnomalies = () => {
    const wb = XLSX.utils.book_new();
    for (const { name, rows } of anomalySheets(lines, problems)) {
      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws["!cols"] = rows[0].map((h) => ({ wch: ["Anomalies", "Ce que ça veut dire", "À faire"].includes(h) ? 60 : Math.max(12, h.length + 2) }));
      ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: rows[0].length - 1 } }) };
      XLSX.utils.book_append_sheet(wb, ws, name);
    }
    const base = fileName.replace(/\.xlsx?$/i, "").replace(/[^\p{L}\p{N}]+/gu, "_").slice(0, 40);
    XLSX.writeFile(wb, `anomalies_texas_${base || season.trim().toUpperCase() || "collection"}_${fileStamp()}.xlsx`);
  };
  const counts = { ok: 0, guess: 0, missing: 0 };
  for (const l of lines) counts[l.status]++;
  const visible = lines.filter((l) =>
    filter === "all" ? true : filter === "selected" ? isSelected(l) : l.status === filter
  );
  const editLine = lines.find((l) => l.key === editing);
  // Case « tout cocher » : agit sur les lignes affichées (filtre en cours) qui peuvent être
  // générées — les rouges restent décochées.
  const selectable = visible.filter((l) => l.status !== "missing");
  const selectedCount = selectable.filter(isSelected).length;
  const allSelected = selectable.length > 0 && selectedCount === selectable.length;
  const setAll = (on: boolean) =>
    setToggles((t) => ({ ...t, ...Object.fromEntries(selectable.map((l) => [l.key, on])) }));

  const tplP = ctx.templates.PRODUITS;
  const tplD = ctx.templates.DESCRIPTIONS;
  const missingSetup = [
    !tplP && "la trame produits (ExpPFTar)",
    !tplD && "la trame descriptions (ExpPFComplements)",
    !ctx.summary.lists.COLORIS && "la liste des couleurs",
    !ctx.summary.lists.GTAILLE && "les gammes de tailles",
    !ctx.summary.lists.COMPOSIT && "les compositions",
  ].filter(Boolean) as string[];

  const reset = () => {
    void clearTravail(userId);
    setDepositedAt(0);
    setFileName("");
    setWorkbook(null);
    setSheets([]);
    setSheet("");
    setProducts([]);
    setRemoved([]);
    setHeaders([]);
    setOverrides({});
    setToggles({});
    if (inputRef.current) inputRef.current.value = "";
  };

  const loadSheet = (wb: XLSX.WorkBook, name: string, coll = collection) => {
    setSheet(name);
    const rows = sheetRows(wb, name);
    const all = parseCollection(rows, struckCells(wb, name));
    setProducts(all.filter((p) => !p.removed));
    setRemoved(all.filter((p) => p.removed));
    setHeaders(collectionHeaders(rows));
    // Saison et marque Texas déduites de la sheet (comme dans les exports Texas) :
    //  - MCS : saison = collection (W27), marque MCS ;
    //  - TDH : saison « TDH », marque = code de la collection (W27 « Hiver 27 »).
    const marques = ctx.lists.MARQUE ?? [];
    if (collectionBrand(rows) === "TDH") {
      setSeason("TDH");
      const m = marques.find((x) => x.code === coll) ?? marques.find((x) => ["territoire d homme", "tdh"].includes(norm(x.label)));
      if (m) setBrand(m.code);
    } else {
      if (coll) setSeason(coll);
      const m = marques.find((x) => norm(x.label) === "mcs");
      if (m) setBrand(m.code);
    }
    setOverrides({});
    setToggles({});
  };

  const handleFile = async (f: File) => {
    try {
      const data = await f.arrayBuffer();
      const wb = readCollection(data);
      const usable = usableSheets(wb);
      if (usable.length === 0) {
        // Une seule structure acceptée : on dit ce qui manque à la feuille la plus proche.
        const closest = wb.SheetNames.map((n) => ({ n, c: checkCollectionSheet(sheetRows(wb, n)) }))
          .filter((x) => x.c)
          .sort((a, b) => a.c!.missing.length - b.c!.missing.length)[0];
        toast.error("Structure de tableau non conforme", {
          duration: 15000,
          description: closest
            ? `Feuille « ${closest.n} » : colonne(s) manquante(s) ou mal nommée(s) — ${closest.c!.missing.map((m) => `« ${m} »`).join(", ")}.`
            : "Aucune feuille avec la colonne « Références MCS » (ou « Références TDH »).",
        });
        return;
      }
      setFileName(f.name);
      setWorkbook(wb);
      setSheets(usable);
      const coll = seasonFromFileName(f.name) || collection;
      setCollection(coll);
      // La feuille principale est celle qui porte les descriptions (la feuille « Marketing »
      // reprend la même collection sans elles) : on prend celle qui a le plus de références.
      const best = usable
        .map((n) => {
          const ps = parseCollection(sheetRows(wb, n));
          return { n, d: ps.filter((p) => p.descriptionFr || p.descriptionEn).length, c: ps.length };
        })
        .sort((a, b) => b.d - a.d || b.c - a.c)[0].n;
      loadSheet(wb, best, coll);
      const at = Date.now();
      setDepositedAt(at);
      void saveTravail(userId, "fichier", { at, name: f.name, data } satisfies SavedFile);
    } catch {
      toast.error("Impossible de lire le fichier");
    }
  };

  // Retour sur l'écran : on reprend la sheet, les réglages et les corrections.
  const restore = async (isCurrent: () => boolean) => {
    try {
      const [file, input] = await Promise.all([
        loadTravail<SavedFile>(userId, "fichier"),
        loadTravail<SavedInput>(userId, "saisie"),
      ]);
      if (!file || !isCurrent()) return;
      const wb = readCollection(file.data);
      const usable = usableSheets(wb);
      const saved = input?.at === file.at && usable.includes(input.sheet) ? input : null;
      const name = saved?.sheet ?? usable[0];
      if (!name) return;
      const coll = saved?.collection ?? seasonFromFileName(file.name);
      setFileName(file.name);
      setWorkbook(wb);
      setSheets(usable);
      setCollection(coll);
      loadSheet(wb, name, coll);
      if (saved) {
        setSeason(saved.season);
        setBrand(saved.brand);
        setOverrides(saved.overrides);
        setToggles(saved.toggles);
        setFilter(saved.filter);
      }
      setDepositedAt(file.at);
    } catch {
      // Travail illisible (ancienne version…) : on repart d'un écran vide.
    } finally {
      if (isCurrent()) setRestoring(false);
    }
  };
  const restoreRef = useRef(restore);
  useEffect(() => {
    let current = true;
    void restoreRef.current(() => current);
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    if (!depositedAt) return;
    const input: SavedInput = { at: depositedAt, sheet, season, collection, brand, overrides, toggles, filter };
    void saveTravail(userId, "saisie", input);
  }, [userId, depositedAt, sheet, season, collection, brand, overrides, toggles, filter]);

  const generate = () => {
    if (!tplP || !tplD) return;
    const s = season.trim().toUpperCase();
    if (!/^[A-Z0-9]{3}$/.test(s)) {
      toast.error("Saison Texas invalide", { description: "3 caractères, ex. W27 ou S28." });
      return;
    }
    // Saison réelle (W27) → libellé 2 = saison ; saison de marque (TDH) → la collection.
    const c = isRealSeason(s) ? s : collection.trim().toUpperCase() || s;
    const stamp = fileStamp();
    download(buildProductRows(chosen, tplP, s, brand, c), tplP.sheetName, `texas_produits_${s}_${stamp}.xlsx`);
    const desc = buildDescriptionRows(chosen, tplD, s, c);
    if (desc.length > 1) download(desc, tplD.sheetName, `texas_descriptions_${s}_${stamp}.xlsx`);
    toast.success(`${chosen.length} produit(s) générés`, {
      description: desc.length > 1 ? `${desc.length - 1} lignes de description` : "aucune description dans la sheet",
    });
  };

  return (
    <div className="space-y-6">
      {missingSetup.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/50">
          <CardContent className="flex items-start gap-2 text-sm text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Il manque {missingSetup.join(", ")}. Dépose-les dans l&apos;onglet « Référentiels Texas »
              avant de générer.
            </span>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50">
              <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
            </div>
            <div>
              <CardTitle className="text-base">Collection (export de la Google Sheet)</CardTitle>
              <p className="text-sm text-muted-foreground">
                Dans Google Sheets : Fichier → Télécharger → Microsoft Excel, puis dépose le fichier ici.
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-colors hover:bg-muted/40">
            <Upload className="h-6 w-6 text-muted-foreground" />
            <span className="text-sm font-medium">{restoring ? "Reprise de ton travail en cours…" : fileName || "Choisir le fichier .xlsx de la collection"}</span>
            {depositedAt > 0 && (
              <span className="text-xs text-muted-foreground">
                Déposé le {depositLabel(depositedAt)}, gardé sur cet ordinateur. Clique pour déposer une version plus récente.
              </span>
            )}
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              disabled={restoring}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = ""; // redéposer un fichier du même nom doit marcher
              }}
            />
          </label>

          <div className="flex flex-wrap items-end gap-4">
            {sheets.length > 1 && workbook && (
              <div className="space-y-1">
                <label className="text-xs font-medium">Feuille</label>
                <select
                  className="h-8 rounded-md border bg-background px-2 text-sm"
                  value={sheet}
                  onChange={(e) => loadSheet(workbook, e.target.value)}
                >
                  {sheets.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="space-y-1">
              <label className="text-xs font-medium">Saison Texas</label>
              <Input value={season} onChange={(e) => setSeason(e.target.value.toUpperCase())} placeholder="W27" className="h-8 w-24" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium" title="Écrite en « Libellé 2 » (et en marque pour TDH)">Collection</label>
              <Input value={collection} onChange={(e) => setCollection(e.target.value.toUpperCase())} placeholder="W27" className="h-8 w-24" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Marque</label>
              <select className="h-8 rounded-md border bg-background px-2 text-sm" value={brand} onChange={(e) => setBrand(e.target.value)}>
                {(ctx.lists.MARQUE?.length ? ctx.lists.MARQUE : [{ code: "000", label: "MCS" }]).map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.code} — {m.label}
                  </option>
                ))}
              </select>
            </div>
            {products.length > 0 && (
              <Button variant="outline" size="sm" onClick={reset} className="gap-2">
                <X className="h-4 w-4" /> Réinitialiser
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {fileName && products.length === 0 && removed.length === 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Aucun produit trouvé dans la feuille « {sheet} ». La feuille a bien la structure attendue,
            mais aucune ligne ne porte de référence dans la colonne « Références MCS » (ou TDH).
          </span>
        </div>
      )}

      {lines.length > 0 && (
        <>
          {(removed.length > 0 || products.some((p) => p.struckColors.length)) && (
            <div className="rounded-lg border bg-muted/30 px-4 py-3 text-sm">
              <p className="font-medium">Couleurs barrées dans la sheet : non importées</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {products.reduce((n, p) => n + p.struckColors.length, 0)} couleur(s) écartée(s) sur des
                produits gardés.
                {removed.length > 0 && (
                  <>
                    {" "}
                    {removed.length} produit(s) supprimé(s) car toutes leurs couleurs sont barrées :{" "}
                    <span className="font-mono">{removed.map((p) => p.reference).join(", ")}</span>
                  </>
                )}
              </p>
            </div>
          )}

          <ProblemsCard groups={problems} onExport={downloadAnomalies} onOpen={setEditing} onFix={(kind, key) => setFixing({ kind, key })} />

          <CoherenceCard lines={lines} base={ctx.coherence} lists={ctx.lists} sheetName={sheet} onOpen={setEditing} />

          <TarifsCard key={JSON.stringify(tarifsOf(ctx))} tarifs={tarifsOf(ctx)} headers={headers} onSaved={reload} />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["all", `Toutes (${lines.length})`],
                  ["ok", `${STATUS_LABEL.ok} (${counts.ok})`],
                  ["guess", `${STATUS_LABEL.guess} (${counts.guess})`],
                  ["missing", `${STATUS_LABEL.missing} (${counts.missing})`],
                  ["selected", `Sélectionnées (${chosen.length})`],
                ] as [Filter, string][]
              ).map(([k, label]) => (
                <Button key={k} size="sm" variant={filter === k ? "default" : "outline"} onClick={() => setFilter(k)} className="gap-2">
                  {k !== "all" && k !== "selected" && <StatusDot status={k} />}
                  {label}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {compoToCreate.length > 0 && (
                <Button variant="outline" onClick={downloadCompoToCreate} className="gap-2">
                  <Download className="h-4 w-4" /> Compositions à créer ({compoToCreate.length})
                </Button>
              )}
              <Button onClick={generate} disabled={chosen.length === 0 || !tplP || !tplD} className="gap-2">
                <Download className="h-4 w-4" /> Générer les trames ({chosen.length} produits)
              </Button>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            Clique sur une ligne pour la corriger. <span className={cn("rounded px-1", STATUS_STYLE.guess)}>Orange</span> =
            deviné, à relire ; <span className={cn("rounded px-1", STATUS_STYLE.missing)}>rouge</span> = introuvable,
            la ligne ne peut pas être générée — sauf code douane (NCEE), composition, fournisseur et origine, qui ne bloquent
            pas (la case sort vide dans la trame, à compléter dans Texas). Survole une case pour voir d&apos;où vient la valeur. Les codes
            déjà présents dans Texas sont décochés.
          </p>

          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8">
                        <input
                          type="checkbox"
                          className="h-4 w-4"
                          checked={allSelected}
                          ref={(el) => {
                            if (el) el.indeterminate = selectedCount > 0 && !allSelected;
                          }}
                          disabled={selectable.length === 0}
                          onChange={(e) => setAll(e.target.checked)}
                          aria-label={allSelected ? "Tout décocher" : "Tout cocher"}
                          title={allSelected ? "Tout décocher" : "Tout cocher (hors lignes rouges)"}
                        />
                      </TableHead>
                      <TableHead>Référence</TableHead>
                      <TableHead>Libellé</TableHead>
                      <TableHead>Fam. / S-fam. / Compta</TableHead>
                      <TableHead>NCEE</TableHead>
                      <TableHead>Tailles</TableHead>
                      <TableHead>Couleurs</TableHead>
                      <TableHead>Compo.</TableHead>
                      <TableHead>Fourn. → origine</TableHead>
                      <TableHead>Poids</TableHead>
                      <TableHead>Prix</TableHead>
                      <TableHead>Descriptions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visible.map((l) => {
                      const f = l.fields;
                      const colorStatus = worst(...l.colors.map((c) => c.status), l.colors.length ? "ok" : "missing");
                      return (
                        <TableRow key={l.key} className="cursor-pointer" onClick={() => setEditing(l.key)}>
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                className="h-4 w-4"
                                checked={isSelected(l)}
                                disabled={l.status === "missing"}
                                onChange={(e) => setToggles((t) => ({ ...t, [l.key]: e.target.checked }))}
                                aria-label={`Générer ${f.code.value}`}
                              />
                              <StatusDot status={l.status} />
                            </div>
                          </TableCell>
                          <Cell f={f.code} className="font-mono text-xs">
                            {f.code.value || "—"}
                            {l.existsIn.length > 0 && (
                              <Badge variant="outline" className="ml-2">
                                déjà dans Texas
                              </Badge>
                            )}
                          </Cell>
                          <Cell f={f.libelle} className="max-w-64 truncate">
                            {f.libelle.value}
                          </Cell>
                          <Cell f={[f.famStat, f.sFamStat, f.famCpta]} className="font-mono text-xs">
                            {f.famStat.value || "?"} / {f.sFamStat.value || "?"} / {f.famCpta.value || "?"}
                          </Cell>
                          <Cell f={f.ncee} className="font-mono text-xs">
                            {f.ncee.value || "?"}
                          </Cell>
                          <Cell f={[f.gamme, f.tailleDebut, f.tailleFin]} className="font-mono text-xs">
                            {f.gamme.value || "?"} {f.tailleDebut.value || "?"}→{f.tailleFin.value || "?"}
                          </Cell>
                          <TableCell
                            className={cn("whitespace-nowrap text-xs", STATUS_STYLE[colorStatus])}
                            title={[
                              ...l.colors.map((c) => `${c.raw} → ${c.code || "?"} ${c.label}${c.note ? ` (${c.note})` : ""}`),
                              ...l.source.struckColors.map((c) => `${c} — barrée, non importée`),
                            ].join("\n")}
                          >
                            {l.colors.length} coul.
                            {l.source.struckColors.length > 0 && ` · ${l.source.struckColors.length} barrée(s)`}
                            {l.colors.some((c) => c.status === "missing") && " · à compléter"}
                          </TableCell>
                          <Cell f={f.composition} className="max-w-56 truncate text-xs">
                            <span className="font-mono">{f.composition.value || "?"}</span>{" "}
                            <span className="opacity-70">{l.source.composition || "—"}</span>
                          </Cell>
                          <Cell f={[f.fournisseur, f.origine]} className="text-xs">
                            {f.fournisseur.value || "?"} → {f.origine.value || "?"}
                          </Cell>
                          <Cell f={f.poids} className="text-xs">
                            {f.poids.value || "?"}
                          </Cell>
                          <TableCell
                            className={cn("whitespace-nowrap text-xs", STATUS_STYLE[worst(...l.prices.map((p) => p.status))])}
                            title={l.prices.map((p) => p.note).filter(Boolean).join("\n") || undefined}
                          >
                            {l.prices.map((p) => `${p.tarif} : ${p.split ?? (p.value || "—")}`).join(" · ") || "—"}
                          </TableCell>
                          <TableCell
                            className={cn(
                              "max-w-56 truncate text-xs",
                              !l.descriptionFr && !l.descriptionEn && "text-muted-foreground"
                            )}
                            title={[l.descriptionFr, l.descriptionEn].filter(Boolean).join("\n\n— EN —\n") || undefined}
                          >
                            {l.descriptionFr || l.descriptionEn
                              ? `${[l.descriptionFr && "FR", l.descriptionEn && "EN"].filter(Boolean).join("+")} · ${(l.descriptionFr || l.descriptionEn).split("\n")[0]}`
                              : "aucune dans la sheet"}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          <ControleCard
            userId={userId}
            lines={lines}
            season={season.trim().toUpperCase()}
            collection={(isRealSeason(season.trim().toUpperCase()) ? season : collection).trim().toUpperCase()}
            brand={brand}
            struck={struckRefs}
            lists={ctx.lists}
            sheetName={sheet}
            header={sheetHead.header}
            sheetBrand={sheetHead.brand}
            tarifs={tarifs}
            onOpen={(key, findings) => {
              setEditNotes(findings);
              setEditing(key);
            }}
          />
        </>
      )}

      {fixing && (
        <CorrespondanceDialog ctx={ctx} initial={fixing} onClose={() => setFixing(null)} onSaved={reload} />
      )}

      {editLine && (
        <LineEditor
          line={editLine}
          ctx={ctx}
          controle={editNotes}
          onClose={() => {
            setEditing(null);
            setEditNotes([]);
          }}
          onSaved={async (local) => {
            if (Object.keys(local).length) {
              setOverrides((o) => ({ ...o, [editLine.key]: { ...o[editLine.key], ...local } }));
            }
            await reload();
          }}
        />
      )}
    </div>
  );
}
