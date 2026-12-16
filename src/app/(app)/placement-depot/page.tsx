"use client";

// Placement des cartons au dépôt de Sorbiers (« le Tetris ») : import d'une packing list,
// calcul du rangement, corrections (glisser-déposer ou toucher-toucher), feuille de
// manutention et EmpStk.csv pour Texas. Spécification : docs/13-placement-sorbiers.md.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { Topbar } from "@/components/layout/topbar";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  AlertTriangle,
  Calculator,
  Cloud,
  Download,
  FileSpreadsheet,
  FolderOpen,
  LayoutGrid,
  List,
  Map as MapIcon,
  Trash2,
  Upload,
} from "lucide-react";
import { EMPSTK_FILE_NAME, isTexasSeason, toEmpStkCsv } from "@/lib/emplacement-stock";
import {
  columnOf,
  columnsFrom,
  computePlacement,
  guessSeason,
  handlingSheet,
  moveCarton,
  parseLocation,
  parsePackingListCartons,
  parseWarehousePlan,
  placementEmpStkLines,
  rowOrder,
  shelfLabel,
  slotLabel,
  texasLocations,
  type Carton,
  type ExcludedCarton,
  type Placement,
  type Slot,
  type WarehouseRow,
} from "@/lib/placement-sorbiers";

interface LotSummary {
  id: string;
  fileName: string;
  season: string;
  start: string;
  cartonCount: number;
  placedCount: number;
  holeCount: number;
  nextFree: string | null;
  createdBy: string | null;
  createdAt: string;
}

