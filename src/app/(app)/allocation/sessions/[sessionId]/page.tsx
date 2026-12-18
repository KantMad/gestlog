"use client";

import { useEffect, useState, useMemo, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Topbar } from "@/components/layout/topbar";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { brandsOf } from "@/lib/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ArrowLeft, Search, Users, Package, ArrowDown, CheckCircle, Pencil, Barcode, X, Tag, PackageX, Store } from "lucide-react";
import { cn, sumQuantities, formatNumber, type SizeQuantities } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { leftoverSheets, type LeftoverRow } from "@/lib/allocation/leftover";
import { buildByStoreSheets } from "@/lib/allocation/by-store";

interface SessionLine {
  id: string;
  clientId: string | null;
  clientName: string;
  productId: string;
  clientCode: string;
  productReference: string;
  productColor: string;
  productColorLabel: string;
  sizeScale: string[];
  original: SizeQuantities;
  allocated: SizeQuantities;
  reduced: SizeQuantities;
  reductionReason: string;
  status: string;
  isManualAdjustment: boolean;
}

interface SupplierEntry {
  id: string;
  code: string;
  name: string;
}

interface SessionMeta {
  id: string;
  seasonId: string;
  seasonName: string;
  status: string;
  notes: string | null;
  sessionDate: string;
  kind?: string;
  productionForecastId?: string | null;
  productionForecastName?: string | null;
  basedOnSessionId?: string | null;
}

const STATUS_LABEL: Record<string, string> = {
  VALIDATED: "Validé",
  PREVISIONNEL: "Prévisionnel (prod)",
  SIMULATION: "Simulation",
  CANCELLED: "Annulé",
  LIVRABLE: "Livrable",
  EN_ATTENTE: "En attente",
  ANNULE: "Annulé",
};

// Détail taille par taille : l'alloué, et la quantité commandée en dessous quand elle
// diffère (même convention que l'écran Répartition — on ne barre rien, c'est illisible).
function SizeDetail({ line }: { line: SessionLine }) {
  const sizes = line.sizeScale.length
    ? line.sizeScale
    : [...new Set([...Object.keys(line.original), ...Object.keys(line.allocated)])];
  const shown = sizes.filter((s) => (line.original[s] || 0) > 0 || (line.allocated[s] || 0) > 0);
  if (shown.length === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1">
      {shown.map((size) => {
        const orig = line.original[size] || 0;
        const alloc = line.allocated[size] || 0;
        return (
          <span key={size} className="inline-flex items-baseline gap-1 text-xs">
            <span className="text-muted-foreground">{size}</span>
            <span
              className={cn(
                "font-medium tabular-nums",
                alloc < orig && "text-red-600",
                alloc > orig && "text-emerald-600"
              )}
            >
              {alloc}
            </span>
            {alloc !== orig && (
              <span className="text-[10px] text-muted-foreground tabular-nums">/{orig}</span>
            )}
          </span>
        );
      })}
    </div>
  );
}

