"use client";

import { useState, useCallback, useEffect, type ReactNode } from "react";
import Link from "next/link";
import { useSeason, formatSeasonLabel } from "@/lib/season-context";
import { Topbar } from "@/components/layout/topbar";
import { PageHeader } from "@/components/layout/page-header";
import { Dropzone } from "@/components/import/dropzone";
import { ImportPreview } from "@/components/import/import-preview";
import {
  ColumnMapper,
  autoDetectMapping,
  CLIENT_ORDER_PATTERNS,
  SUPPLIER_ORDER_PATTERNS,
  RECEPTION_PATTERNS,
  STOCK_PATTERNS,
} from "@/components/import/column-mapper";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  detectMcsFormat,
  parseMcsStatgen,
  parseMcsPackingList,
  groupReceptionsByOrder,
  parseMcsClientOrders,
  parseTexasClientOrders,
  type McsFormat,
} from "@/lib/import/mcs-format";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Factory,
  PackageCheck,
  Warehouse,
  Check,
  AlertTriangle,
  Loader2,
  Calendar,
  Info,
  ChevronDown,
  Trash2,
  History,
  Database,
} from "lucide-react";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { cn } from "@/lib/utils";

// Aide par onglet : format attendu, fonctionnement, et comment les liens se font.
const IMPORT_HELP: Record<
  string,
  { format: ReactNode; export?: ReactNode; how: ReactNode; links: ReactNode }