interface LotPayload {
  fileName: string;
  depot: string;
  season: string;
  start: string;
  nextFree: string | null;
  holeCount: number;
  data: {
    heightCm: 40 | 20;
    maxHolesPerColumn: number;
    texasJoined: boolean;
    cartons: Carton[];
    excluded: ExcludedCarton[];
    placements: Placement[];
  };
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

const baseName = (f: string) => f.replace(/\.[^.]+$/, "");

/** Couleur pastel stable par référence-couleur (comme les feutres sur le plan papier). */
const tint = (i: number) => ({
  background: `hsl(${(i * 47) % 360} 75% 90%)`,
  borderColor: `hsl(${(i * 47) % 360} 55% 55%)`,
});

function download(content: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export default function PlacementDepotPage() {
  // ── Plan du dépôt ──
  const [plan, setPlan] = useState<WarehouseRow[]>([]);
  const [planIsDefault, setPlanIsDefault] = useState(true);
  const planInputRef = useRef<HTMLInputElement>(null);
  const loadPlan = useCallback(
    () =>
      fetch("/api/placement-depot/plan", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((d) => {
          if (!d) return;
          setPlan(d.rows);
          setPlanIsDefault(d.isDefault);
        })
        .catch(() => toast.error("Plan du dépôt indisponible")),
    []
  );

  // ── Packing list et réglages ──
  const [fileName, setFileName] = useState("");
  const [cartons, setCartons] = useState<Carton[]>([]);
  const [excluded, setExcluded] = useState<ExcludedCarton[]>([]);
  const [depot, setDepot] = useState("000");
  const [season, setSeason] = useState("000");
  const [start, setStart] = useState("");
  const [maxHoles, setMaxHoles] = useState(2);
  const [texasJoined, setTexasJoined] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Résultat ──
  const [heightCm, setHeightCm] = useState<40 | 20>(40);
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [otherFormat, setOtherFormat] = useState<Carton[]>([]);
  const [unplaced, setUnplaced] = useState<Carton[]>([]);
  const [view, setView] = useState<"etageres" | "liste">("etageres");
  const [selected, setSelected] = useState<number | null>(null);
  const [dragged, setDragged] = useState<number | null>(null);

  // ── Historique ──
  const [lots, setLots] = useState<LotSummary[]>([]);
  const [lotId, setLotId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const lotIdRef = useRef<string | null>(null);
  const lastSavedRef = useRef("");
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());

  const loadLots = useCallback(
    () =>
      fetch("/api/placement-depot/lots", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((d) => d && setLots(d.lots))
        .catch(() => {
          /* historique indisponible : l'écran reste utilisable */
        }),
    []
  );
  useEffect(() => {
    loadPlan();
    loadLots();
  }, [loadPlan, loadLots]);

  const stack: 1 | 2 = heightCm === 20 ? 2 : 1;

  // Parcours des places depuis le départ : sert à compter les vides et le prochain départ.
  const walk = useMemo(() => {
    if (!placements.length || !plan.length) return null;
    try {
      const slots = columnsFrom(plan, start, stack).flat();
      return { slots, index: new Map(slots.map((s, i) => [slotLabel(s), i])) };
    } catch {
      return null;
    }
  }, [placements.length, plan, start, stack]);

  const stats = useMemo(() => {
    if (!walk) return { holes: 0, nextFree: null as string | null };
    const used = new Set(placements.map((p) => walk.index.get(slotLabel(p.slot))).filter((i): i is number => i !== undefined));
    const last = Math.max(-1, ...used);
    let holes = 0;
    for (let i = 0; i < last; i++) if (!used.has(i)) holes++;
    const next = walk.slots[last + 1];
    return { holes, nextFree: next ? slotLabel(next) : null };
  }, [walk, placements]);

  // ── Enregistrement automatique ──
  const payload = useMemo<LotPayload | null>(() => {
    if (!placements.length) return null;
    return {
      fileName,
      depot,
      season,
      start,
      nextFree: stats.nextFree,
      holeCount: stats.holes,
      data: { heightCm, maxHolesPerColumn: maxHoles, texasJoined, cartons, excluded, placements },
    };
  }, [fileName, depot, season, start, stats, heightCm, maxHoles, texasJoined, cartons, excluded, placements]);

  useEffect(() => {
    if (!payload) return;
    const body = JSON.stringify(payload);
    if (body === lastSavedRef.current) return;
    const t = setTimeout(() => {
      saveChainRef.current = saveChainRef.current.then(async () => {
        if (body === lastSavedRef.current) return;
        setSaveState("saving");
        try {
          const id = lotIdRef.current;
          const res = await fetch(id ? `/api/placement-depot/lots/${id}` : "/api/placement-depot/lots", {
            method: id ? "PUT" : "POST",
            headers: { "Content-Type": "application/json" },
            body,
          });
          if (!res.ok) throw new Error();
          if (!id) {
            const d = await res.json();
            lotIdRef.current = d.id;
            setLotId(d.id);
          }
          lastSavedRef.current = body;
          setSaveState("saved");
          void loadLots();
        } catch {
          setSaveState("error");
        }
      });
    }, 1000);
    return () => clearTimeout(t);
  }, [payload, loadLots]);

  const clearResult = () => {
    setPlacements([]);
    setOtherFormat([]);
    setUnplaced([]);
    setSelected(null);
  };

  const resetLot = () => {
    lotIdRef.current = null;
    lastSavedRef.current = "";
    setLotId(null);
    setSaveState("idle");
    setFileName("");
    setCartons([]);
    setExcluded([]);
    clearResult();
  };

  // ── Import de la packing list ──
  const onFile = async (file: File) => {
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      let found: ReturnType<typeof parsePackingListCartons> | null = null;
      let sheet: (string | number)[][] = [];
      let lastError = "";
      for (const name of wb.SheetNames) {
        sheet = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "" });
        try {
          const r = parsePackingListCartons(sheet);
          if (r.cartons.length) {
            found = r;
            break;
          }
        } catch (e) {
          lastError = e instanceof Error ? e.message : String(e);
        }
      }
      if (!found) {
        toast.error(lastError || "Aucun carton trouvé dans ce fichier.");
        return;
      }
      resetLot();
      setFileName(file.name);
      setCartons(found.cartons);
      setExcluded(found.excluded);
      const s = guessSeason(sheet) ?? guessSeason([[file.name]]);
      if (s) setSeason(s);
      if (!start && lots[0]?.nextFree) setStart(lots[0].nextFree.replace(/[GMD](-BAS|-HAUT)?$/i, ""));
      toast.success(`${found.cartons.length} cartons lus${found.excluded.length ? `, ${found.excluded.length} mis de côté` : ""}.`);
    } catch {
      toast.error("Fichier illisible : choisissez la packing list au format Excel.");
    }
  };

  const calculate = () => {
    try {
      const r = computePlacement(cartons, { start, rows: plan, maxHolesPerColumn: maxHoles });
      setHeightCm(r.heightCm);
      setPlacements(r.placements);
      setOtherFormat(r.otherFormat);
      setUnplaced(r.unplaced);
      setSelected(null);
      if (r.unplaced.length) toast.warning(`${r.unplaced.length} carton(s) sans place : le plan du dépôt est épuisé.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Calcul impossible");
    }
  };

  // ── Corrections ──
  const move = (box: number, target: string) => {
    const loc = parseLocation(target);
    const bounds = loc && plan.find((r) => r.row === loc.row);
    if (!loc || !loc.position) return void toast.error(`Casier illisible : « ${target} » (ex. H12G).`);
    if (!bounds || loc.shelf < bounds.start || loc.shelf > bounds.end)
      return void toast.error(`${shelfLabel(loc.row, loc.shelf)} n'existe pas dans le plan du dépôt.`);
    setPlacements((ps) => moveCarton(ps, box, target));
    setSelected(null);
  };

  const onCellClick = (label: string, occupant: Placement | undefined) => {
    if (selected === null) {
      if (occupant) setSelected(occupant.box);
      return;
    }
    if (occupant?.box === selected) return setSelected(null);
    move(selected, label);
  };

  // ── Vue étagères ──
  const byLabel = useMemo(() => new Map(placements.map((p) => [slotLabel(p.slot), p])), [placements]);
  const groupIndex = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of [...placements].sort((a, b) => rowOrder(a.slot.row, b.slot.row) || a.slot.shelf - b.slot.shelf))
      if (!m.has(`${p.reference}|${p.colorCode}`)) m.set(`${p.reference}|${p.colorCode}`, m.size);
    return m;
  }, [placements]);
  const shelfColumns = useMemo(() => {
    const keys = new Map<string, { row: string; col: number }>();
    for (const p of placements) keys.set(`${p.slot.row}|${columnOf(p.slot.shelf)}`, { row: p.slot.row, col: columnOf(p.slot.shelf) });
    return [...keys.values()]
      .sort((a, b) => rowOrder(a.row, b.row) || a.col - b.col)
      .map(({ row, col }) => {
        const b = plan.find((r) => r.row === row);
        const shelves = [5, 4, 3, 2, 1].map((l) => (col - 1) * 5 + l).filter((n) => !b || (n >= b.start && n <= b.end));
        return { row, col, shelves };
      });
  }, [placements, plan]);
  const texas = useMemo(() => texasLocations(placements), [placements]);

