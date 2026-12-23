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
  PackagePlus,
  X,
  MoveRight,
  Trash2,
  Undo2,
  Upload,
  Warehouse,
} from "lucide-react";
import { EMPSTK_FILE_NAME, toEmpStkCsv } from "@/lib/emplacement-stock";
import { sizeRank } from "@/lib/size-order";
import {
  computeWithReassort,
  fullWalk,
  insertWithShift,
  removeAndClose,
  type CarryMove,
  type ExistingCarton,
  type ReassortGroup,
  type ReassortStrategy,
} from "@/lib/placement-reassort";
import {
  boxLabel,
  checkPlacement,
  countBySku,
  majorityHeight,
  nextStockBox,
  stockCarton,
  stockMoves,
  withStockSizes,
  columnOf,
  columnsFrom,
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
  sizes?: string[] | null;
  at?: Slot | null;
  /** Carton d'un autre lot montré à sa case d'arrivée (déplacement pas encore validé). */
  moved?: boolean;
}

/** Réassort rangé avec le stock d'autres lots : choix par référence et déplacements à faire. */
interface ReassortState {
  choices: Record<string, ReassortStrategy>;
  groups: ReassortGroup[];
  moves: CarryMove[];
  /** Déplacements enregistrés dans les autres lots. */
  applied: boolean;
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
    reassort?: ReassortState | null;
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

/** Tailles à cocher : une seule, ou plusieurs pour un carton multi-tailles. */
function SizePicker({
  sizes,
  value,
  onChange,
  inStock,
}: {
  sizes: string[];
  value: string[];
  onChange: (sizes: string[]) => void;
  /** Pièces dispo par taille ; null si le stock est inconnu. */
  inStock: Record<string, number> | null;
}) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {sizes.map((sz) => {
        const on = value.includes(sz);
        return (
          <button
            key={sz}
            type="button"
            aria-pressed={on}
            title={inStock ? (inStock[sz] ? `${inStock[sz]} pièces dispo` : "0 dispo : stock prévendu ?") : undefined}
            onClick={() => onChange(on ? value.filter((s) => s !== sz) : [...value, sz])}
            className={`h-8 min-w-8 rounded-md border px-2 text-xs font-semibold ${
              on ? "border-primary bg-primary text-primary-foreground" : "bg-background"
            }`}
          >
            {sz}
          </button>
        );
      })}
    </span>
  );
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
  // Stock GestLog (synchro TIO) des produits de l'arrivage : « REF|COULEUR » → taille → pièces.
  const [stockLevels, setStockLevels] = useState<Record<string, Record<string, number>> | null>(null);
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
  // « new » : le carton en plus de la palette, en cours de glisser-déposer.
  const [dragged, setDragged] = useState<number | "new" | null>(null);
  const [reassort, setReassort] = useState<ReassortState | null>(null);
  // Carton en plus prêt à poser : référence-couleur (« REF|COL ») et taille ; armed = mode toucher.
  const [extra, setExtra] = useState<{ key: string; sizes: string[]; armed: boolean }>({ key: "", sizes: [], armed: false });
  // Grille « Stock restant » : carton multi-tailles en cours de saisie (une référence-couleur à la fois).
  const [multi, setMulti] = useState<{ key: string; sizes: string[] } | null>(null);
  // Grille « Stock restant » : toutes les tailles, même sans stock dispo à la vente (produits
  // permanents dont le stock réel est déjà prévendu dans TIO).
  const [allSizes, setAllSizes] = useState(false);
  // Références ajoutées à la main (absentes de la packing list) : « REF|COULEUR ».
  const [addedRefs, setAddedRefs] = useState<{ reference: string; colorCode: string }[]>([]);
  const [refQuery, setRefQuery] = useState("");
  const [refResults, setRefResults] = useState<{ reference: string; colorCode: string; colorLabel: string }[] | null>(null);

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
    // Déplacements du réassort pas encore validés : on montre les cartons à leur case d'arrivée.
    if (reassort && !reassort.applied) {
      const moving = reassort.moves.map((mv) => ({ mv, o: m.get(positionKey(mv.from)) }));
      for (const { mv, o } of moving) if (o?.lotId === mv.lotId && o.box === mv.box) m.delete(positionKey(mv.from));
      for (const { mv, o } of moving)
        if (o) m.set(positionKey(mv.to), { ...o, position: positionKey(mv.to), slot: slotLabel(mv.to), at: mv.to, moved: true });
    }
    return m;
  }, [occupancy, lotId, reassort]);
  // Cartons des autres lots (pour ranger un réassort avec eux) et cases saisies à la main.
  const existing = useMemo<ExistingCarton[]>(
    () =>
      occupancy
        .filter((o) => o.lotId && o.lotId !== lotId && o.at && o.box != null && o.reference && o.colorCode != null)
        .map((o) => ({
          lotId: o.lotId!,
          fileName: o.fileName,
          box: o.box!,
          reference: o.reference!,
          colorCode: o.colorCode!,
          sizes: o.sizes ?? [],
          slot: o.at!,
        })),
    [occupancy, lotId]
  );
  const manualOccupied = useMemo(() => new Set(occupancy.filter((o) => !o.lotId).map((o) => o.position)), [occupancy]);
  const alreadyInShelf = useMemo(() => countBySku(existing), [existing]);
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
      data: { heightCm, maxHolesPerColumn: maxHoles, texasJoined, cartons, excluded, control, placements, reassort },
    };
  }, [fileName, depot, season, start, stats, heightCm, maxHoles, texasJoined, cartons, excluded, control, placements, reassort]);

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
    setReassort(null);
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
    setStockLevels(null);
    setAddedRefs([]);
    setMulti(null);
    setExtra({ key: "", sizes: [], armed: false });
    setRefResults(null);
    setRefQuery("");
    setSizeInfo({ numeric: [], uncatalogued: [] });
    clearResult();
  };

  // ── Import de la packing list ──
  const fetchGrids = async (references: string[], merge = false): Promise<CatalogueGrids> => {
    const res = await fetch("/api/placement-depot/grilles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ references }),
    });
    if (!res.ok) throw new Error("Catalogue GestLog injoignable : impossible de vérifier les tailles. Réessayez.");
    const json = (await res.json()) as { grids: CatalogueGrids; stock?: Record<string, Record<string, number>> };
    if (merge) setStockLevels((s) => ({ ...(s ?? {}), ...(json.stock ?? {}) }));
    else setStockLevels(json.stock ?? null);
    return json.grids;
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
      const s = guessSeason(sheet) ?? guessSeason([[file.name]]) ?? guessSeason(refs.map((r) => [r]));
      if (s) setSeason(s);
      if (!start && suggestedStart) setStart(suggestedStart);
      toast.success(`${found.cartons.length} cartons lus${found.excluded.length ? `, ${found.excluded.length} mis de côté` : ""}.`);
    } catch (e) {
      toast.error(e instanceof Error && e.message.startsWith("Catalogue") ? e.message : "Fichier illisible : choisissez la packing list au format Excel.");
    }
  };


  const calculate = (choices: Record<string, ReassortStrategy> = reassort?.choices ?? {}) => {
    try {
      // Réassort déjà validé : les autres lots sont à jour, on repart de leur état réel.
      const r = computeWithReassort(cartons, {
        start,
        rows: plan,
        maxHolesPerColumn: maxHoles,
        existing,
        manual: manualOccupied,
        choices,
      });
      setHeightCm(r.heightCm);
      setPlacements(r.placements);
      setSelected(null);
      setReassort(
        r.reassort.groups.length ? { choices, groups: r.reassort.groups, moves: r.reassort.moves, applied: r.reassort.moves.length === 0 } : null
      );
      if (r.reassort.moves.length)
        toast.info(`Réassort : ${r.reassort.moves.length} carton(s) d'autres lots à déplacer pour faire de la place. Voir la carte Réassort.`);
      if (r.unplaced.length) toast.warning(`${r.unplaced.length} carton(s) sans place : le plan du dépôt est épuisé.`);
      if (r.depot2.length) toast.info(`${r.depot2.length} carton(s) en surplus (plus de 2 par taille) : à ranger au dépôt 2.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Calcul impossible");
    }
  };

  const chooseStrategy = (key: string, strategy: ReassortStrategy) => {
    if (reassort?.applied && reassort.moves.length)
      return void toast.error("Les déplacements sont déjà validés : le choix ne peut plus changer pour ce placement.");
    calculate({ ...(reassort?.choices ?? {}), [key]: strategy });
  };

  // Enregistre dans les autres lots les cartons déplacés au dépôt.
  const applyMoves = async () => {
    if (!reassort || reassort.applied) return;
    if (!window.confirm(`Les ${reassort.moves.length} carton(s) ont bien été déplacés au dépôt ? GestLog va mettre à jour leurs cases.`)) return;
    const res = await fetch("/api/placement-depot/deplacements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ moves: reassort.moves.map((m) => ({ lotId: m.lotId, box: m.box, from: m.from, to: m.to })) }),
    });
    if (!res.ok) return void toast.error((await res.json().catch(() => null))?.error ?? "Enregistrement impossible");
    setReassort({ ...reassort, applied: true });
    toast.success(`${reassort.moves.length} déplacement(s) enregistré(s).`);
    void loadOccupancy();
    void loadLots();
  };

  // ── Anciens cartons (stock restant au dépôt, réassort) ──
  const plCartons = useMemo(() => cartons.filter((c) => !c.stock), [cartons]);
  const stockGroups = useMemo(() => {
    const m = new Map<string, { reference: string; colorCode: string; sizes: string[]; added: boolean }>();
    // Produits de la packing list, puis ceux ajoutés à la main (ou déjà saisis sans être
    // dans la packing list : leurs anciens cartons les gardent dans la liste).
    for (const c of [...plCartons, ...cartons.filter((x) => x.stock)]) {
      const k = `${c.reference}|${c.colorCode}`;
      const e = m.get(k) ?? { reference: c.reference, colorCode: c.colorCode, sizes: [], added: !!c.stock };
      for (const sz of c.sizes) if (!e.sizes.includes(sz)) e.sizes.push(sz);
      m.set(k, e);
    }
    for (const r of addedRefs) {
      const k = `${r.reference}|${r.colorCode}`;
      if (!m.has(k)) m.set(k, { ...r, sizes: [], added: true });
    }
    // Anciens cartons déjà saisis : leur taille reste proposée (pour pouvoir les retirer).
    const typed = new Set(cartons.filter((c) => c.stock).flatMap((c) => c.sizes.map((sz) => `${c.reference}|${c.colorCode}|${sz}`)));
    // Grille du catalogue si on la connaît, sinon les tailles de la packing list. Par défaut,
    // seuls les produits et tailles dispo à la vente dans GestLog sont proposés (tous si le
    // stock est inconnu) ; « toutes les tailles » et les références ajoutées à la main ouvrent
    // la grille entière (stock prévendu des produits permanents).
    return [...m.entries()]
      .map(([key, e]) => {
        const grid = grids?.[e.reference]?.length ? grids[e.reference] : [...e.sizes].sort((a, b) => sizeRank(a) - sizeRank(b));
        const inStock = stockLevels?.[key] ?? {};
        const whole = !stockLevels || allSizes || e.added;
        return {
          key,
          ...e,
          inStock,
          sizes: whole ? grid : grid.filter((sz) => (inStock[sz] ?? 0) > 0 || typed.has(`${key}|${sz}`)),
        };
      })
      .filter((g) => g.sizes.length > 0)
      .sort((a, b) => Number(a.added) - Number(b.added));
  }, [plCartons, cartons, grids, stockLevels, allSizes, addedRefs]);

  // Recherche d'une référence du catalogue à ajouter à la grille (absente de la packing list).
  const searchRef = async () => {
    const q = refQuery.trim();
    if (q.length < 3) return void toast.error("Tape au moins 3 caractères de la référence.");
    const res = await fetch(`/api/placement-depot/produits?q=${encodeURIComponent(q)}`, { cache: "no-store" });
    if (!res.ok) return void toast.error("Catalogue GestLog injoignable : réessaie.");
    const json = (await res.json()) as { products: { reference: string; colorCode: string; colorLabel: string }[] };
    setRefResults(json.products);
    if (!json.products.length) toast.error(`Aucune référence du catalogue ne commence par « ${q.toUpperCase()} ».`);
  };

  const addRef = async (reference: string, colorCode: string) => {
    const key = `${reference}|${colorCode}`;
    if (stockGroups.some((g) => g.key === key)) return void toast.info(`${reference} · ${colorCode} est déjà dans la grille.`);
    try {
      const catalogue = await fetchGrids([reference], true);
      if (!catalogue[reference]?.length) return void toast.error(`${reference} n'a pas de grille de tailles dans le catalogue.`);
      setGrids((g) => ({ ...(g ?? {}), ...catalogue }));
      setAddedRefs((rs) => [...rs, { reference, colorCode }]);
      setRefResults(null);
      setRefQuery("");
      toast.success(`${reference} · ${colorCode} ajouté : tape ses cartons taille par taille.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Ajout impossible");
    }
  };
  // Places du dépôt dans l'ordre de rangement, sans les cases des autres lots : pour insérer
  // un carton au milieu en décalant les suivants.
  const freeWalk = useMemo(() => fullWalk(plan, stack).filter((s) => !occupiedBy.has(positionKey(s))), [plan, stack, occupiedBy]);
  const stockCount = useMemo(() => {
    const m = new Map<string, number>();
    // Cartons d'une seule taille : les multi-tailles sont listés à part, au bout de la ligne.
    for (const c of cartons) if (c.stock && c.sizes.length === 1) m.set(`${c.reference}|${c.colorCode}|${c.sizes[0]}`, (m.get(`${c.reference}|${c.colorCode}|${c.sizes[0]}`) ?? 0) + 1);
    return m;
  }, [cartons]);
  const stockTotal = cartons.length - plCartons.length;

  // Fixe le nombre d'anciens cartons d'une taille : on ajoute (sans casier, à ranger) ou on retire les derniers.
  const setStockCount = (reference: string, colorCode: string, size: string, n: number) => {
    const same = cartons.filter((c) => c.stock && c.reference === reference && c.colorCode === colorCode && c.sizes.length === 1 && c.sizes[0] === size);
    const want = Math.max(0, Math.min(50, Math.floor(n) || 0));
    if (want === same.length) return;
    if (want > same.length) {
      const added: Carton[] = [];
      let box = nextStockBox(cartons);
      for (let i = same.length; i < want; i++) added.push(stockCarton(box--, reference, colorCode, [size], majorityHeight(cartons)));
      setCartons((cs) => [...cs, ...added]);
    } else {
      const gone = same.slice(want).map((c) => c.box);
      setCartons((cs) => cs.filter((c) => !gone.includes(c.box)));
      setPlacements((ps) => gone.reduce((acc, b) => removeAndClose(acc, b, freeWalk), ps));
    }
  };

  // Ajoute un ancien carton multi-tailles depuis la grille (sans casier : à ranger au prochain calcul).
  const addMulti = (reference: string, colorCode: string) => {
    if (!multi || multi.sizes.length < 2) return void toast.error("Coche au moins deux tailles (pour une seule, tape le nombre dans la grille).");
    const c = stockCarton(nextStockBox(cartons), reference, colorCode, multi.sizes, majorityHeight(cartons));
    setCartons((cs) => [...cs, c]);
    setMulti(null);
    toast.success(`${boxLabel(c.box)} (${reference}/${colorCode} · ${c.sizes.join("/")}) ajouté : clique sur Recalculer pour le ranger.`);
  };

  // Change les tailles d'un ancien carton déjà saisi ; il garde sa case.
  const setStockSizes = (box: number, sizes: string[]) => {
    if (!sizes.length) return void toast.error("Un carton a au moins une taille : retire-le s'il n'existe pas.");
    setCartons((cs) => withStockSizes(cs, box, sizes));
    setPlacements((ps) => withStockSizes(ps, box, sizes));
  };

  // Retire un ancien carton (erreur de saisie) ; s'il avait été glissé au milieu, les suivants reculent.
  const removeStock = (box: number) => {
    setCartons((cs) => cs.filter((c) => c.box !== box));
    setPlacements((ps) => removeAndClose(ps, box, freeWalk));
    setSelected(null);
    toast.success(`${boxLabel(box)} retiré.`);
  };

  // Pose le carton en plus de la palette sur une case libre.
  const dropExtra = (slot: Slot) => {
    const g = stockGroups.find((x) => x.key === extra.key);
    if (!g || !extra.sizes.length) return void toast.error("Choisis d'abord la référence-couleur et la taille du carton en plus.");
    const label = slotLabel(slot);
    if (occupiedBy.get(positionKey(slot))) return void toast.error(`${label} est occupée par un autre lot : choisis une autre case.`);
    const c = stockCarton(nextStockBox(cartons), g.reference, g.colorCode, extra.sizes, majorityHeight(cartons));
    const placed: Placement = { box: c.box, reference: c.reference, colorCode: c.colorCode, sizes: c.sizes, pieces: 0, slot, stock: true };
    const taken = placements.some((p) => slotLabel(p.slot) === label);
    // Case prise par ce placement : on insère et les cartons suivants avancent d'une case.
    const next = taken ? insertWithShift(placements, placed, slot, freeWalk) : [...placements, placed];
    if (!next) return void toast.error("Plus de case libre après celle-ci dans le dépôt : impossible de décaler les cartons.");
    const shifted = taken ? next.filter((p) => p.box !== c.box && placements.find((q) => q.box === p.box)?.slot !== p.slot).length : 0;
    setCartons((cs) => [...cs, c]);
    setPlacements(next);
    setExtra((x) => ({ ...x, armed: false }));
    toast.success(
      `${boxLabel(c.box)} (${g.reference}/${g.colorCode} · ${c.sizes.join("/")}) posé en ${label}${shifted ? ` : ${shifted} carton(s) décalé(s) d'une case` : ""}.`
    );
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

  const onCellClick = (label: string, occupant: Placement | undefined, slot: Slot) => {
    if (extra.armed) return dropExtra(slot);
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
            alreadyInShelf,
            reassort: reassort ? new Map(reassort.groups.filter((g) => g.strategy).map((g) => [g.key, g.note])) : undefined,
          })
        : null,
    [cartons, excluded, control, placements, heightCm, start, plan, occupied, maxHoles, grids, alreadyInShelf, reassort]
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
    if (reassort?.moves.length) {
      const mv = XLSX.utils.aoa_to_sheet([
        ["Ordre", "Carton", "Placement", "Référence", "Couleur", "Taille(s)", "De", "Vers"],
        ...reassort.moves.map((m, i) => [
          i + 1,
          boxLabel(m.box),
          m.fileName ?? "",
          m.reference,
          m.colorCode,
          m.sizes.join("/"),
          slotLabel(m.from),
          slotLabel(m.to),
        ]),
      ]);
      mv["!cols"] = [{ wch: 6 }, { wch: 10 }, { wch: 28 }, { wch: 18 }, { wch: 8 }, { wch: 10 }, { wch: 10 }, { wch: 10 }];
      XLSX.utils.book_append_sheet(wb, mv, "Déplacements (avant)");
    }
    const moves = stockMoves(placements, check?.depot2 ?? []);
    if (moves.length) {
      const old = XLSX.utils.aoa_to_sheet([
        ["Ancien carton", "Référence", "Couleur", "Taille", "Ranger en"],
        ...moves.map((m) => [boxLabel(m.box), m.reference, m.colorCode, m.size, m.location]),
      ]);
      old["!cols"] = [{ wch: 12 }, { wch: 18 }, { wch: 8 }, { wch: 8 }, { wch: 12 }];
      XLSX.utils.book_append_sheet(wb, old, "Anciens cartons");
    }
    if (depot2Lines.length) {
      const d2 = XLSX.utils.aoa_to_sheet([
        ["Référence", "Couleur", "Taille", "Cartons", "N° Colis", "Pièces"],
        ...depot2Lines.map((l) => [l.reference, l.colorCode, l.size, l.boxes.length, l.boxes.map(boxLabel).join(", "), l.pieces]),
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
            .map((p) => (p ? `${boxLabel(p.box)} · ${p.sizes.join("/")}` : "—"))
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

  const exportTexas = () => {
    const lines = placementEmpStkLines(placements, { depot, joined: texasJoined });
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
      setStockLevels(null);
      setAddedRefs([]);
      setMulti(null);
      setExtra({ key: "", sizes: [], armed: false });
      setRefResults(null);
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
      setReassort(lot.data.reassort ?? null);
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
                  <strong>{fileName}</strong> — {plCartons.length} carton(s) à ranger
                  {stockTotal > 0 && <> + {stockTotal} ancien(s)</>}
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
                    : sizeInfo.numeric.length === new Set(plCartons.map((c) => c.reference)).size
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
              <details className="text-sm rounded-md border px-3 py-2" open={stockTotal > 0}>
                <summary className="cursor-pointer font-medium">
                  Stock restant au dépôt (réassort){stockTotal > 0 ? ` — ${stockTotal} ancien(s) carton(s)` : ""}
                </summary>
                <div className="mt-2 space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Par défaut, seuls les produits et tailles <strong>dispo à la vente dans GestLog</strong> sont listés (le chiffre
                    gris = pièces dispo). Tape le nombre de cartons qui restent au dépôt, taille par taille (un carton entamé compte
                    pour un carton). GestLog les range avec les nouveaux, au milieu de leur référence, et les garde en rayon en
                    premier : les nouveaux cartons en trop partent au dépôt 2. Après une modification, clique sur{" "}
                    <strong>Recalculer</strong>.
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <label className="flex items-center gap-2 text-xs">
                      <Switch checked={allSizes} onCheckedChange={setAllSizes} />
                      Toutes les tailles (stock déjà prévendu)
                    </label>
                    <form
                      className="flex items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void searchRef();
                      }}
                    >
                      <Input
                        value={refQuery}
                        onChange={(e) => setRefQuery(e.target.value.toUpperCase())}
                        placeholder="Ajouter une référence (ex. SMD201)"
                        className="h-8 w-56 font-mono text-xs"
                      />
                      <Button type="submit" size="sm" variant="outline" className="h-8">
                        <PackagePlus className="h-4 w-4 mr-1" />
                        Chercher
                      </Button>
                    </form>
                  </div>
                  {refResults && refResults.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">Couleur à ajouter :</span>
                      {refResults.map((r) => (
                        <Button
                          key={`${r.reference}|${r.colorCode}`}
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-7 font-mono text-xs"
                          onClick={() => void addRef(r.reference, r.colorCode)}
                        >
                          {r.reference} · {r.colorCode}
                          {r.colorLabel ? <span className="ml-1 font-sans text-muted-foreground">{r.colorLabel}</span> : null}
                        </Button>
                      ))}
                      <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setRefResults(null)}>
                        Fermer
                      </Button>
                    </div>
                  )}
                  {stockGroups.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                      Aucun produit de l&apos;arrivage n&apos;est dispo à la vente : active « Toutes les tailles » ou ajoute une
                      référence.
                    </p>
                  )}
                  <div className="overflow-x-auto">
                    <table className="text-sm">
                      <tbody>
                        {stockGroups.map((g) => (
                          <tr key={g.key} className="border-t align-bottom">
                            <td className="py-1.5 pr-3 font-mono whitespace-nowrap">
                              {g.reference} · {g.colorCode}
                              {g.added && <span className="block font-sans text-[11px] text-muted-foreground">hors packing list</span>}
                              {stockLevels &&
                                cartons.some((c) => c.stock && `${c.reference}|${c.colorCode}` === g.key && c.sizes.some((sz) => !g.inStock[sz])) && (
                                <span className="block font-sans text-[11px] text-amber-700">
                                  carton sur une taille non dispo à la vente : stock prévendu ? à vérifier
                                </span>
                              )}
                            </td>
                            {g.sizes.map((sz) => {
                              const n = stockCount.get(`${g.key}|${sz}`) ?? 0;
                              // Taille non dispo à la vente dans GestLog : possible (stock prévendu), mais un carton
                              // saisi dessus est signalé en orange pour vérification.
                              const noStock = !!stockLevels && !g.inStock[sz];
                              return (
                                <td key={sz} className="py-1.5 pr-1">
                                  <span className={`block text-[10px] text-center ${noStock && n ? "text-amber-700" : "text-muted-foreground"}`}>
                                    {sz}
                                    {g.inStock[sz] ? <span className="block">{g.inStock[sz]} pc</span> : noStock ? <span className="block">0 dispo</span> : null}
                                  </span>
                                  <Input
                                    type="number"
                                    min={0}
                                    max={50}
                                    value={n || ""}
                                    placeholder="0"
                                    onChange={(e) => setStockCount(g.reference, g.colorCode, sz, Number(e.target.value))}
                                    title={noStock ? "Rien de dispo à la vente dans GestLog pour cette taille (stock prévendu ?) : vérifie ce carton." : undefined}
                                    className={`h-8 w-12 px-1 text-center ${n ? "font-semibold" : ""} ${
                                      noStock && n ? "border-amber-500 bg-amber-50 text-amber-800" : n ? "border-primary" : ""
                                    }`}
                                  />
                                </td>
                              );
                            })}
                            <td className="py-1.5 pl-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {cartons
                                  .filter((c) => c.stock && c.sizes.length > 1 && `${c.reference}|${c.colorCode}` === g.key)
                                  .map((c) => (
                                    <span key={c.box} className="inline-flex h-8 items-center gap-1 rounded-md border border-primary px-2 text-xs font-semibold">
                                      {boxLabel(c.box)} · {c.sizes.join("/")}
                                      <button
                                        type="button"
                                        title="Retirer ce carton multi-tailles"
                                        onClick={() => removeStock(c.box)}
                                        className="text-muted-foreground hover:text-red-600"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </span>
                                  ))}
                                {multi?.key === g.key ? (
                                  <>
                                    <SizePicker
                                      sizes={g.sizes}
                                      value={multi.sizes}
                                      inStock={stockLevels ? g.inStock : null}
                                      onChange={(sizes) => setMulti({ key: g.key, sizes })}
                                    />
                                    <Button type="button" size="sm" className="h-8" onClick={() => addMulti(g.reference, g.colorCode)}>
                                      Ajouter
                                    </Button>
                                    <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => setMulti(null)}>
                                      Annuler
                                    </Button>
                                  </>
                                ) : (
                                  g.sizes.length > 1 && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="h-8 whitespace-nowrap text-xs"
                                      onClick={() => setMulti({ key: g.key, sizes: [] })}
                                    >
                                      + Multi-tailles
                                    </Button>
                                  )
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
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
                <Button onClick={() => calculate()} disabled={!startOk || !plan.length} className="gap-2">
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
                        <td className="py-1.5 pr-3 font-mono">{l.boxes.map(boxLabel).join(", ")}</td>
                        <td className="py-1.5 pr-3 text-right">{l.pieces}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}

        {reassort && reassort.groups.length > 0 && (
          <Card className={reassort.applied ? "" : "border-amber-300"}>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <MoveRight className="h-4 w-4" /> Réassort — rangé avec le stock déjà au dépôt
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                Ces produits sont déjà en rayon (placements précédents). Leurs nouveaux cartons les rejoignent : soit on{" "}
                <strong>décale</strong> les cartons qui suivent pour faire de la place au milieu, soit on <strong>déplace</strong> tout
                le groupe vers des cases libres. Choisis ce qui demande le moins de manutention.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-1.5 pr-3 font-medium">Produit</th>
                      <th className="py-1.5 pr-3 font-medium">Déjà en rayon</th>
                      <th className="py-1.5 pr-3 font-medium">Nouveaux</th>
                      <th className="py-1.5 pr-3 font-medium">Comment</th>
                      <th className="py-1.5 pr-3 font-medium">Étagères</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reassort.groups.map((g) => (
                      <tr key={g.key} className="border-t">
                        <td className="py-1.5 pr-3 font-mono">
                          {g.reference} · {g.colorCode}
                        </td>
                        <td className="py-1.5 pr-3">{g.existing}</td>
                        <td className="py-1.5 pr-3">{g.added}</td>
                        <td className="py-1.5 pr-3">
                          {g.strategy ? (
                            <select
                              value={g.strategy}
                              disabled={reassort.applied && reassort.moves.length > 0}
                              onChange={(e) => chooseStrategy(g.key, e.target.value as ReassortStrategy)}
                              className="h-8 rounded-md border bg-background px-2 text-sm"
                            >
                              {g.shiftMoves !== null && (
                                <option value="decaler">Faire de la place au milieu ({g.shiftMoves} carton(s) à décaler)</option>
                              )}
                              {g.relocateMoves !== null && (
                                <option value="deplacer">Déplacer le groupe ({g.relocateMoves} carton(s) à déplacer)</option>
                              )}
                            </select>
                          ) : (
                            <span className="text-amber-700">Plus de place : rangé comme un nouveau produit</span>
                          )}
                        </td>
                        <td className="py-1.5 pr-3 font-mono">{g.where || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {reassort.moves.length > 0 && (
                <>
                  <details>
                    <summary className="cursor-pointer">
                      {reassort.moves.length} carton(s) d&apos;autres placements à déplacer, <strong>avant</strong> de ranger
                      l&apos;arrivage (dans cet ordre, aussi dans la feuille de manutention)
                    </summary>
                    <ol className="mt-2 space-y-0.5 list-decimal pl-6 font-mono text-xs">
                      {reassort.moves.map((m) => (
                        <li key={`${m.lotId}|${m.box}`}>
                          {boxLabel(m.box)} ({m.reference}/{m.colorCode} {m.sizes.join("/")}) : {slotLabel(m.from)} → {slotLabel(m.to)}
                          {m.fileName ? <span className="text-muted-foreground"> — {m.fileName}</span> : null}
                        </li>
                      ))}
                    </ol>
                  </details>
                  {reassort.applied ? (
                    <p className="flex gap-2 text-emerald-700">
                      <CheckCircle2 className="h-4 w-4 shrink-0" /> Déplacements validés : les autres placements sont à jour.
                    </p>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3">
                      <Button onClick={applyMoves} className="gap-2">
                        <CheckCircle2 className="h-4 w-4" /> Valider les déplacements ({reassort.moves.length})
                      </Button>
                      <span className="text-xs text-muted-foreground">
                        Une fois les cartons déplacés au dépôt. En attendant, ils apparaissent en gris à leur nouvelle case (« déplacé »).
                      </span>
                    </div>
                  )}
                </>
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
                    Faites glisser un carton sur un autre pour les échanger, ou touchez un carton puis la case où le mettre. Les cases
                    grises sont déjà occupées ; un cadre orange ou rouge renvoie au contrôle.
                  </p>
                  {stockGroups.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm">
                      <span className="font-medium">Carton en plus</span>
                      <select
                        value={extra.key}
                        onChange={(e) => setExtra({ key: e.target.value, sizes: [], armed: false })}
                        className="h-8 rounded-md border bg-background px-2 text-sm font-mono"
                      >
                        <option value="">Référence-couleur…</option>
                        {stockGroups.map((g) => (
                          <option key={g.key} value={g.key}>
                            {g.reference} · {g.colorCode}
                          </option>
                        ))}
                      </select>
                      <SizePicker
                        sizes={stockGroups.find((x) => x.key === extra.key)?.sizes ?? []}
                        value={extra.sizes}
                        inStock={stockLevels ? (stockLevels[extra.key] ?? {}) : null}
                        onChange={(sizes) => setExtra((x) => ({ ...x, sizes, armed: false }))}
                      />
                      <button
                        type="button"
                        draggable={!!(extra.key && extra.sizes.length)}
                        disabled={!extra.key || !extra.sizes.length}
                        onDragStart={() => setDragged("new")}
                        onDragEnd={() => setDragged(null)}
                        onClick={() => setExtra((x) => ({ ...x, armed: !x.armed }))}
                        className={`flex items-center gap-1.5 rounded border-2 border-dashed px-3 h-8 text-xs font-semibold ${
                          extra.key && extra.sizes.length ? "cursor-grab bg-background" : "opacity-50"
                        } ${extra.armed ? "ring-2 ring-primary ring-offset-1" : ""}`}
                      >
                        <PackagePlus className="h-4 w-4" />
                        {extra.armed ? "Touche une case…" : "Glisse-moi sur une case"}
                      </button>
                      <span className="text-xs text-muted-foreground">
                        Un ancien carton déjà au dépôt : coche une taille, ou plusieurs s&apos;il est mélangé. Sur une case vide, il s&apos;y pose ; sur un carton, il prend sa place et les
                        cartons suivants avancent d&apos;une case. La croix sur un carton en pointillé le retire.
                      </span>
                    </div>
                  )}
                  {selected !== null && selected < 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span>
                        <strong>{boxLabel(selected)}</strong> sélectionné (ancien carton). Tailles :
                      </span>
                      {(() => {
                        const c = cartons.find((x) => x.box === selected);
                        const key = c ? `${c.reference}|${c.colorCode}` : "";
                        return c ? (
                          <SizePicker
                            sizes={stockGroups.find((g) => g.key === key)?.sizes ?? c.sizes}
                            value={c.sizes}
                            inStock={stockLevels ? (stockLevels[key] ?? {}) : null}
                            onChange={(sizes) => setStockSizes(c.box, sizes)}
                          />
                        ) : null;
                      })()}
                      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => removeStock(selected)}>
                        <Trash2 className="h-4 w-4" /> Retirer ce carton
                      </Button>
                    </div>
                  )}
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
                                        title={`${label} — déjà occupée${other.fileName && other.box ? ` : ${other.fileName}, ${boxLabel(other.box)} · ${other.reference}/${other.colorCode}` : " (saisie à la main)"}`}
                                        className={`w-24 rounded border bg-muted text-muted-foreground px-1.5 leading-tight flex items-center ${stack === 2 ? "h-10" : "h-14"}`}
                                      >
                                        <span className="text-[10px]">
                                          {other.moved ? "déplacé · " : "occupé · "}
                                          {other.box ? boxLabel(other.box) : ""}
                                          {other.reference ? <span className="block truncate">{other.reference}</span> : null}
                                        </span>
                                      </div>
                                    );
                                  return (
                                    <button
                                      key={label}
                                      type="button"
                                      title={
                                        p
                                          ? `${label} — ${boxLabel(p.box)} · ${p.reference}/${p.colorCode} · ${p.sizes.join("/")}${p.stock ? " · ancien carton (stock restant)" : ` · ${p.pieces} pièces`}`
                                          : `${label} — vide`
                                      }
                                      draggable={!!p}
                                      onDragStart={() => p && setDragged(p.box)}
                                      onDragEnd={() => setDragged(null)}
                                      onDragOver={(e) => e.preventDefault()}
                                      onDrop={(e) => {
                                        e.preventDefault();
                                        if (dragged === "new") dropExtra(slot);
                                        else if (dragged !== null && dragged !== p?.box) move(dragged, label);
                                        setDragged(null);
                                      }}
                                      onClick={() => onCellClick(label, p, slot)}
                                      style={p ? tint(idx) : undefined}
                                      className={`w-24 rounded border text-left px-1.5 leading-tight ${stack === 2 ? "h-10" : "h-14"} ${
                                        p ? `cursor-grab ${p.stock ? "border-dashed border-2 border-foreground/40" : ""}` : "border-dashed text-muted-foreground"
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
                                          {p.stock && (
                                            <span
                                              role="button"
                                              tabIndex={0}
                                              title="Retirer ce carton en plus"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                removeStock(p.box);
                                              }}
                                              onKeyDown={(e) => {
                                                if (e.key === "Enter") {
                                                  e.stopPropagation();
                                                  removeStock(p.box);
                                                }
                                              }}
                                              className="float-right -mr-1 rounded p-0.5 text-foreground/60 hover:bg-red-100 hover:text-red-600"
                                            >
                                              <X className="h-3.5 w-3.5" />
                                            </span>
                                          )}
                                          <span className={`block text-xs font-semibold ${p.stock ? "italic" : ""}`}>{boxLabel(p.box)}</span>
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
                              <td className="py-1 pr-3 whitespace-nowrap">
                                {p.stock ? (
                                  <span className="inline-flex items-center gap-1 italic">
                                    {boxLabel(p.box)}
                                    <button
                                      type="button"
                                      title="Retirer cet ancien carton"
                                      onClick={() => removeStock(p.box)}
                                      className="text-muted-foreground hover:text-red-600"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </span>
                                ) : (
                                  p.box
                                )}
                              </td>
                              <td className="py-1 pr-3 font-mono">{p.reference}</td>
                              <td className="py-1 pr-3 font-mono">{p.colorCode}</td>
                              <td className="py-1 pr-3">{p.sizes.join("/")}</td>
                              <td className="py-1 pr-3">{p.stock ? "—" : p.pieces}</td>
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
                <Button variant="outline" onClick={exportTexas} className="gap-2">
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