> = {
  "texas-orders": {
    format: (
      <>
        Export <strong>Texas (ERP)</strong> « commande client » : colonne <strong>Saison</strong>,{" "}
        <strong>Fiche produit fini</strong>, <strong>Coloris produit fini</strong>,{" "}
        <strong>N° commande client</strong>, <strong>Code client(Commande client)</strong>, Total Q,
        Q. 1 … Q. 16, et la <strong>légende de gammes</strong> (Clé Langue+Gamme, Taille début/fin).
        Aucun mapping à faire.
      </>
    ),
    how: (
      <>
        Quantités décodées par <strong>gamme</strong> (positions absolues). Client rattaché par{" "}
        <strong>code</strong> (le nom existant n&apos;est pas écrasé). Montant net réparti au prorata
        des quantités (pour le CA). Appariement au référentiel (réf + code couleur).
      </>
    ),
    links: (
      <>
        Ces commandes sont taguées <strong>source = TEXAS</strong> et deviennent la{" "}
        <strong>source de vérité</strong> de la saison : tous les écrans B2B (répartition, stats,
        comparaisons…) basculent dessus. Les commandes <strong>TIO</strong> restent en{" "}
        <strong>archive</strong>. Rattachées à la <strong>saison choisie en haut</strong>.
      </>
    ),
  },
  "supplier-orders": {
    format: (
      <>
        Export <strong>Texas (ERP)</strong> du générateur de statistiques « commande fournisseur »
        (Cde négoce, statistiques par taille), reconnu automatiquement. Colonnes attendues :{" "}
        <strong>N° commande PF fournisseur</strong>, <strong>Code fournisseur</strong>,{" "}
        <strong>Fiche produit fini</strong>, Coloris produit fini, Saison, Total Q et Q. 1 … Q. 16.{" "}
        <strong>L&apos;ordre des colonnes n&apos;a pas d&apos;importance.</strong> Dépose-le bien
        dans l&apos;onglet <strong>Commandes fournisseurs</strong> (dans l&apos;onglet Commandes
        clients, il donne « 0 ligne prête »).
      </>
    ),
    export: (
      <ol className="list-decimal space-y-0.5 pl-5">
        <li>
          Texas → <strong>Statistiques</strong> → <strong>Générateur de statistiques</strong>.
        </li>
        <li>
          Origine : <strong>Cde négoce</strong>. Coche <strong>Export vers Excel</strong> et{" "}
          <strong>Export détail des rubriques</strong>.
        </li>
        <li>
          Type : <strong>Statistiques par taille</strong>, avec <strong>Impression de la
          quantité</strong>.
        </li>
        <li>
          Filtre commande PF fournisseur : <strong>Saison</strong> = la saison voulue + TDH (ex.{" "}
          <strong>S27,TDH</strong>) et <strong>Soldé = N</strong> seulement, pour ne pas reprendre
          les anciennes commandes TDH.
        </li>
        <li>
          Champs à exporter : côté <em>Commande PF fournisseur</em> <strong>Code saison</strong>,{" "}
          <strong>N° commande PF fournisseur</strong>, <strong>Code fournisseur</strong> ; côté{" "}
          <em>Produit fini</em> <strong>Code produit fini</strong> ; côté <em>Saison</em>{" "}
          <strong>Code saison</strong>. Conseillé : cocher aussi <strong>Clé Langue+Gamme</strong>,{" "}
          <strong>Taille début</strong> et <strong>Taille fin</strong> (côté Produit fini) pour que
          les tailles des nouveaux produits soient lues sans hésitation.
        </li>
      </ol>
    ),
    how: (
      <>
        Couleur = code avant le tiret. Les quantités <strong>Q.1, Q.2…</strong> sont lues dans
        l&apos;ordre de la grille de tailles du produit (Q.1 = 1re taille). Si le fichier contient
        les colonnes « Clé Langue+Gamme » et « Taille début/fin », c&apos;est elles qui donnent les
        tailles. Le <strong>fournisseur</strong> est créé automatiquement. Le fichier peut{" "}
        <strong>regrouper plusieurs commandes / fournisseurs</strong> → une commande est créée{" "}
        <strong>par n° de commande</strong>. Un <strong>coloris absent du référentiel est
        créé</strong> avec la grille de tailles des autres coloris de la même référence (ou celle
        du fichier) ; si la référence est totalement nouvelle et que le fichier n&apos;a pas les
        colonnes de gamme, la ligne est refusée (« grille de tailles inconnue »).
      </>
    ),
    links: (
      <>
        Rattachée à la <strong>saison choisie en haut</strong>. Une commande = <strong>une
        saison</strong> (doublon inter-saison refusé). Le <strong>n° de commande et le
        fournisseur sont obligatoires</strong> et lus dans le fichier. Réimporter le même fichier
        met la commande à jour sans doublon. C&apos;est la commande à laquelle se rattacheront
        ensuite les <strong>réceptions</strong>.
      </>
    ),
  },
  receptions: {
    format: (
      <>
        <strong>Liste de colisage (Packing List)</strong>, reconnue automatiquement. Il faut une
        colonne <strong>référence</strong> (« FULL MCS PRODUCT REF », « REFERENCE »…), une colonne{" "}
        <strong>couleur</strong> (« COLOR CODE », « COLOR »…) et des <strong>colonnes de tailles</strong>{" "}
        (S, M, L, XL, 2XL… ou 36, 38, 40…). L&apos;<strong>ordre des colonnes n&apos;a pas
        d&apos;importance</strong> et la référence en tiret est convertie en underscore (EPOMC-C001
        → EPOMC_C001).
      </>
    ),
    how: (
      <>
        Les tailles sont repérées <strong>par leur nom</strong> (pas par leur position). Les
        quantités sont <strong>additionnées sur toutes les lignes de colis</strong> (hors lignes
        TOTAL / récapitulatif), puis chaque ligne est appariée à un produit du référentiel (réf +
        code couleur).
      </>
    ),
    links: (
      <>
        Le n° de commande fournisseur est <strong>facultatif</strong> : laissé vide, la réception
        est <strong>rattachée automatiquement</strong> à la commande fournisseur de la même saison
        qui contient ces produits (<strong>importe d&apos;abord la commande fournisseur</strong>).
        Tu peux saisir un n° pour forcer une commande précise.
      </>
    ),
  },
  stock: {
    format: (
      <>
        Fichier Excel <strong>générique</strong> avec <strong>mapping manuel</strong> des colonnes.
        Colonnes requises : <strong>Référence</strong> + <strong>Couleur</strong>, plus des{" "}
        <strong>colonnes de tailles</strong> (ex. S, M, L, XL… ou 36, 38, 40…) contenant les
        quantités.
      </>
    ),
    how: (
      <>
        Tu associes chaque colonne du fichier au champ correspondant (aperçu + mapping affichés
        après dépôt), puis les quantités par taille sont enregistrées comme état de stock.
      </>
    ),
    links: (
      <>
        Rattaché à la <strong>saison choisie en haut</strong>. Produits appariés au référentiel
        par (référence, couleur).
      </>
    ),
  },
};