  // ── Exports ──
  const exportHandling = () => {
    const rows = handlingSheet(placements);
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([["N° Colis", "Casier"], ...rows.map((r) => [r.box, r.location])]);
    ws["!cols"] = [{ wch: 10 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws, "Manutention");

    // Le plan, colonne par colonne, comme la feuille papier (étagère du haut en premier).
    const aoa: (string | number)[][] = [];
    shelfColumns.forEach((c, ci) => {
      const x = ci * 5;
      const put = (y: number, xx: number, v: string) => {
        while (aoa.length <= y) aoa.push([]);
        aoa[y][xx] = v;
      };
      put(0, x, `Colonne ${shelfLabel(c.row, c.shelves.at(-1)!)}–${shelfLabel(c.row, c.shelves[0])}`);
      c.shelves.forEach((n, si) => {
        put(si + 1, x, shelfLabel(c.row, n));
        (["G", "M", "D"] as const).forEach((pos, pi) => {
          const levels = stack === 2 ? ([1, 2] as const) : ([null] as const);
          const txt = levels
            .map((l) => byLabel.get(slotLabel({ row: c.row, shelf: n, position: pos, level: l })))
            .map((p) => (p ? `CTN ${p.box} · ${p.sizes.join("/")}` : "—"))
            .join(" / ");
          put(si + 1, x + 1 + pi, txt);
        });
      });
    });
    const plan2 = XLSX.utils.aoa_to_sheet(aoa.map((r) => Array.from(r, (v) => v ?? "")));
    plan2["!cols"] = shelfColumns.flatMap(() => [{ wch: 8 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 3 }]);
    XLSX.utils.book_append_sheet(wb, plan2, "Plan");
    XLSX.writeFile(wb, `Manutention ${baseName(fileName)}.xlsx`);
  };

  const seasonOk = isTexasSeason(season);
  const exportTexas = () => {
    const lines = placementEmpStkLines(placements, { depot, season, joined: texasJoined });
    download(toEmpStkCsv(lines), EMPSTK_FILE_NAME, "text/csv;charset=windows-1252");
  };

  // ── Plan du dépôt : import du fichier Excel ──
  const onPlanFile = async (file: File) => {
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const { rows, errors } = parseWarehousePlan(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "" }));
      if (errors.length) toast.warning(errors.slice(0, 5).join("\n"));
      if (!rows.length) return void toast.error("Aucune allée lue dans ce fichier.");
      if (!window.confirm(`Remplacer le plan du dépôt par ${rows.length} allée(s) ?`)) return;
      const res = await fetch("/api/placement-depot/plan", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "");
      toast.success(`Plan du dépôt enregistré : ${rows.length} allée(s).`);
      void loadPlan();
    } catch (e) {
      toast.error(`Plan non enregistré${e instanceof Error && e.message ? ` : ${e.message}` : ""}.`);
    }
  };

  const downloadPlanTemplate = () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ["Rangée", "Début", "Fin", "Remarque"],
      ["H", 1, 175, "EXEMPLE — à remplacer (35 colonnes x 5 étagères)"],
      ["HH", 1, 175, "EXEMPLE"],
    ]);
    ws["!cols"] = [{ wch: 10 }, { wch: 8 }, { wch: 8 }, { wch: 50 }];
    XLSX.utils.book_append_sheet(wb, ws, "Plan du dépôt");
    XLSX.writeFile(wb, "Plan du dépôt Sorbiers.xlsx");
  };

  // ── Historique ──
  const openLot = async (id: string) => {
    try {
      const res = await fetch(`/api/placement-depot/lots/${id}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const lot = (await res.json()).lot as LotPayload;
      lotIdRef.current = id;
      setLotId(id);
      setFileName(lot.fileName);
      setDepot(lot.depot);
      setSeason(lot.season);
      setStart(lot.start);
      setMaxHoles(lot.data.maxHolesPerColumn);
      setTexasJoined(lot.data.texasJoined);
      setHeightCm(lot.data.heightCm);
      setCartons(lot.data.cartons);
      setExcluded(lot.data.excluded);
      setPlacements(lot.data.placements);
      setOtherFormat([]);
      setUnplaced([]);
      setSelected(null);
      lastSavedRef.current = "";
      setSaveState("saved");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      toast.error("Import introuvable");
    }
  };

  const deleteLot = async (id: string) => {
    if (!window.confirm("Supprimer ce placement enregistré ?")) return;
    await fetch(`/api/placement-depot/lots/${id}`, { method: "DELETE" });
    if (lotIdRef.current === id) resetLot();
    void loadLots();
  };

  const startOk = !!parseLocation(start) && !parseLocation(start)?.position;

  return (
    <div>
      <Topbar title="Placement dépôt" />
      <div className="p-4 sm:p-6 lg:p-8 space-y-6">
        <PageHeader
          title="Placement dépôt"
          description="Importez la packing list : GestLog range les cartons dans les étagères sans laisser de trou, vous corrigez si besoin, puis vous téléchargez la feuille de manutention et le fichier pour Texas."
        />

        {/* 1. Packing list et réglages */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">1. Packing list</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onFile(f);
                e.target.value = "";
              }}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="outline" className="gap-2" onClick={() => fileInputRef.current?.click()}>
                <FileSpreadsheet className="h-4 w-4" />
                {fileName ? "Changer de packing list" : "Choisir la packing list (Excel)"}
              </Button>
              {fileName && (
                <span className="text-sm">
                  <strong>{fileName}</strong> — {cartons.length} carton(s) à ranger
                  {excluded.length > 0 && <>, {excluded.length} mis de côté</>}
                </span>
              )}
              {(fileName || placements.length > 0) && (
                <Button variant="ghost" onClick={resetLot} className="gap-2 ml-auto">
                  <Trash2 className="h-4 w-4" /> Nouveau placement
                </Button>
              )}
            </div>

            {excluded.length > 0 && (
              <details className="text-sm rounded-md border bg-muted/30 px-3 py-2">
                <summary className="cursor-pointer">
                  {excluded.length} carton(s) à ranger à la main (préparés pour une boutique, mélangés…)
                </summary>
                <ul className="mt-2 space-y-0.5">
                  {excluded.map((e) => (
                    <li key={e.box}>
                      <strong>CTN {e.box}</strong> — {e.reason} :{" "}
                      <span className="font-mono text-xs">
                        {e.lines.map((l) => `${l.reference}/${l.colorCode} (${l.pieces} p.)`).join(", ")}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {cartons.length > 0 && (
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-sm space-y-1">
                  <span className="block text-xs text-muted-foreground">Emplacement de départ</span>
                  <Input
                    value={start}
                    onChange={(e) => setStart(e.target.value.toUpperCase().replace(/\s+/g, ""))}
                    placeholder="ex. H01"
                    className={`h-9 w-28 font-mono ${start && !startOk ? "border-red-400" : ""}`}
                  />
                </label>
                <label className="text-sm space-y-1">
                  <span className="block text-xs text-muted-foreground">Vides tolérés par colonne</span>
                  <Input
                    type="number"
                    min={0}
                    max={6}
                    value={maxHoles}
                    onChange={(e) => setMaxHoles(Math.max(0, Math.min(6, Number(e.target.value) || 0)))}
                    className="h-9 w-20"
                  />
                </label>
                <Button onClick={calculate} disabled={!startOk || !plan.length} className="gap-2">
                  <Calculator className="h-4 w-4" />
                  {placements.length ? "Recalculer" : "Calculer le placement"}
                </Button>
                {placements.length > 0 && (
                  <span className="text-xs text-muted-foreground">Recalculer efface les corrections faites à la main.</span>
                )}
              </div>
            )}
            {cartons.length > 0 && !start && lots[0]?.nextFree && (
              <p className="text-xs text-muted-foreground">
                Le dernier placement s&apos;arrêtait avant <span className="font-mono">{lots[0].nextFree}</span>.
              </p>
            )}
            {lotId && (
              <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                <Cloud className="h-3.5 w-3.5" />
                {saveState === "saving"
                  ? "Enregistrement…"
                  : saveState === "error"
                    ? "Échec de l'enregistrement — le placement reste à l'écran, réessai à la prochaine modification."
                    : "Placement enregistré : retrouvez-le dans « Placements enregistrés »."}
              </p>
            )}
          </CardContent>
        </Card>

        {(otherFormat.length > 0 || unplaced.length > 0) && (
          <Card className="border-amber-200 bg-amber-50/40">
            <CardContent className="text-sm space-y-1">
              {otherFormat.length > 0 && (
                <p className="flex gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                  {otherFormat.length} carton(s) d&apos;un autre format, à placer à la main : CTN{" "}
                  {otherFormat.map((c) => c.box).join(", ")}.
                </p>
              )}
              {unplaced.length > 0 && (
                <p className="flex gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                  {unplaced.length} carton(s) sans place (plan du dépôt épuisé) : CTN {unplaced.map((c) => c.box).join(", ")}.
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {/* 2. Résultat */}
        {placements.length > 0 && (
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <CardTitle className="text-base">2. Placement</CardTitle>
              <div className="flex gap-1">
                <Button size="sm" variant={view === "etageres" ? "default" : "outline"} className="gap-1.5" onClick={() => setView("etageres")}>
                  <LayoutGrid className="h-4 w-4" /> Étagères
                </Button>
                <Button size="sm" variant={view === "liste" ? "default" : "outline"} className="gap-1.5" onClick={() => setView("liste")}>
                  <List className="h-4 w-4" /> Liste
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <span>
                  <strong>{placements.length}</strong> carton(s) rangé(s)
                </span>
                <span>
                  <strong>{stats.holes}</strong> place(s) vide(s)
                </span>
                <span>
                  {heightCm === 20 ? "Cartons de 20 cm : 2 par case (bas / haut)" : "Cartons de 40 cm : 1 par case"}
                </span>
                {stats.nextFree && (
                  <span>
                    Prochain départ : <strong className="font-mono">{stats.nextFree}</strong>
                  </span>
                )}
              </div>

              {view === "etageres" ? (
                <>
                  <p className="text-xs text-muted-foreground">
                    Faites glisser un carton sur un autre pour les échanger, ou touchez un carton puis la case où le mettre.
                  </p>
                  <div className="flex gap-4 overflow-x-auto pb-2">
                    {shelfColumns.map((c) => (
                      <div key={`${c.row}${c.col}`} className="shrink-0 rounded-md border p-2 space-y-1">
                        {c.shelves.map((n) => (
                          <div key={n} className="flex items-stretch gap-1">
                            <div className="w-10 shrink-0 text-xs font-mono text-muted-foreground flex items-center">
                              {shelfLabel(c.row, n)}
                            </div>
                            {(["G", "M", "D"] as const).map((pos) => (
                              <div key={pos} className="flex flex-col-reverse gap-0.5">
                                {(stack === 2 ? ([1, 2] as const) : ([null] as const)).map((level) => {
                                  const slot: Slot = { row: c.row, shelf: n, position: pos, level };
                                  const label = slotLabel(slot);
                                  const p = byLabel.get(label);
                                  const idx = p ? groupIndex.get(`${p.reference}|${p.colorCode}`) ?? 0 : 0;
                                  return (
                                    <button
                                      key={label}
                                      type="button"
                                      title={p ? `${label} — CTN ${p.box} · ${p.reference}/${p.colorCode} · ${p.sizes.join("/")} · ${p.pieces} pièces` : `${label} — vide`}
                                      draggable={!!p}
                                      onDragStart={() => p && setDragged(p.box)}
                                      onDragEnd={() => setDragged(null)}
                                      onDragOver={(e) => e.preventDefault()}
                                      onDrop={(e) => {
                                        e.preventDefault();
                                        if (dragged !== null && dragged !== p?.box) move(dragged, label);
                                        setDragged(null);
                                      }}
                                      onClick={() => onCellClick(label, p)}
                                      style={p ? tint(idx) : undefined}
                                      className={`w-24 rounded border text-left px-1.5 leading-tight ${stack === 2 ? "h-10" : "h-14"} ${
                                        p ? "cursor-grab" : "border-dashed text-muted-foreground"
                                      } ${selected !== null && p?.box === selected ? "ring-2 ring-primary ring-offset-1" : ""}`}
                                    >
                                      {p ? (
                                        <>
                                          <span className="block text-xs font-semibold">CTN {p.box}</span>
                                          <span className="block text-xs truncate">{p.sizes.join("/")}</span>
                                        </>
                                      ) : (
                                        <span className="text-[10px]">{pos}</span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {texas.map((t) => {
                      const idx = groupIndex.get(`${t.reference}|${t.colorCode}`) ?? 0;
                      const n = placements.filter((p) => p.reference === t.reference && p.colorCode === t.colorCode).length;
                      return (
                        <span key={`${t.reference}|${t.colorCode}`} className="rounded border px-2 py-0.5 text-xs font-mono" style={tint(idx)}>
                          {t.reference} · {t.colorCode} — {n} CTN — {t.location}
                        </span>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-muted-foreground">
                        <th className="py-1 pr-3 font-medium">N° colis</th>
                        <th className="py-1 pr-3 font-medium">Référence</th>
                        <th className="py-1 pr-3 font-medium">Couleur</th>
                        <th className="py-1 pr-3 font-medium">Taille(s)</th>
                        <th className="py-1 pr-3 font-medium">Pièces</th>
                        <th className="py-1 font-medium">Casier</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...placements]
                        .sort((a, b) => a.box - b.box)
                        .map((p) => {
                          const label = slotLabel(p.slot);
                          return (
                            <tr key={p.box} className="border-t">
                              <td className="py-1 pr-3">{p.box}</td>
                              <td className="py-1 pr-3 font-mono">{p.reference}</td>
                              <td className="py-1 pr-3 font-mono">{p.colorCode}</td>
                              <td className="py-1 pr-3">{p.sizes.join("/")}</td>
                              <td className="py-1 pr-3">{p.pieces}</td>
                              <td className="py-1">
                                <Input
                                  key={label}
                                  defaultValue={label}
                                  className="h-8 w-32 font-mono"
                                  onBlur={(e) => {
                                    const v = e.target.value.toUpperCase().replace(/\s+/g, "");
                                    if (v && v !== label) move(p.box, v);
                                    else e.target.value = label;
                                  }}
                                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                                />
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* 3. Exports */}
        {placements.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">3. Fichiers</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-end gap-3">
                <Button onClick={exportHandling} className="gap-2">
                  <Download className="h-4 w-4" /> Feuille de manutention (Excel)
                </Button>
                <label className="text-sm space-y-1">
                  <span className="block text-xs text-muted-foreground">Dépôt</span>
                  <Input value={depot} onChange={(e) => setDepot(e.target.value.toUpperCase())} className="h-9 w-20 font-mono" />
                </label>
                <label className="text-sm space-y-1">
                  <span className="block text-xs text-muted-foreground">Saison</span>
                  <Input
                    value={season}
                    onChange={(e) => setSeason(e.target.value.toUpperCase())}
                    className={`h-9 w-24 font-mono ${seasonOk ? "" : "border-red-400"}`}
                  />
                </label>
                <Button variant="outline" onClick={exportTexas} disabled={!seasonOk} className="gap-2">
                  <Download className="h-4 w-4" /> {EMPSTK_FILE_NAME} pour Texas
                </Button>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={!texasJoined} onCheckedChange={(v) => setTexasJoined(!v)} />
                Une ligne par étagère dans {EMPSTK_FILE_NAME} (sinon une ligne par référence-couleur : H01/H02/H03)
              </label>
              <p className="text-xs text-muted-foreground">
                La feuille de manutention contient l&apos;onglet « Manutention » (n° de colis → casier) et l&apos;onglet « Plan »
                (les étagères, à imprimer). Dans Texas : écran Emplacements de stock → Import emplacement via {EMPSTK_FILE_NAME}.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Historique */}
        {lots.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Placements enregistrés</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="py-1 pr-3 font-medium">Date</th>
                    <th className="py-1 pr-3 font-medium">Par</th>
                    <th className="py-1 pr-3 font-medium">Packing list</th>
                    <th className="py-1 pr-3 font-medium">Cartons</th>
                    <th className="py-1 pr-3 font-medium">De</th>
                    <th className="py-1 pr-3 font-medium">Prochain départ</th>
                    <th className="py-1 font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {lots.map((l) => (
                    <tr key={l.id} className={`border-t ${l.id === lotId ? "bg-muted/50" : ""}`}>
                      <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDate(l.createdAt)}</td>
                      <td className="py-1.5 pr-3">{l.createdBy ?? "—"}</td>
                      <td className="py-1.5 pr-3">{l.fileName}</td>
                      <td className="py-1.5 pr-3">
                        {l.placedCount}
                        {l.holeCount > 0 && <span className="text-muted-foreground"> ({l.holeCount} vide(s))</span>}
                      </td>
                      <td className="py-1.5 pr-3 font-mono">{l.start}</td>
                      <td className="py-1.5 pr-3 font-mono">{l.nextFree ?? "—"}</td>
                      <td className="py-1.5">
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => openLot(l.id)}>
                            <FolderOpen className="h-4 w-4" /> Ouvrir
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => deleteLot(l.id)} aria-label="Supprimer">
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}

        {/* Plan du dépôt */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <MapIcon className="h-4 w-4" /> Plan du dépôt
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {planIsDefault ? (
              <p className="flex gap-2 text-amber-700">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Plan provisoire : toutes les allées A, AA… Z, ZZ, étagères 1 à 175. Importez le vrai plan pour que GestLog
                connaisse la fin de chaque allée et les poteaux.
              </p>
            ) : (
              <p>
                {plan.length} allée(s) :{" "}
                <span className="font-mono text-xs">{plan.map((r) => `${r.row} ${r.start}–${r.end}`).join(" · ")}</span>
              </p>
            )}
            <input
              ref={planInputRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onPlanFile(f);
                e.target.value = "";
              }}
            />
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => planInputRef.current?.click()}>
                <Upload className="h-4 w-4" /> Importer le plan (Excel)
              </Button>
              <Button variant="ghost" size="sm" className="gap-1.5" onClick={downloadPlanTemplate}>
                <Download className="h-4 w-4" /> Modèle vide
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Une ligne par allée : Rangée | Début | Fin (numéros d&apos;étagère ; H01 au sol de la 1re colonne, H05 en haut,
              H06 au sol de la 2e…).
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
