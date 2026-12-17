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
  CheckCircle2,
  Cloud,
  Download,
  FileSpreadsheet,
  FolderOpen,
  LayoutGrid,
  List,
  Map as MapIcon,
  PackageCheck,
  Trash2,
  Undo2,
  Upload,
  Warehouse,
} from "lucide-react";
import { EMPSTK_FILE_NAME, isTexasSeason, toEmpStkCsv } from "@/lib/emplacement-stock";
import {
  checkPlacement,
  columnOf,
  columnsFrom,
  computePlacement,
  alignSizesToCatalogue,
  isNumericGrid,
  firstFreeShelf,
  guessSeason,
  handlingSheet,
  moveCarton,
  parseLocation,
  parsePackingListCartons,
  parseShelfRange,
  parseWarehousePlan,
  placementEmpStkLines,
  positionKey,
  rowOrder,
  shelfLabel,
  slotLabel,
  texasLocations,
  type Carton,
  type ExcludedCarton,
  type PackingListControl,
  type Placement,
  type CatalogueGrids,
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
  releasedBoxes: number[];
  createdBy: string | null;
  createdAt: string;
}

interface OccupiedSlot {
  position: string;
  slot: string;
  lotId: string | null;
  fileName: string | null;
  box: number | null;
  reference: string | null;
  colorCode: string | null;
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
    control?: PackingListControl | null;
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
  const [control, setControl] = useState<PackingListControl | null>(null);
  // Grilles de tailles du catalogue GestLog : elles décident lettres ou chiffres, pas l'équipe.
  const [grids, setGrids] = useState<CatalogueGrids | null>(null);
  const [sizeInfo, setSizeInfo] = useState<{ numeric: string[]; uncatalogued: string[] }>({ numeric: [], uncatalogued: [] });
  const [depot, setDepot] = useState("000");
  const [season, setSeason] = useState("000");
  const [start, setStart] = useState("");
  const [maxHoles, setMaxHoles] = useState(2);
  const [texasJoined, setTexasJoined] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Résultat ──
  const [heightCm, setHeightCm] = useState<40 | 20>(40);
  const [placements, setPlacements] = useState<Placement[]>([]);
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
  // ── Occupation du dépôt ──
  const [occupancy, setOccupancy] = useState<OccupiedSlot[]>([]);
  const [rangeInput, setRangeInput] = useState("");
  const loadOccupancy = useCallback(
    () =>
      fetch("/api/placement-depot/occupation", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((d) => d && setOccupancy(d.slots))
        .catch(() => toast.error("Occupation du dépôt indisponible")),
    []
  );

  useEffect(() => {
    loadPlan();
    loadLots();
    loadOccupancy();
  }, [loadPlan, loadLots, loadOccupancy]);

  const stack: 1 | 2 = heightCm === 20 ? 2 : 1;

  // Cases prises par les autres lots et le stock saisi à la main (pas par le lot à l'écran).
  const occupiedBy = useMemo(() => {
    const m = new Map<string, OccupiedSlot>();
    for (const o of occupancy) if (!lotId || o.lotId !== lotId) m.set(o.position, o);
    return m;
  }, [occupancy, lotId]);
  const occupied = useMemo(() => new Set(occupiedBy.keys()), [occupiedBy]);
  const suggestedStart = useMemo(
    () => (plan.length ? firstFreeShelf(plan, occupied, lots[0]?.nextFree ?? undefined) ?? firstFreeShelf(plan, occupied) : null),
    [plan, occupied, lots]
  );

  // Parcours des places depuis le départ : sert à compter les vides et le prochain départ.
  const walk = useMemo(() => {
    if (!placements.length || !plan.length) return null;
    try {
      const slots = columnsFrom(plan, start, stack, occupied).flat();
      return { slots, index: new Map(slots.map((s, i) => [slotLabel(s), i])) };
    } catch {
      return null;
    }
  }, [placements.length, plan, start, stack, occupied]);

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
      data: { heightCm, maxHolesPerColumn: maxHoles, texasJoined, cartons, excluded, control, placements },
    };
  }, [fileName, depot, season, start, stats, heightCm, maxHoles, texasJoined, cartons, excluded, control, placements]);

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
          void loadOccupancy();
        } catch {
          setSaveState("error");
        }
      });
    }, 1000);
    return () => clearTimeout(t);
  }, [payload, loadLots, loadOccupancy]);

  const clearResult = () => {
    setPlacements([]);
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
    setControl(null);
    setGrids(null);
    setSizeInfo({ numeric: [], uncatalogued: [] });
    clearResult();
  };

  // ── Import de la packing list ──
  const fetchGrids = async (references: string[]): Promise<CatalogueGrids> => {
    const res = await fetch("/api/placement-depot/grilles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ references }),
    });
    if (!res.ok) throw new Error("Catalogue GestLog injoignable : impossible de vérifier les tailles. Réessayez.");
    return (await res.json()).grids as CatalogueGrids;
  };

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
      // Relecture avec les grilles du catalogue : un bas en chiffres, un haut en lettres.
      const refs = [...new Set([...found.cartons.map((c) => c.reference), ...found.excluded.flatMap((e) => e.lines.map((l) => l.reference))])];
      const catalogue = await fetchGrids(refs);
      found = parsePackingListCartons(sheet, { grids: catalogue });
      resetLot();
      setFileName(file.name);
      setGrids(catalogue);
      setCartons(found.cartons);
      setExcluded(found.excluded);
      setControl(found.control);
      setSizeInfo({ numeric: found.numericReferences, uncatalogued: found.uncatalogued });
      const s = guessSeason(sheet) ?? guessSeason([[file.name]]);
      if (s) setSeason(s);
      if (!start && suggestedStart) setStart(suggestedStart);
      toast.success(`${found.cartons.length} cartons lus${found.excluded.length ? `, ${found.excluded.length} mis de côté` : ""}.`);
    } catch (e) {
      toast.error(e instanceof Error && e.message.startsWith("Catalogue") ? e.message : "Fichier illisible : choisissez la packing list au format Excel.");
    }
  };


  const calculate = () => {
    try {
      const r = computePlacement(cartons, { start, rows: plan, maxHolesPerColumn: maxHoles, occupied });
      setHeightCm(r.heightCm);
      setPlacements(r.placements);
      setSelected(null);
      if (r.unplaced.length) toast.warning(`${r.unplaced.length} carton(s) sans place : le plan du dépôt est épuisé.`);
      if (r.depot2.length) toast.info(`${r.depot2.length} carton(s) en surplus (plus de 2 par taille) : à ranger au dépôt 2.`);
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
    const taken = occupiedBy.get(positionKey({ row: loc.row, shelf: loc.shelf, position: loc.position }));
    if (taken)
      return void toast.error(
        `${positionKey({ row: loc.row, shelf: loc.shelf, position: loc.position })} est déjà occupée${taken.fileName ? ` (${taken.fileName}, CTN ${taken.box})` : ""}.`
      );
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

  // ── Contrôle : colis, pièces, cases, regroupement ──
  const check = useMemo(
    () =>
      placements.length
        ? checkPlacement({
            cartons,
            excluded,
            control,
            placements,
            heightCm,
            start,
            rows: plan,
            occupied,
            maxHolesPerColumn: maxHoles,
            grids: grids ?? undefined,
          })
        : null,
    [cartons, excluded, control, placements, heightCm, start, plan, occupied, maxHoles, grids]
  );
  // Dépôt 2 : une ligne par produit-couleur-taille.
  const depot2Lines = useMemo(() => {
    const m = new Map<string, { reference: string; colorCode: string; size: string; boxes: number[]; pieces: number }>();
    for (const c of check?.depot2 ?? []) {
      const k = `${c.reference}|${c.colorCode}|${c.sizes[0]}`;
      const e = m.get(k) ?? { reference: c.reference, colorCode: c.colorCode, size: c.sizes[0], boxes: [], pieces: 0 };
      e.boxes.push(c.box);
      e.pieces += c.pieces;
      m.set(k, e);
    }
    return [...m.values()];
  }, [check]);
  const flagged = useMemo(() => {
    const m = new Map<number, "error" | "warning">();
    for (const i of check?.issues ?? [])
      for (const b of i.boxes ?? []) if (m.get(b) !== "error") m.set(b, i.level);
    return m;
  }, [check]);

  // ── Exports ──
  const exportHandling = () => {
    const rows = handlingSheet(placements, check?.depot2 ?? []);
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([["N° Colis", "Casier"], ...rows.map((r) => [r.box, r.location])]);
    ws["!cols"] = [{ wch: 10 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws, "Manutention");
    if (depot2Lines.length) {
      const d2 = XLSX.utils.aoa_to_sheet([
        ["Référence", "Couleur", "Taille", "Cartons", "N° Colis", "Pièces"],
        ...depot2Lines.map((l) => [l.reference, l.colorCode, l.size, l.boxes.length, l.boxes.join(", "), l.pieces]),
      ]);
      d2["!cols"] = [{ wch: 18 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 24 }, { wch: 8 }];
      XLSX.utils.book_append_sheet(wb, d2, "Dépôt 2");
    }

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
      ["H", 1, 35, "EXEMPLE — à remplacer (7 colonnes x 5 étagères)"],
      ["HH", 1, 35, "EXEMPLE"],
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
      const saved = (await res.json()).lot as LotPayload;
      // Tailles remises dans la grille du catalogue (placements enregistrés avant la règle).
      const refs = [...new Set(saved.data.cartons.map((c) => c.reference))];
      const catalogue = await fetchGrids(refs).catch(() => null);
      const aligned = catalogue ? alignSizesToCatalogue(saved.data, catalogue) : null;
      const lot = aligned ? { ...saved, data: { ...saved.data, ...aligned } } : saved;
      if (aligned?.changed) toast.info("Tailles corrigées d'après le catalogue GestLog (ex. 31 au lieu de L).");
      setGrids(catalogue);
      setSizeInfo({
        numeric: catalogue ? refs.filter((r) => isNumericGrid(catalogue[r] ?? [])) : [],
        uncatalogued: catalogue ? refs.filter((r) => !catalogue[r]?.length) : [],
      });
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
      setControl(lot.data.control ?? null);
      setPlacements(lot.data.placements);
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
    void loadOccupancy();
  };

  // ── Occupation : marquer, libérer ──
  const postOccupation = async (body: object, done: (count: number, label?: string) => string) => {
    try {
      const res = await fetch("/api/placement-depot/occupation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error();
      const d = await res.json();
      toast.success(done(d.count, d.label));
      void loadOccupancy();
      void loadLots();
    } catch {
      toast.error("Occupation non enregistrée.");
    }
  };

  const changeRange = (action: "occupy" | "free") => {
    const r = parseShelfRange(rangeInput, plan);
    if (!r) return void toast.error(`Étagères illisibles : « ${rangeInput} » (ex. H01-H20, ou H pour toute l'allée).`);
    const label = `${shelfLabel(r.row, r.from)}–${shelfLabel(r.row, r.to)}`;
    if (action === "free" && !window.confirm(`Libérer les étagères ${label} ? Les cartons rangés là seront considérés comme sortis du dépôt.`)) return;
    void postOccupation({ action, row: r.row, from: r.from, to: r.to }, (n) =>
      action === "occupy" ? `${label} marquées occupées (${n} case(s)).` : `${label} libérées (${n} case(s) ou carton(s)).`
    );
    setRangeInput("");
  };

  const releaseLot = (l: LotSummary, restore: boolean) => {
    if (!restore && !window.confirm(`Tous les cartons de « ${l.fileName} » sont sortis du dépôt ? Leurs cases deviendront libres.`)) return;
    void postOccupation({ action: restore ? "restore-lot" : "free-lot", lotId: l.id }, (n) =>
      restore ? `${n} carton(s) remis au dépôt.` : `${n} carton(s) sortis du dépôt : cases libérées.`
    );
  };

  // Résumé par allée : cases prises / cases au total.
  const occupancyByRow = useMemo(() => {
    const count = new Map<string, number>();
    for (const o of new Set(occupancy.map((o) => o.position))) {
      const row = o.match(/^[A-Z]+/)?.[0] ?? "";
      count.set(row, (count.get(row) ?? 0) + 1);
    }
    return plan
      .map((r) => ({ row: r.row, used: count.get(r.row) ?? 0, total: (r.end - r.start + 1) * 3 }))
      .filter((r) => r.used > 0);
  }, [occupancy, plan]);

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

            {cartons.length > 0 && grids && (
              <div className="text-sm rounded-md border bg-muted/30 px-3 py-2 space-y-1">
                <p>
                  Tailles prises dans le <strong>catalogue GestLog</strong> :{" "}
                  {sizeInfo.numeric.length === 0
                    ? "en lettres (S, M, L…) pour toutes les références"
                    : sizeInfo.numeric.length === new Set(cartons.map((c) => c.reference)).size
                      ? "en chiffres (29, 30, 31…) pour toutes les références"
                      : `en chiffres (29, 30, 31…) pour ${sizeInfo.numeric.length} référence(s), en lettres pour les autres`}
                  .
                </p>
                {sizeInfo.uncatalogued.length > 0 && (
                  <p className="text-amber-700">
                    Pas dans le catalogue : {sizeInfo.uncatalogued.join(", ")}. Leurs tailles sont devinées d&apos;après la packing list
                    (chiffres si une quantité tombe en 38, 40…) : vérifie-les.
                  </p>
                )}
              </div>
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
            {cartons.length > 0 && suggestedStart && suggestedStart !== start && (
              <p className="text-xs text-muted-foreground">
                Première étagère entièrement libre
                {lots[0]?.nextFree ? <> après le dernier placement</> : null} :{" "}
                <button type="button" className="font-mono underline" onClick={() => setStart(suggestedStart)}>
                  {suggestedStart}
                </button>
                . Les cases déjà occupées sont sautées au calcul ({occupied.size} case(s) occupée(s) dans le dépôt).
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

        {/* Contrôle */}
        {check && (
          <Card className={check.issues.some((i) => i.level === "error") ? "border-red-200" : check.issues.length ? "border-amber-200" : "border-emerald-200"}>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <PackageCheck className="h-4 w-4" /> Contrôle
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex flex-wrap gap-x-6 gap-y-1">
                <span>
                  <strong>{check.counts.boxes}</strong> colis dans la packing list
                  {control?.declaredCartons ? <> (annoncés : {control.declaredCartons})</> : null}
                </span>
                <span>
                  <strong>{check.counts.placed}</strong> rangé(s)
                </span>
                {check.counts.depot2 > 0 && (
                  <span>
                    <strong>{check.counts.depot2}</strong> au dépôt 2
                  </span>
                )}
                <span>
                  <strong>{check.counts.excluded + check.counts.otherFormat + check.counts.unplaced}</strong> à ranger à la main
                </span>
                <span>
                  <strong>{check.counts.piecesRead}</strong> pièces lues
                  {control?.declaredPieces ? <> (TOTAL : {control.declaredPieces})</> : null} = {check.counts.piecesPlaced} rangées +{" "}
                  {check.counts.piecesDepot2 > 0 && <>{check.counts.piecesDepot2} au dépôt 2 + </>}
                  {check.counts.piecesAside} de côté
                </span>
                <span>
                  <strong>
                    {check.groupsOk}/{check.groups}
                  </strong>{" "}
                  référence(s)-couleur(s) d&apos;un seul bloc, dans une seule colonne
                </span>
              </div>
              {check.issues.length === 0 ? (
                <p className="flex gap-2 text-emerald-700">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Tous les colis sont traités, aucune pièce ne manque
                  {control?.recap ? " (vérifié taille par taille avec le récapitulatif)" : ""}, et chaque référence-couleur est
                  groupée.
                </p>
              ) : (
                <ul className="space-y-1">
                  {check.issues.map((i, n) => (
                    <li key={n} className="flex gap-2">
                      <AlertTriangle className={`h-4 w-4 shrink-0 ${i.level === "error" ? "text-red-600" : "text-amber-600"}`} />
                      <span>
                        <strong className={i.level === "error" ? "text-red-700" : "text-amber-700"}>
                          {i.level === "error" ? "À corriger" : "À savoir"}
                        </strong>{" "}
                        — {i.message}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {control && !control.recap && control.declaredPieces == null && (
                <p className="text-xs text-muted-foreground">
                  Cette packing list n&apos;a ni ligne TOTAL ni récapitulatif : les pièces sont seulement comparées à la colonne Qty de
                  chaque ligne.
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {depot2Lines.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Warehouse className="h-4 w-4" /> Dépôt 2 — {check?.counts.depot2} carton(s)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p className="text-muted-foreground">
                Règle : 2 cartons maximum d&apos;un même produit-couleur-taille en rayon. Les cartons en plus (les plus grands
                numéros de colis) vont au dépôt 2. Ils sont dans la feuille de manutention (casier « DÉPÔT 2 »).
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-1.5 pr-3 font-medium">Référence</th>
                      <th className="py-1.5 pr-3 font-medium">Couleur</th>
                      <th className="py-1.5 pr-3 font-medium">Taille</th>
                      <th className="py-1.5 pr-3 font-medium">Colis</th>
                      <th className="py-1.5 pr-3 font-medium text-right">Pièces</th>
                    </tr>
                  </thead>
                  <tbody>
                    {depot2Lines.map((l) => (
                      <tr key={`${l.reference}|${l.colorCode}|${l.size}`} className="border-t">
                        <td className="py-1.5 pr-3 font-mono">{l.reference}</td>
                        <td className="py-1.5 pr-3 font-mono">{l.colorCode}</td>
                        <td className="py-1.5 pr-3">{l.size}</td>
                        <td className="py-1.5 pr-3 font-mono">CTN {l.boxes.join(", ")}</td>
                        <td className="py-1.5 pr-3 text-right">{l.pieces}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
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
                    Faites glisser un carton sur un autre pour les échanger, ou touchez un carton puis la case où le mettre. Les cases
                    grises sont déjà occupées ; un cadre orange ou rouge renvoie au contrôle.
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
                                  const other = !p ? occupiedBy.get(positionKey(slot)) : undefined;
                                  const flag = p ? flagged.get(p.box) : undefined;
                                  if (other)
                                    return (
                                      <div
                                        key={label}
                                        title={`${label} — déjà occupée${other.fileName ? ` : ${other.fileName}, CTN ${other.box} · ${other.reference}/${other.colorCode}` : " (saisie à la main)"}`}
                                        className={`w-24 rounded border bg-muted text-muted-foreground px-1.5 leading-tight flex items-center ${stack === 2 ? "h-10" : "h-14"}`}
                                      >
                                        <span className="text-[10px]">{other.box ? `occupé · CTN ${other.box}` : "occupé"}</span>
                                      </div>
                                    );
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
                                      } ${
                                        selected !== null && p?.box === selected
                                          ? "ring-2 ring-primary ring-offset-1"
                                          : flag === "error"
                                            ? "ring-2 ring-red-500"
                                            : flag === "warning"
                                              ? "ring-2 ring-amber-400"
                                              : ""
                                      }`}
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
                    <th className="py-1 pr-3 font-medium">Au dépôt</th>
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
                      <td className="py-1.5 pr-3 whitespace-nowrap">
                        {l.placedCount - l.releasedBoxes.length}
                        {l.releasedBoxes.length > 0 && <span className="text-muted-foreground"> ({l.releasedBoxes.length} sorti(s))</span>}
                      </td>
                      <td className="py-1.5">
                        <div className="flex justify-end gap-1">
                          {l.releasedBoxes.length < l.placedCount ? (
                            <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => releaseLot(l, false)} title="Tous les cartons sont sortis : libérer leurs cases">
                              <Warehouse className="h-4 w-4" /> Sorti
                            </Button>
                          ) : (
                            <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => releaseLot(l, true)} title="Les cartons sont encore au dépôt">
                              <Undo2 className="h-4 w-4" /> Remettre
                            </Button>
                          )}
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

        {/* Occupation */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Warehouse className="h-4 w-4" /> Étagères occupées
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              Les cartons des placements enregistrés occupent leurs cases jusqu&apos;à ce qu&apos;ils soient sortis (bouton « Sorti »
              dans la liste ci-dessus). Pour le stock déjà rangé avant l&apos;outil, marquez ses étagères comme occupées.
            </p>
            {occupancyByRow.length ? (
              <div className="flex flex-wrap gap-1.5">
                {occupancyByRow.map((r) => (
                  <span key={r.row} className="rounded border px-2 py-0.5 text-xs font-mono">
                    {r.row} : {r.used}/{r.total}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Aucune case occupée enregistrée pour l&apos;instant.</p>
            )}
            <div className="flex flex-wrap items-end gap-2">
              <label className="space-y-1">
                <span className="block text-xs text-muted-foreground">Étagères</span>
                <Input
                  value={rangeInput}
                  onChange={(e) => setRangeInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && changeRange("occupy")}
                  placeholder="ex. H01-H20, ou H"
                  className="h-9 w-44 font-mono"
                />
              </label>
              <Button size="sm" variant="outline" onClick={() => changeRange("occupy")} disabled={!rangeInput.trim()}>
                Marquer occupées
              </Button>
              <Button size="sm" variant="ghost" onClick={() => changeRange("free")} disabled={!rangeInput.trim()}>
                Libérer
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Une plage reste dans une seule allée : « H01-H20 », « HH12 », ou « H » pour toute l&apos;allée. Les cases occupées sont
              sautées au calcul et grisées sur les étagères.
            </p>
          </CardContent>
        </Card>

        {/* Plan du dépôt */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <MapIcon className="h-4 w-4" /> Plan du dépôt
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {planIsDefault ? (
              <p className="flex gap-2 text-muted-foreground">
                <MapIcon className="h-4 w-4 shrink-0" />
                Plan relevé par l&apos;équipe le 16/12/2026 ({plan.length} allées, A à QQ). Importez un fichier pour le
                remplacer si le dépôt change.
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