function ImportHelp({ tabId }: { tabId: string }) {
  const [open, setOpen] = useState(true);
  const h = IMPORT_HELP[tabId];
  if (!h) return null;
  return (
    <div className="rounded-lg border bg-muted/30">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-sm font-medium"
      >
        <span className="flex items-center gap-2">
          <Info className="h-4 w-4 text-blue-600" />
          Aide — format attendu &amp; fonctionnement
        </span>
        <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-2 border-t px-3 py-3 text-sm text-muted-foreground">
          <p>
            <span className="font-semibold text-foreground">Format : </span>
            {h.format}
          </p>
          {h.export && (
            <div>
              <span className="font-semibold text-foreground">Exporter depuis Texas : </span>
              {h.export}
            </div>
          )}
          <p>
            <span className="font-semibold text-foreground">Fonctionnement : </span>
            {h.how}
          </p>
          <p>
            <span className="font-semibold text-foreground">Liens : </span>
            {h.links}
          </p>
        </div>
      )}
    </div>
  );
}

interface ParsedData {
  headers: string[];
  rows: Record<string, string | number | null>[];
}

// Libellés + entité supprimée par type d'import (pour l'écran « imports récents »).
const IMPORT_TYPE_LABEL: Record<string, { label: string; unit: string }> = {
  CLIENT_ORDER: { label: "Commandes clients (TIO)", unit: "commande(s)" },
  CLIENT_ORDER_TEXAS: { label: "Commandes clients (Texas)", unit: "commande(s)" },
  SUPPLIER_ORDER: { label: "Commandes fournisseurs", unit: "commande(s)" },
  RECEPTION: { label: "Réception", unit: "réception(s)" },
  STOCK: { label: "Stock", unit: "entrée(s)" },
  SIZE_TYPE: { label: "Types de taille", unit: "" },
  SUPPLIER_REF: { label: "Réf. fournisseurs", unit: "" },
  EAN: { label: "Codes EAN", unit: "" },
};

interface ImportLogRow {
  id: string;
  importType: string;
  fileName: string;
  rowCount: number;
  errorCount: number;
  importedAt: string;
  liveCount: number;
  deletable: boolean;
}