export default function AllocationSessionDetailPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = use(params);
  const router = useRouter();
  const [session, setSession] = useState<SessionMeta | null>(null);
  const [lines, setLines] = useState<SessionLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [eansByProduct, setEansByProduct] = useState<Record<string, Record<string, string>>>({});
  const [supplierIdsByProduct, setSupplierIdsByProduct] = useState<Record<string, string[]>>({});
  const [suppliers, setSuppliers] = useState<SupplierEntry[]>([]);
  // Périmètre de l'EXPORT uniquement : la session est un instantané figé, filtrer ici ne
  // touche donc jamais au calcul de la répartition. Vide = tout.
  const [exportSuppliers, setExportSuppliers] = useState<string[]>([]);
  const [exportClients, setExportClients] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<"client" | "product">("client");
  const [leftoverLoading, setLeftoverLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/allocation/sessions/${sessionId}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Erreur");
        setSession(data.session);
        setLines(data.lines || []);
        setEansByProduct(data.eansByProduct || {});
        setSupplierIdsByProduct(data.supplierIdsByProduct || {});
        setSuppliers(data.suppliers || []);
        setError(null);
      })
      .catch((e) => setError(String(e instanceof Error ? e.message : e)))
      .finally(() => setLoading(false));
  }, [sessionId]);

  // Insensible à la casse ET aux accents (« cote » trouve « Côté ville »).
  const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const filtered = useMemo(() => {
    const q = norm(search.trim());
    const rows = q
      ? lines.filter(
          (l) =>
            norm(l.clientName).includes(q) ||
            norm(l.productReference).includes(q) ||
            norm(l.productColor).includes(q)
        )
      : [...lines];
    // Boutique par ORDRE ALPHABÉTIQUE, puis référence et couleur (même ordre que l'écran
    // de répartition) — la base renvoie les lignes dans l'ordre d'insertion.
    const cmp = (a: string, b: string) =>
      a.localeCompare(b, "fr", { sensitivity: "base", numeric: true });
    return rows.sort(
      (a, b) =>
        cmp(a.clientName, b.clientName) ||
        cmp(a.productReference, b.productReference) ||
        cmp(a.productColor, b.productColor)
    );
  }, [lines, search]);

  // Regroupement (même logique que l'écran Répartition) : par boutique ou par produit.
  // Les groupes ET les lignes internes sont triés par ordre alphabétique.
  const groups = useMemo(() => {
    const cmp = (a: string, b: string) =>
      a.localeCompare(b, "fr", { sensitivity: "base", numeric: true });
    const m = new Map<string, { label: string; sub: string; lines: SessionLine[] }>();
    for (const l of filtered) {
      const key = viewMode === "client" ? l.clientId || l.clientName : l.productId;
      const label = viewMode === "client" ? l.clientName : l.productReference;
      const sub = viewMode === "client" ? l.clientCode : l.productColor;
      if (!m.has(key)) m.set(key, { label, sub, lines: [] });
      m.get(key)!.lines.push(l);
    }
    for (const g of m.values()) {
      g.lines.sort((a, b) =>
        viewMode === "client"
          ? cmp(a.productReference, b.productReference) || cmp(a.productColor, b.productColor)
          : cmp(a.clientName, b.clientName)
      );
    }
    return [...m.values()].sort((a, b) => cmp(a.label, b.label) || cmp(a.sub, b.sub));
  }, [filtered, viewMode]);

  // Marques réparties dans cette session, déduites du préfixe des références
  // (TH → TDH, CC → Country Classic, sinon MCS). Calculé ici : les lignes sont déjà
  // chargées, inutile de redemander au serveur ce que l'écran a sous la main.
  const brands = useMemo(() => brandsOf(lines.map((l) => l.productReference)), [lines]);

  const totals = useMemo(() => {
    const original = lines.reduce((s, l) => s + sumQuantities(l.original), 0);
    const allocated = lines.reduce((s, l) => s + sumQuantities(l.allocated), 0);
    return {
      original,
      allocated,
      clients: new Set(lines.map((l) => l.clientId)).size,
      products: new Set(lines.map((l) => l.productId)).size,
      manual: lines.filter((l) => l.isManualAdjustment).length,
    };
  }, [lines]);

  const delta = totals.allocated - totals.original;

  // Boutiques présentes dans la session (pour le sélecteur d'export).
  const clientsInSession = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of lines) if (l.clientId) m.set(l.clientId, l.clientName);
    return [...m.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }, [lines]);

  // Lignes retenues pour l'export (périmètre fournisseur / boutique). Vide = tout.
  const exportLines = useMemo(() => {
    return lines.filter((l) => {
      if (exportClients.length > 0 && (!l.clientId || !exportClients.includes(l.clientId))) return false;
      if (exportSuppliers.length > 0) {
        const sups = supplierIdsByProduct[l.productId] || [];
        if (!sups.some((x) => exportSuppliers.includes(x))) return false;
      }
      return true;
    });
  }, [lines, exportClients, exportSuppliers, supplierIdsByProduct]);

  // Rouvre la session dans l'écran de répartition pour la modifier. On rejoue l'ALLOUÉ de
  // la session (pas un recalcul) : l'écran cible utilise le même chemin que l'import de
  // fichier EAN. Revalider créera une NOUVELLE session (l'originale reste, comme trace).
  const reopenForEditing = () => {
    if (!session) return;
    const rows: { clientCode: string; reference: string; color: string; size: string; qty: number }[] = [];
    for (const l of lines) {
      for (const [size, qty] of Object.entries(l.allocated)) {
        if (!qty || qty <= 0) continue;
        rows.push({ clientCode: l.clientCode, reference: l.productReference, color: l.productColor, size, qty });
      }
    }
    if (rows.length === 0) {
      toast.error("Rien à reprendre : aucune quantité allouée dans cette session.");
      return;
    }
    try {
      sessionStorage.setItem(
        "gestlog:allocation:reopen",
        // sessionId : la revalidation mettra à jour CETTE session (pas de doublon).
        // productionForecastId : une répartition PROD se reprend sur son fichier de prod.
        JSON.stringify({
          seasonId: session.seasonId,
          sessionId: session.id,
          rows,
          productionForecastId: session.status === "PREVISIONNEL" ? session.productionForecastId ?? null : null,
        })
      );
    } catch {
      toast.error("Impossible de préparer la reprise (stockage indisponible).");
      return;
    }
    router.push("/allocation");
  };

  // Fichier EAN / quantité de la session VALIDÉE (mêmes colonnes que l'export de simulation).
  const exportEanFile = () => {
    const rows: Record<string, string | number>[] = [];
    let missing = 0;
    for (const l of exportLines) {
      if (l.status === "ANNULE") continue;
      const eans = eansByProduct[l.productId] || {};
      for (const [size, qty] of Object.entries(l.allocated)) {
        if (!qty || qty <= 0) continue;
        const ean = eans[size];
        if (!ean) missing++;
        rows.push({
          Boutique: l.clientName,
          "Code boutique": l.clientCode,
          Référence: l.productReference,
          Couleur: l.productColor,
          "Libellé couleur": l.productColorLabel || "",
          Taille: size,
          EAN: ean || `MANQUANT_${l.productReference}_${l.productColor}_${size}`,
          Quantité: qty,
        });
      }
    }
    if (rows.length === 0) {
      toast.error("Aucune quantité allouée à exporter", {
        description:
          exportSuppliers.length || exportClients.length
            ? "Le périmètre choisi ne contient aucune ligne allouée."
            : undefined,
      });
      return;
    }
    rows.sort(
      (a, b) =>
        String(a.Boutique).localeCompare(String(b.Boutique), "fr") ||
        String(a.Référence).localeCompare(String(b.Référence), "fr") ||
        String(a.Couleur).localeCompare(String(b.Couleur), "fr")
    );
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "EAN");
    const jour = session ? new Date(session.sessionDate).toISOString().slice(0, 10) : "";
    XLSX.writeFile(wb, `repartition_validee_EAN_${session?.seasonName || ""}_${jour}.xlsx`);
    if (missing > 0) {
      toast.warning(`${missing} ligne(s) sans EAN au référentiel (marquées « MANQUANT_… »)`);
    }
  };

  // Export PAR BOUTIQUE : un onglet récapitulatif + un onglet par boutique avec ce qui lui
  // a été réparti (taille par taille, EAN). Périmètre d'export (fournisseurs / boutiques) appliqué.
  const exportByStoreFile = () => {
    const { sheets, storeCount, total, missingEans } = buildByStoreSheets(exportLines, eansByProduct);
    if (storeCount === 0) {
      toast.error("Aucune quantité allouée à exporter", {
        description:
          exportSuppliers.length || exportClients.length
            ? "Le périmètre choisi ne contient aucune ligne allouée."
            : undefined,
      });
      return;
    }
    const wb = XLSX.utils.book_new();
    for (const sh of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sh.rows), sh.name);
    const jour = session ? new Date(session.sessionDate).toISOString().slice(0, 10) : "";
    XLSX.writeFile(wb, `repartition_par_boutique_${session?.seasonName || ""}_${jour}.xlsx`);
    toast.success(`${storeCount} boutique(s), ${formatNumber(total)} pièce(s) exportée(s)`);
    if (missingEans > 0) {
      toast.warning(`${missingEans} ligne(s) sans EAN au référentiel (marquées « MANQUANT_… »)`);
    }
  };

  // Pièces NON RÉPARTIES (laissées au fournisseur) de cette répartition — calculées par le
  // serveur (cf. /api/allocation/sessions/[id]/leftover) : sur une répartition validée, c'est
  // ce qui reste chez le fournisseur AUJOURD'HUI (les autres répartitions validées sont
  // déduites). Filtre fournisseurs du périmètre d'export appliqué, pas le filtre boutiques.
  const exportLeftoverFile = async () => {
    setLeftoverLoading(true);
    try {
      const res = await fetch(`/api/allocation/sessions/${sessionId}/leftover`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erreur serveur");
      let rows: LeftoverRow[] = data.rows || [];
      const supMap: Record<string, string[]> = data.supplierIdsByProduct || {};
      if (exportSuppliers.length > 0) {
        rows = rows.filter((r) => (supMap[r.productId] || []).some((x) => exportSuppliers.includes(x)));
      }
      if (rows.length === 0) {
        toast.info("Aucune pièce non répartie", {
          description: exportSuppliers.length
            ? "Tout le disponible des fournisseurs choisis est réparti."
            : "Tout le disponible des produits de cette répartition est réparti.",
        });
        return;
      }
      const isProd = data.base === "PRODUCTION";
      const { synth, detail, total, productCount } = leftoverSheets(rows, isProd ? "Prévu prod" : "Disponible");
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(synth), "Synthèse par produit");
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail), "Détail par taille");
      const jour = session ? new Date(session.sessionDate).toISOString().slice(0, 10) : "";
      const supTag =
        exportSuppliers.length === 1
          ? `_${(suppliers.find((x) => x.id === exportSuppliers[0])?.name || "").replace(/[^\w-]+/g, "")}`
          : "";
      XLSX.writeFile(wb, `pieces_non_reparties_${session?.seasonName || ""}_${jour}${supTag}.xlsx`);
      toast.success(`${formatNumber(total)} pièce(s) non répartie(s) exportée(s)`, {
        description: `${productCount} produit(s)${isProd ? " — base : production prévue" : ""}`,
      });
    } catch (e) {
      toast.error("Export impossible", { description: String(e instanceof Error ? e.message : e) });
    } finally {
      setLeftoverLoading(false);
    }
  };

  return (
    <div>
      <Topbar title="Répartition" />
      <div className="p-4 sm:p-6 lg:p-8 space-y-6">
        <PageHeader
          title="Détail de la répartition"
          description={
            session
              ? `${new Date(session.sessionDate).toLocaleDateString("fr-FR", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })} · saison ${session.seasonName}`
              : "Chargement..."
          }
          badge={
            brands.length > 0 ? (
              <span className="flex flex-wrap items-center gap-1">
                <Tag className="h-3.5 w-3.5 text-muted-foreground" />
                {brands.map((b) => (
                  <Badge
                    key={b}
                    variant="outline"
                    className="border-indigo-200 bg-indigo-50 text-[11px] font-normal text-indigo-700"
                  >
                    {b}
                  </Badge>
                ))}
              </span>
            ) : null
          }
          action={
            <div className="flex items-center gap-2">
              {!loading && !error && lines.length > 0 && (
                <>
                  <Button
                    size="sm"
                    onClick={reopenForEditing}
                    className="gap-2"
                    title="Recharger cette répartition dans l'écran de répartition pour la modifier, puis la revalider"
                  >
                    <Pencil className="h-4 w-4" />
                    Reprendre pour modifier
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={exportEanFile}
                    className="gap-2"
                    title="Fichier EAN / quantité : boutique, produit, couleur, taille, EAN, quantité"
                  >
                    <Barcode className="h-4 w-4" />
                    {exportLines.length < lines.length
                      ? `Export EAN (${formatNumber(exportLines.length)})`
                      : "Export EAN"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={exportByStoreFile}
                    className="gap-2"
                    title="Excel avec un onglet par boutique : ce qui lui a été réparti (référence, couleur, taille, EAN, quantité), plus un récapitulatif"
                  >
                    <Store className="h-4 w-4" />
                    Export par boutique
                  </Button>
                  {(session?.status === "VALIDATED" || session?.status === "PREVISIONNEL") && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={exportLeftoverFile}
                      disabled={leftoverLoading}
                      className="gap-2"
                      title="Excel des pièces laissées au fournisseur : disponible non réparti, par produit et par taille (filtre fournisseurs appliqué)"
                    >
                      <PackageX className="h-4 w-4" />
                      {leftoverLoading ? "Calcul…" : "Pièces non réparties"}
                    </Button>
                  )}
                </>
              )}
              <Link href="/allocation">
                <Button variant="outline" size="sm" className="gap-2">
                  <ArrowLeft className="h-4 w-4" />
                  Retour
                </Button>
              </Link>
            </div>
          }
        />

        {loading ? (
          <Card className="border-dashed">
            <CardContent className="flex items-center justify-center py-16">
              <p className="text-sm text-muted-foreground animate-pulse">Chargement...</p>
            </CardContent>
          </Card>
        ) : error ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-16">
              <p className="text-sm text-muted-foreground">{error}</p>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <Card>
                <CardContent>
                  <div className="flex items-center gap-2 mb-1">
                    <CheckCircle className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">Statut</span>
                  </div>
                  <Badge
                    className={cn(
                      "text-xs",
                      session?.status === "VALIDATED" && "bg-emerald-100 text-emerald-700 hover:bg-emerald-100",
                      session?.status === "SIMULATION" && "bg-blue-100 text-blue-700 hover:bg-blue-100",
                      session?.status === "CANCELLED" && "bg-zinc-100 text-zinc-500 hover:bg-zinc-100",
                      session?.status === "PREVISIONNEL" && "bg-amber-100 text-amber-800 hover:bg-amber-100"
                    )}
                  >
                    {STATUS_LABEL[session?.status || ""] || session?.status}
                  </Badge>
                  {session?.status === "PREVISIONNEL" && (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Sur la production prévue{session.productionForecastName ? ` (${session.productionForecastName})` : ""} :
                      aucune livraison. À reprendre sur la réception depuis l&apos;écran Répartition.
                    </p>
                  )}
                  {session?.basedOnSessionId && (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Reprend le travail de la{" "}
                      <Link href={`/allocation/sessions/${session.basedOnSessionId}`} className="underline">
                        répartition prod
                      </Link>
                      .
                    </p>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardContent>
                  <div className="flex items-center gap-2 mb-1">
                    <Users className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">Boutiques</span>
                  </div>
                  <div className="text-2xl font-bold">{totals.clients}</div>
                </CardContent>
              </Card>
              <Card>
                <CardContent>
                  <div className="flex items-center gap-2 mb-1">
                    <Package className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">Produits</span>
                  </div>
                  <div className="text-2xl font-bold">{totals.products}</div>
                </CardContent>
              </Card>
              <Card>
                <CardContent>
                  <div className="flex items-center gap-2 mb-1">
                    <ArrowDown className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">Commandé</span>
                  </div>
                  <div className="text-2xl font-bold">{formatNumber(totals.original)}</div>
                </CardContent>
              </Card>
              <Card>
                <CardContent>
                  <div className="flex items-center gap-2 mb-1">
                    <CheckCircle className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">Alloué</span>
                  </div>
                  <div className="text-2xl font-bold">{formatNumber(totals.allocated)}</div>
                  {delta !== 0 && (
                    <p className={cn("text-xs mt-0.5", delta < 0 ? "text-red-600" : "text-emerald-600")}>
                      {delta > 0 ? "+" : ""}
                      {formatNumber(delta)} vs commandé
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>

            {session?.notes && (
              <Card>
                <CardContent className="py-3 px-4">
                  <p className="text-sm text-muted-foreground">{session.notes}</p>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <Barcode className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium">Périmètre de l&apos;export EAN</span>
                  <span className="text-xs text-muted-foreground">
                    — n&apos;affecte que le fichier, jamais la répartition (elle est figée)
                  </span>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
                      Fournisseurs ({exportSuppliers.length === 0 ? "tous" : exportSuppliers.length})
                    </label>
                    <Select
                      value="__placeholder__"
                      onValueChange={(v: string | null) => {
                        if (v && v !== "__placeholder__" && !exportSuppliers.includes(v)) {
                          setExportSuppliers([...exportSuppliers, v]);
                        }
                      }}
                    >
                      <SelectTrigger className="text-sm">
                        <span className="text-sm text-muted-foreground truncate">
                          Ajouter un fournisseur...
                        </span>
                      </SelectTrigger>
                      <SelectContent>
                        {suppliers
                          .filter((x) => !exportSuppliers.includes(x.id))
                          .map((x) => (
                            <SelectItem key={x.id} value={x.id}>
                              {x.name} ({x.code})
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                    {exportSuppliers.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {exportSuppliers.map((id) => (
                          <Badge
                            key={id}
                            variant="secondary"
                            className="text-xs cursor-pointer gap-1"
                            onClick={() => setExportSuppliers(exportSuppliers.filter((x) => x !== id))}
                          >
                            {suppliers.find((x) => x.id === id)?.name || id}
                            <X className="h-3 w-3" />
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
                      Boutiques ({exportClients.length === 0 ? "toutes" : exportClients.length})
                    </label>
                    <Select
                      value="__placeholder__"
                      onValueChange={(v: string | null) => {
                        if (v && v !== "__placeholder__" && !exportClients.includes(v)) {
                          setExportClients([...exportClients, v]);
                        }
                      }}
                    >
                      <SelectTrigger className="text-sm">
                        <span className="text-sm text-muted-foreground truncate">
                          Ajouter une boutique...
                        </span>
                      </SelectTrigger>
                      <SelectContent>
                        {clientsInSession
                          .filter((c) => !exportClients.includes(c.id))
                          .map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                    {exportClients.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {exportClients.map((id) => (
                          <Badge
                            key={id}
                            variant="secondary"
                            className="text-xs cursor-pointer gap-1"
                            onClick={() => setExportClients(exportClients.filter((x) => x !== id))}
                          >
                            {clientsInSession.find((c) => c.id === id)?.name || id}
                            <X className="h-3 w-3" />
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                {(exportSuppliers.length > 0 || exportClients.length > 0) && (
                  <p className="text-xs text-muted-foreground mt-3">
                    <strong>{formatNumber(exportLines.length)}</strong> ligne(s) sur{" "}
                    {formatNumber(lines.length)} seront exportées.
                  </p>
                )}
                {suppliers.length === 0 && (
                  <p className="text-xs text-muted-foreground mt-3">
                    Aucun fournisseur rattaché : les commandes fournisseur de cette saison n&apos;ont
                    pas été importées, ou ne contiennent pas ces produits.
                  </p>
                )}
              </CardContent>
            </Card>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative max-w-sm flex-1 min-w-[220px]">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Rechercher une boutique, une référence..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 h-9 text-sm"
                />
              </div>
              {/* Même bascule que l'écran Répartition. */}
              <div className="inline-flex rounded-md border p-0.5">
                {(
                  [
                    { v: "client", label: "Par boutique", icon: Users },
                    { v: "product", label: "Par produit", icon: Package },
                  ] as const
                ).map((o) => (
                  <button
                    key={o.v}
                    type="button"
                    onClick={() => setViewMode(o.v)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs transition-colors",
                      viewMode === o.v
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-accent"
                    )}
                  >
                    <o.icon className="h-3.5 w-3.5" />
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Boutique</TableHead>
                    <TableHead>Produit</TableHead>
                    <TableHead>Couleur</TableHead>
                    <TableHead>Détail par taille (alloué / commandé)</TableHead>
                    <TableHead className="text-right">Commandé</TableHead>
                    <TableHead className="text-right">Alloué</TableHead>
                    <TableHead className="text-right">Écart</TableHead>
                    <TableHead className="text-center">Statut</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center text-sm text-muted-foreground py-10">
                        {search ? `Aucune ligne ne correspond à « ${search} ».` : "Aucune ligne dans cette session."}
                      </TableCell>
                    </TableRow>
                  ) : (
                    groups.flatMap((g) => {
                      const gOrig = g.lines.reduce((s, l) => s + sumQuantities(l.original), 0);
                      const gAlloc = g.lines.reduce((s, l) => s + sumQuantities(l.allocated), 0);
                      const gDelta = gAlloc - gOrig;
                      return [
                        // En-tête de groupe : totaux de la boutique (ou du produit).
                        <TableRow key={`h_${g.label}_${g.sub}`} className="bg-muted/40 hover:bg-muted/40">
                          <TableCell colSpan={4} className="font-semibold">
                            {viewMode === "client" ? (
                              <span className="inline-flex items-center gap-2">
                                <Users className="h-3.5 w-3.5 text-muted-foreground" />
                                {g.label}
                                {g.sub && (
                                  <span className="font-normal text-xs text-muted-foreground">{g.sub}</span>
                                )}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-2">
                                <Package className="h-3.5 w-3.5 text-muted-foreground" />
                                <span className="font-mono">{g.label}</span>
                                <span className="font-normal text-xs text-muted-foreground">{g.sub}</span>
                              </span>
                            )}
                            <span className="ml-2 text-xs font-normal text-muted-foreground">
                              {g.lines.length} ligne{g.lines.length > 1 ? "s" : ""}
                            </span>
                          </TableCell>
                          <TableCell className="text-right tabular-nums font-semibold">{gOrig}</TableCell>
                          <TableCell className="text-right tabular-nums font-semibold">{gAlloc}</TableCell>
                          <TableCell
                            className={cn(
                              "text-right tabular-nums font-semibold",
                              gDelta < 0 && "text-red-600",
                              gDelta > 0 && "text-emerald-600"
                            )}
                          >
                            {gDelta === 0 ? "—" : `${gDelta > 0 ? "+" : ""}${gDelta}`}
                          </TableCell>
                          <TableCell />
                        </TableRow>,
                        ...g.lines.map((line) => {
                          const orig = sumQuantities(line.original);
                          const alloc = sumQuantities(line.allocated);
                          const d = alloc - orig;
                          return (
                        <TableRow key={line.id}>
                          {/* En vue « par boutique », le nom est déjà dans l'en-tête de groupe
                              → on ne le répète pas sur chaque ligne. */}
                          <TableCell className={cn(viewMode === "client" ? "pl-8" : "font-medium")}>
                            <span className="inline-flex items-center gap-1.5">
                              {viewMode === "client" ? (
                                <span className="text-xs text-muted-foreground">↳</span>
                              ) : (
                                line.clientName
                              )}
                              {line.isManualAdjustment && (
                                <Pencil className="h-3 w-3 text-blue-600" aria-label="Ajusté à la main" />
                              )}
                            </span>
                          </TableCell>
                          <TableCell className="font-mono text-xs">{line.productReference}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{line.productColor}</TableCell>
                          <TableCell>
                            <SizeDetail line={line} />
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{orig}</TableCell>
                          <TableCell className="text-right tabular-nums font-medium">{alloc}</TableCell>
                          <TableCell
                            className={cn(
                              "text-right tabular-nums",
                              d < 0 && "text-red-600",
                              d > 0 && "text-emerald-600"
                            )}
                          >
                            {d === 0 ? "—" : `${d > 0 ? "+" : ""}${d}`}
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge variant="outline" className="text-xs">
                              {STATUS_LABEL[line.status] || line.status}
                            </Badge>
                          </TableCell>
                        </TableRow>
                          );
                        }),
                      ];
                    })
                  )}
                </TableBody>
              </Table>
            </div>
            {search && filtered.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {formatNumber(filtered.length)} ligne(s) sur {formatNumber(lines.length)}.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