// Liste des imports récents de la saison, avec suppression (annule un import raté).
function RecentImports({
  seasonId,
  refreshKey,
  onChanged,
}: {
  seasonId: string;
  refreshKey: number;
  onChanged: () => void;
}) {
  const [logs, setLogs] = useState<ImportLogRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    fetch(`/api/import/logs?seasonId=${seasonId}`)
      .then((r) => r.json())
      .then((d) => setLogs(d.data || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [seasonId]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const doDelete = async (log: ImportLogRow) => {
    setDeletingId(log.id);
    try {
      const res = await fetch(`/api/import/logs/${log.id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Suppression impossible");
        return;
      }
      toast.success(json.data?.detail || "Import supprimé");
      setPendingId(null);
      load();
      onChanged();
    } catch {
      toast.error("Erreur réseau");
    } finally {
      setDeletingId(null);
    }
  };

  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleString("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });

  return (
    <div className="mt-8 rounded-lg border">
      <div className="flex items-center justify-between border-b bg-muted/30 px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <History className="h-4 w-4 text-muted-foreground" />
          Imports récents (supprimables)
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/import/receptions"
            className="inline-flex items-center gap-1.5 rounded-md border border-primary/30 bg-primary/5 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/10"
          >
            <PackageCheck className="h-3.5 w-3.5" />
            Corriger une réception à la main
          </Link>
          <button
            type="button"
            onClick={load}
            className="text-xs text-muted-foreground hover:text-foreground"
            disabled={loading}
          >
            {loading ? "…" : "Rafraîchir"}
          </button>
        </div>
      </div>
      {logs.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground">
          {loading ? "Chargement…" : "Aucun import pour cette saison."}
        </p>
      ) : (
        <ul className="divide-y">
          {logs.map((log) => {
            const t = IMPORT_TYPE_LABEL[log.importType] || { label: log.importType, unit: "" };
            const canDelete = log.deletable && log.liveCount > 0;
            return (
              <li key={log.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-secondary px-1.5 py-0.5 text-xs font-medium">
                      {t.label}
                    </span>
                    <span className="truncate text-muted-foreground" title={log.fileName}>
                      {log.fileName}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {fmtDate(log.importedAt)} · {log.rowCount} ligne{log.rowCount > 1 ? "s" : ""}
                    {log.errorCount > 0 ? ` · ${log.errorCount} err` : ""}
                    {log.deletable
                      ? ` · ${log.liveCount} ${t.unit} en base`
                      : " · non supprimable"}
                  </div>
                </div>
                {canDelete &&
                  (pendingId === log.id ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        size="sm"
                        variant="destructive"
                        className="h-7"
                        disabled={deletingId === log.id}
                        onClick={() => doDelete(log)}
                      >
                        {deletingId === log.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          "Confirmer"
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7"
                        onClick={() => setPendingId(null)}
                        disabled={deletingId === log.id}
                      >
                        Annuler
                      </Button>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 shrink-0 text-destructive hover:bg-destructive/10"
                      onClick={() => setPendingId(log.id)}
                    >
                      <Trash2 className="mr-1 h-3.5 w-3.5" />
                      Supprimer
                    </Button>
                  ))}
              </li>
            );
          })}
        </ul>
      )}
      <p className="border-t px-4 py-2 text-xs text-muted-foreground">
        Supprimer un import efface les données qu&apos;il a créées (commandes / réceptions /
        stock). ⚠️ Supprimer une <strong>commande fournisseur</strong> supprime aussi ses{" "}
        <strong>réceptions</strong>. Les imports antérieurs au suivi affichent « non supprimable ».
      </p>
    </div>
  );
}

// NB : l'import MANUEL des commandes clients TIO a été retiré — les commandes clients
// viennent désormais soit de la synchro n8n automatique (TIO, archive), soit de l'import
// Texas (ERP, source de vérité). Cf. docs/10-guide-ecrans.md.
const IMPORT_TABS = [
  {
    id: "texas-orders",
    label: "Commandes clients (Texas)",
    icon: Database,
    endpoint: "/api/import/texas-orders",
    patterns: CLIENT_ORDER_PATTERNS,
    fields: [],
  },
  {
    id: "supplier-orders",
    label: "Commandes fournisseurs",
    icon: Factory,
    endpoint: "/api/import/supplier-orders",
    patterns: SUPPLIER_ORDER_PATTERNS,
    fields: [
      { key: "orderNumber", label: "N° commande", required: true },
      { key: "supplierCode", label: "Code fournisseur", required: true },
      { key: "supplierName", label: "Nom fournisseur", required: true },
      { key: "reference", label: "Référence", required: true },
      { key: "color", label: "Couleur", required: true },
    ],
  },
  {
    id: "receptions",
    label: "Réceptions",
    icon: PackageCheck,
    endpoint: "/api/import/receptions",
    patterns: RECEPTION_PATTERNS,
    fields: [
      { key: "supplierOrderNumber", label: "N° commande fournisseur", required: true },
      { key: "reference", label: "Référence", required: true },
      { key: "color", label: "Couleur", required: true },
    ],
  },
  {
    id: "stock",
    label: "Stock",
    icon: Warehouse,
    endpoint: "/api/import/stock",
    patterns: STOCK_PATTERNS,
    fields: [
      { key: "reference", label: "Référence", required: true },
      { key: "color", label: "Couleur", required: true },
    ],
  },
];

function ImportTab({
  tab,
  seasonId,
  seasonLabel,
  onImported,
}: {
  tab: (typeof IMPORT_TABS)[number];
  seasonId: string;
  seasonLabel: string;
  onImported: () => void;
}) {
  const [parsed, setParsed] = useState<ParsedData | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{
    imported: number;
    errors: string[];
    created?: number;
  } | null>(null);
  // Format MCS auto-détecté (StatGen / Packing List) → import sans mapping manuel.
  const [mcsFormat, setMcsFormat] = useState<McsFormat | null>(null);
  const [mcsRowCount, setMcsRowCount] = useState(0);
  const [supplierOrderNumber, setSupplierOrderNumber] = useState("");
  // Colisage couvrant PLUSIEURS commandes fournisseur : blocs détectés dans le fichier.
  // Le fichier est déjà analysé ici, côté navigateur — pas d'aller-retour serveur.
  const [receptionGroups, setReceptionGroups] = useState<
    { orderNumber: string; lines: number; pieces: number }[]
  >([]);
  const [splitByOrder, setSplitByOrder] = useState(true);
  // Onglet Texas (ERP) : parsing dédié (le fichier Texas ne passe PAS par detectMcsFormat).
  const isTexas = tab.id === "texas-orders";
  const [texasCount, setTexasCount] = useState<number | null>(null);
  // Réceptions : commandes fournisseur déjà importées dans la saison, pour choisir celle à
  // rattacher quand le fichier de réception ne porte pas le n° de commande (datalist cherchable).
  const [seasonOrders, setSeasonOrders] = useState<
    { orderNumber: string; supplierName: string; lineCount: number; receptionCount: number }[]
  >([]);
  useEffect(() => {
    if (tab.id !== "receptions" || !seasonId) return;
    let cancelled = false;
    fetch(`/api/import/supplier-orders?seasonId=${encodeURIComponent(seasonId)}`)
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((json) => {
        if (!cancelled) setSeasonOrders(json.data ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [tab.id, seasonId]);

  // Format MCS attendu pour cet onglet (les autres onglets restent en mapping générique).
  // « client-order » (StatGen client TIO) n'a plus d'onglet : ce format n'est plus importé
  // manuellement (TIO arrive par la synchro n8n) → il déclenche l'avertissement mcsMismatch.
  const expectedMcs: McsFormat | null =
    tab.id === "supplier-orders" ? "statgen" : tab.id === "receptions" ? "packing-list" : null;

  const handleFileSelected = useCallback(
    async (selectedFile: File) => {
      setFile(selectedFile);
      setResult(null);
      setMcsFormat(null);
      setMcsRowCount(0);
    setReceptionGroups([]);
      setTexasCount(null);
      try {
        const buffer = await selectedFile.arrayBuffer();

        // Onglet Texas : parsing dédié (pas de détection auto qui confondrait le format).
        if (isTexas) {
          setTexasCount(parseTexasClientOrders(buffer).length);
          setParsed({ headers: [], rows: [] });
          return;
        }

        // Détection prioritaire du format MCS (commande fournisseur / client / réception).
        const fmt = detectMcsFormat(buffer);
        if (fmt) {
          setMcsFormat(fmt);
          if (fmt === "packing-list") {
            const lines = parseMcsPackingList(buffer);
            setMcsRowCount(lines.length);
            setReceptionGroups(
              groupReceptionsByOrder(lines)
                .filter((g) => g.orderNumber)
                .map((g) => ({ orderNumber: g.orderNumber, lines: g.lines.length, pieces: g.pieces }))
            );
          } else {
            setMcsRowCount(
              fmt === "statgen" ? parseMcsStatgen(buffer).length : parseMcsClientOrders(buffer).length
            );
            setReceptionGroups([]);
          }
          setParsed({ headers: [], rows: [] });
          return;
        }

        const workbook = XLSX.read(buffer, { type: "array" });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const data = XLSX.utils.sheet_to_json<Record<string, string | number | null>>(sheet, {
          defval: null,
        });
        const headers = data.length > 0 ? Object.keys(data[0]) : [];
        setParsed({ headers, rows: data });
        setMapping(autoDetectMapping(headers, tab.patterns));
      } catch {
        toast.error("Impossible de lire le fichier");
      }
    },
    [tab.patterns, isTexas]
  );

  const useMcs = mcsFormat !== null && mcsFormat === expectedMcs;

  const handleImport = async () => {
    if (!file || !parsed) return;

    if (isTexas) {
      // Import Texas : pas de mapping, on poste directement le fichier.
      setImporting(true);
      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("seasonId", seasonId);
        const res = await fetch(tab.endpoint, { method: "POST", body: formData });
        const json = await res.json();
        if (!res.ok) {
          toast.error(json.error || "Erreur d'import");
          return;
        }
        setResult(json.data);
        onImported();
        if (json.data.errors.length === 0) toast.success(`${json.data.imported} lignes importées`);
        else toast.warning(`${json.data.imported} lignes importées, ${json.data.errors.length} erreurs`);
      } catch {
        toast.error("Erreur réseau");
      } finally {
        setImporting(false);
      }
      return;
    }

    if (useMcs) {
      // N° de commande : facultatif pour la réception (auto-rattachement via les produits),
      // mais requis pour une commande fournisseur SANS colonne « N° commande ».
    } else {
      const requiredFields = tab.fields.filter((f) => f.required);
      const missing = requiredFields.filter((f) => !mapping[f.key]);
      if (missing.length > 0) {
        toast.error(`Colonnes requises manquantes : ${missing.map((f) => f.label).join(", ")}`);
        return;
      }
    }

    setImporting(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("seasonId", seasonId);
      if (useMcs) {
        // Réception : n° de commande facultatif (auto-rattachement sinon).
        if (mcsFormat === "packing-list" && supplierOrderNumber.trim())
          formData.append("supplierOrderNumber", supplierOrderNumber.trim());
        if (mcsFormat === "packing-list" && !splitByOrder)
          formData.append("splitByOrder", "0");
      } else {
        formData.append("mapping", JSON.stringify(mapping));
      }

      const res = await fetch(tab.endpoint, { method: "POST", body: formData });
      const json = await res.json();

      if (!res.ok) {
        toast.error(json.error || "Erreur d'import");
        return;
      }

      setResult(json.data);
      onImported();
      const createdSuffix = json.data.created ? ` (${json.data.created} produit(s) créé(s))` : "";
      if (json.data.errors.length === 0) {
        toast.success(`${json.data.imported} lignes importées${createdSuffix}`);
      } else {
        toast.warning(
          `${json.data.imported} lignes importées, ${json.data.errors.length} erreurs`
        );
      }
    } catch {
      toast.error("Erreur réseau");
    } finally {
      setImporting(false);
    }
  };

  const reset = () => {
    setParsed(null);
    setFile(null);
    setMapping({});
    setResult(null);
    setMcsFormat(null);
    setMcsRowCount(0);
    setReceptionGroups([]);
    setTexasCount(null);
    setSupplierOrderNumber("");
  };

  if (result) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border bg-muted/30 p-6 text-center space-y-3">
          {result.errors.length === 0 ? (
            <div className="inline-flex items-center justify-center rounded-full bg-emerald-100 p-3">
              <Check className="h-6 w-6 text-emerald-600" />
            </div>
          ) : (
            <div className="inline-flex items-center justify-center rounded-full bg-amber-100 p-3">
              <AlertTriangle className="h-6 w-6 text-amber-600" />
            </div>
          )}
          <div>
            <p className="font-semibold">
              {result.imported} ligne{result.imported > 1 ? "s" : ""} importée{result.imported > 1 ? "s" : ""}
            </p>
            {!!result.created && result.created > 0 && (
              <p className="text-sm text-emerald-700 mt-1">
                dont {result.created} produit{result.created > 1 ? "s" : ""} créé
                {result.created > 1 ? "s" : ""} depuis la commande (absent
                {result.created > 1 ? "s" : ""} du référentiel)
              </p>
            )}
            {result.errors.length > 0 && (
              <p className="text-sm text-muted-foreground mt-1">
                {result.errors.length} erreur{result.errors.length > 1 ? "s" : ""}
              </p>
            )}
          </div>
          {result.errors.length > 0 && (
            // Messages détaillés (ce qui n'a pas été importé et POURQUOI) → il faut de la
            // place : tronqués trop court, l'utilisateur ne voyait pas la cause.
            <div className="mt-3 max-h-72 space-y-1.5 overflow-auto rounded-md bg-destructive/5 p-3 text-left">
              {result.errors.slice(0, 30).map((err, i) => (
                <p key={i} className="text-xs leading-relaxed text-destructive">
                  {err}
                </p>
              ))}
              {result.errors.length > 30 && (
                <p className="text-xs text-muted-foreground mt-1">
                  ... et {result.errors.length - 30} autres
                </p>
              )}
            </div>
          )}
        </div>
        <Button onClick={reset} variant="outline" className="w-full">
          Importer un autre fichier
        </Button>
      </div>
    );
  }

  // Fichier MCS reconnu mais déposé dans le mauvais onglet.
  const mcsMismatch = mcsFormat !== null && mcsFormat !== expectedMcs;

  return (
    <div className="space-y-6">
      <ImportHelp tabId={tab.id} />
      <Dropzone onFileSelected={handleFileSelected} />

      {isTexas && parsed && (
        <>
          <div className="flex items-start gap-2 rounded-lg border border-violet-200 bg-violet-50 p-4 text-sm text-violet-800">
            <Database className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              Fichier <strong>commandes clients Texas (ERP)</strong> — <strong>{texasCount ?? 0}</strong>{" "}
              ligne{(texasCount ?? 0) > 1 ? "s" : ""} prête{(texasCount ?? 0) > 1 ? "s" : ""}. Ces
              commandes deviennent la <strong>source de vérité</strong> de la saison (les écrans
              basculent sur Texas).
            </span>
          </div>
          <Button onClick={handleImport} disabled={importing || !texasCount} className="w-full">
            {importing && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            {importing ? "Import en cours..." : `Importer ${texasCount ?? 0} lignes dans ${seasonLabel}`}
          </Button>
        </>
      )}

      {mcsMismatch && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            {mcsFormat === "client-order" ? (
              <>
                Ce fichier est un export <strong>StatGen « commande client » TIO</strong>. Il
                n&apos;est <strong>plus importé manuellement</strong> : les commandes TIO arrivent
                automatiquement par la synchro, et les commandes clients de référence s&apos;importent
                via l&apos;onglet <strong>Commandes clients (Texas)</strong>.
              </>
            ) : (
              <>
                Ce fichier ressemble à un format MCS «{" "}
                {mcsFormat === "statgen" ? "commande fournisseur" : "réception (liste de colisage)"} ».
                Sélectionne l&apos;onglet correspondant pour l&apos;importer.
              </>
            )}
          </span>
        </div>
      )}

      {parsed && useMcs && (
        <>
          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            <Check className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              Format MCS détecté (
              {mcsFormat === "statgen" ? "commande fournisseur" : "Packing List"}) —{" "}
              <strong>{mcsRowCount}</strong> ligne{mcsRowCount > 1 ? "s" : ""} prête
              {mcsRowCount > 1 ? "s" : ""}. Pas de mapping de colonnes nécessaire.
            </span>
          </div>

          {/* Le fichier porte lui-même les n° de commande → il fait autorité, et le champ
              de saisie ci-dessous devient inutile. */}
          {mcsFormat === "packing-list" && receptionGroups.length > 1 && (
            <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
              <p className="text-sm font-medium text-amber-900">
                Ce fichier couvre {receptionGroups.length} commandes fournisseur
              </p>
              <ul className="space-y-0.5 text-sm text-amber-900">
                {receptionGroups.map((g) => {
                  const known = seasonOrders.find((o) => o.orderNumber === g.orderNumber);
                  return (
                    <li key={g.orderNumber} className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-mono font-medium">{g.orderNumber}</span>
                      <span>
                        {g.lines} ligne{g.lines > 1 ? "s" : ""} · {g.pieces} pièces
                      </span>
                      <span className="text-xs">
                        {known ? `— ${known.supplierName}` : "— ⚠ commande inconnue de cette saison"}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <label className="flex cursor-pointer items-start gap-2 text-sm text-amber-900">
                <input
                  type="checkbox"
                  checked={splitByOrder}
                  onChange={(e) => setSplitByOrder(e.target.checked)}
                  disabled={importing}
                  className="mt-0.5 h-4 w-4"
                />
                <span>
                  <strong>Créer une réception par commande</strong>
                  <span className="mt-0.5 block text-xs">
                    {splitByOrder
                      ? `${receptionGroups.length} réceptions seront créées, chacune rattachée à sa commande.`
                      : "Décoché : tout est rattaché à une seule commande — les pièces des autres commandes lui seront attribuées à tort."}
                  </span>
                </span>
              </label>
            </div>
          )}

          {mcsFormat === "packing-list" && receptionGroups.length <= 1 && (
            <div className="space-y-1.5">
              <label htmlFor="supplierOrderNumber" className="text-sm font-medium">
                Commande fournisseur à rattacher{" "}
                <span className="font-normal text-muted-foreground">(facultatif)</span>
              </label>
              <Input
                id="supplierOrderNumber"
                list="season-supplier-orders"
                value={supplierOrderNumber}
                onChange={(e) => setSupplierOrderNumber(e.target.value)}
                placeholder={
                  seasonOrders.length > 0
                    ? "chercher une commande de la saison — ou laisser vide"
                    : "laisser vide = rattachement automatique"
                }
                disabled={importing}
              />
              <datalist id="season-supplier-orders">
                {seasonOrders.map((o) => (
                  <option key={o.orderNumber} value={o.orderNumber}>
                    {o.supplierName} — {o.lineCount} réf.
                    {o.receptionCount > 0 ? ` · ${o.receptionCount} récept.` : ""}
                  </option>
                ))}
              </datalist>
              <p className="text-xs text-muted-foreground">
                {seasonOrders.length > 0 ? (
                  <>
                    Si le fichier ne porte pas le n° de commande, choisis-la parmi les{" "}
                    <strong>{seasonOrders.length}</strong> commandes fournisseur déjà importées de{" "}
                    {seasonLabel}. Laissé vide, la réception est{" "}
                    <strong>rattachée automatiquement</strong> à la commande de la saison qui
                    contient ces produits.
                  </>
                ) : (
                  <>
                    Laissé vide, la réception est <strong>rattachée automatiquement</strong> à la
                    commande fournisseur de la saison qui contient ces produits. Renseigne-le pour
                    forcer une commande précise.
                  </>
                )}
              </p>
            </div>
          )}

          <Button onClick={handleImport} disabled={importing} className="w-full">
            {importing && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            {importing
              ? "Import en cours..."
              : `Importer ${mcsRowCount} lignes dans ${seasonLabel}`}
          </Button>
        </>
      )}

      {parsed && !useMcs && !mcsMismatch && !isTexas && (
        <>
          <ImportPreview headers={parsed.headers} rows={parsed.rows} />
          <ColumnMapper
            headers={parsed.headers}
            fields={tab.fields}
            mapping={mapping}
            onMappingChange={setMapping}
          />
          <Button
            onClick={handleImport}
            disabled={importing}
            className="w-full"
          >
            {importing && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            {importing
              ? "Import en cours..."
              : `Importer ${parsed.rows.length} lignes dans ${seasonLabel}`}
          </Button>
        </>
      )}
    </div>
  );
}

export default function ImportPage() {
  const { seasons, activeSeason } = useSeason();
  // Saison CIBLE de l'import, choisie explicitement (≠ saison active globale).
  // Évite d'importer par erreur dans la saison active courante.
  const [importSeasonId, setImportSeasonId] = useState("");
  // Incrémenté après chaque import/suppression → rafraîchit la liste « imports récents ».
  const [refreshKey, setRefreshKey] = useState(0);
  const bumpRefresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    if (!importSeasonId && activeSeason) setImportSeasonId(activeSeason.id);
  }, [activeSeason, importSeasonId]);

  const importSeason = seasons.find((s) => s.id === importSeasonId) || null;

  return (
    <div>
      <Topbar title="Import" />
      <div className="p-4 sm:p-6 lg:p-8 space-y-8">
        <PageHeader
          title="Import de données"
          description="Importez vos fichiers Excel pour alimenter le système"
        />

        {seasons.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-16">
              <p className="text-sm text-muted-foreground">
                Créez une saison pour commencer les imports
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              {/* Saison CIBLE de l'import (rattachement unique et explicite). */}
              <div className="rounded-lg border-2 border-primary/30 bg-primary/5 p-3 space-y-1.5">
                <label
                  htmlFor="import-season"
                  className="text-sm font-semibold flex items-center gap-2"
                >
                  <Calendar className="h-4 w-4" />
                  Importer dans la saison
                </label>
                <select
                  id="import-season"
                  value={importSeasonId}
                  onChange={(e) => setImportSeasonId(e.target.value)}
                  className="w-full rounded-lg border-2 border-input bg-background px-3 py-2 text-sm font-medium outline-none transition-colors focus:border-primary"
                >
                  {seasons.map((s) => (
                    <option key={s.id} value={s.id}>
                      {formatSeasonLabel(s)}
                      {activeSeason && s.id === activeSeason.id ? " — active" : ""}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  Toutes les données importées (commandes clients, commandes fournisseurs,
                  réceptions…) seront rattachées à <strong>cette seule saison</strong>. Vérifie-la
                  avant d'importer.
                </p>
              </div>
            </CardHeader>
            <CardContent>
              {importSeason && (
                <Tabs defaultValue="texas-orders">
                  <TabsList className="w-full justify-start">
                    {IMPORT_TABS.map((tab) => (
                      <TabsTrigger key={tab.id} value={tab.id} className="gap-2">
                        <tab.icon className="h-4 w-4" />
                        {tab.label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  {IMPORT_TABS.map((tab) => (
                    <TabsContent key={tab.id} value={tab.id} className="mt-6">
                      {/* key sur la saison → changer de saison cible réinitialise le tab
                          (le fichier chargé est vidé, on reconfirme consciemment). */}
                      <ImportTab
                        key={importSeason.id}
                        tab={tab}
                        seasonId={importSeason.id}
                        seasonLabel={formatSeasonLabel(importSeason)}
                        onImported={bumpRefresh}
                      />
                    </TabsContent>
                  ))}
                </Tabs>
              )}
              {importSeason && (
                <RecentImports
                  seasonId={importSeason.id}
                  refreshKey={refreshKey}
                  onChanged={bumpRefresh}
                />
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
