"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Topbar } from "@/components/layout/topbar";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { AlertTriangle, Cloud, Download, FileImage, FolderOpen, Loader2, MapPin, ScanText, Trash2 } from "lucide-react";
import {
  EMPSTK_FILE_NAME,
  buildEmpStkLines,
  isTexasSeason,
  toEmpStkCsv,
  type SheetRow,
} from "@/lib/emplacement-stock";
import { naturalCompare } from "@/lib/photo-labels";

type Status = "pending" | "reading" | "done" | "error";

interface Sheet {
  id: string;
  fileName: string;
  /** Absent pour une feuille reprise d'un lot enregistré (déjà lue). */
  file?: File;
  status: Status;
  error?: string;
  rows: SheetRow[];
}

interface LotSummary {
  id: string;
  depot: string;
  season: string;
  sheetCount: number;
  lineCount: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

interface LotPayload {
  depot: string;
  season: string;
  sheets: { fileName: string; rows: SheetRow[] }[];
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function downloadCsv(lines: ReturnType<typeof buildEmpStkLines>) {
  const blob = new Blob([toEmpStkCsv(lines)], { type: "text/csv;charset=windows-1252" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = EMPSTK_FILE_NAME;
  a.click();
  URL.revokeObjectURL(url);
}

const MAX_SIDE = 2400; // une feuille A4 entière : il faut de la définition pour l'écriture
const CONCURRENCY = 3;

async function shrinkToBase64(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
  return dataUrl.slice(dataUrl.indexOf(",") + 1);
}

export default function EmplacementStockPage() {
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [reading, setReading] = useState(false);
  const [depot, setDepot] = useState("000");
  const [season, setSeason] = useState("W26");
  const [showEmpty, setShowEmpty] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const sheetsRef = useRef<Sheet[]>([]);
  useEffect(() => {
    sheetsRef.current = sheets;
  }, [sheets]);

  // ── Enregistrement sur le serveur : le lot est repris depuis n'importe quel appareil ──
  const [lots, setLots] = useState<LotSummary[]>([]);
  const [lotId, setLotId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const lotIdRef = useRef<string | null>(null);
  const lastSavedRef = useRef<string>("");
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());

  const loadLots = useCallback(
    () =>
      fetch("/api/emplacement-stock/lots", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((d) => d && setLots(d.lots))
        .catch(() => {
          /* historique indisponible : l'écran reste utilisable */
        }),
    []
  );
  useEffect(() => {
    loadLots();
  }, [loadLots]);

  const payload = useMemo<LotPayload | null>(() => {
    const read = sheets.filter((s) => s.status === "done");
    if (!read.length) return null;
    return { depot, season, sheets: read.map((s) => ({ fileName: s.fileName, rows: s.rows })) };
  }, [sheets, depot, season]);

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
          const res = await fetch(id ? `/api/emplacement-stock/lots/${id}` : "/api/emplacement-stock/lots", {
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

  const resetLot = () => {
    lotIdRef.current = null;
    lastSavedRef.current = "";
    setLotId(null);
    setSaveState("idle");
    setSheets([]);
  };

  const fetchLot = async (id: string): Promise<LotPayload | null> => {
    try {
      const res = await fetch(`/api/emplacement-stock/lots/${id}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      return (await res.json()).lot as LotPayload;
    } catch {
      toast.error("Lot introuvable");
      return null;
    }
  };

  const openLot = async (id: string) => {
    const lot = await fetchLot(id);
    if (!lot) return;
    const opened: Sheet[] = lot.sheets.map((s, i) => ({
      id: `${id}-${i}`,
      fileName: s.fileName,
      status: "done",
      rows: s.rows,
    }));
    lotIdRef.current = id;
    lastSavedRef.current = JSON.stringify({ depot: lot.depot, season: lot.season, sheets: lot.sheets });
    setLotId(id);
    setSaveState("saved");
    setDepot(lot.depot);
    setSeason(lot.season);
    setSheets(opened);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const downloadLot = async (id: string) => {
    const lot = await fetchLot(id);
    if (!lot) return;
    downloadCsv(buildEmpStkLines(lot.sheets.flatMap((s) => s.rows), { depot: lot.depot, season: lot.season }));
  };

  const deleteLot = async (id: string) => {
    if (!window.confirm("Supprimer ce lot enregistré ?")) return;
    await fetch(`/api/emplacement-stock/lots/${id}`, { method: "DELETE" });
    if (lotIdRef.current === id) resetLot();
    void loadLots();
  };

  const addFiles = (files: FileList | null) => {
    if (!files?.length) return;
    const added: Sheet[] = Array.from(files)
      .filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name))
      .map((f) => ({ id: `${f.name}-${f.size}-${f.lastModified}`, fileName: f.name, file: f, status: "pending", rows: [] }));
    setSheets((prev) => {
      const known = new Set(prev.map((s) => s.id));
      return [...prev, ...added.filter((s) => !known.has(s.id))].sort((a, b) => naturalCompare(a.fileName, b.fileName));
    });
  };

  const update = (id: string, patch: Partial<Sheet>) =>
    setSheets((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  /** Lit une feuille. Renvoie un message bloquant (clé IA absente) pour tout arrêter, sinon null. */
  const readOne = async (s: Sheet): Promise<string | null> => {
    update(s.id, { status: "reading", error: undefined });
    let image: string;
    try {
      if (!s.file) throw new Error();
      image = await shrinkToBase64(s.file);
    } catch {
      update(s.id, { status: "error", error: "Format illisible par le navigateur (HEIC ? exportez en JPEG)" });
      return null;
    }
    try {
      const res = await fetch("/api/emplacement-stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image, mediaType: "image/jpeg" }),
      });
      const d = await res.json();
      if (!res.ok) {
        update(s.id, { status: "error", error: d.error || "Lecture impossible" });
        return res.status === 503 ? d.error : null;
      }
      update(s.id, { status: "done", rows: d.rows });
    } catch {
      update(s.id, { status: "error", error: "Serveur injoignable" });
    }
    return null;
  };

  const readAll = async () => {
    const queue = sheetsRef.current.filter((s) => s.status !== "done");
    if (!queue.length) return;
    setReading(true);
    let blocking: string | null = null;
    const worker = async () => {
      while (queue.length && !blocking) blocking = await readOne(queue.shift()!);
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    setReading(false);
    if (blocking) toast.error(blocking);
    else toast.success("Lecture terminée — vérifiez les emplacements avant de télécharger");
  };

  const setLocation = (sheetId: string, rowIdx: number, value: string) =>
    setSheets((prev) =>
      prev.map((s) =>
        s.id !== sheetId
          ? s
          : {
              ...s,
              rows: s.rows.map((r, i) =>
                i === rowIdx ? { ...r, locations: value.split(/[,;]/).map((x) => x.trim()).filter(Boolean) } : r
              ),
            }
      )
    );

  const allRows = useMemo(() => sheets.flatMap((s) => s.rows), [sheets]);
  const lines = useMemo(() => buildEmpStkLines(allRows, { depot, season }), [allRows, depot, season]);
  const withLocation = allRows.filter((r) => r.locations.length > 0).length;
  const errors = sheets.filter((s) => s.status === "error");
  const allRead = sheets.length > 0 && sheets.every((s) => s.status === "done");
  const seasonOk = isTexasSeason(season);
  const depotOk = depot.trim().length > 0;

  const download = () => downloadCsv(lines);

  return (
    <div>
      <Topbar title="Emplacement stock" />
      <div className="p-4 sm:p-6 lg:p-8 space-y-6">
        <PageHeader
          title="Emplacement stock"
          description="Déposez les photos des feuilles d'emplacements complétées à la main (RÉFÉRENCE, COL, EMPLACT). L'IA lit chaque feuille ; vous vérifiez, puis téléchargez EmpStk.csv à importer dans Texas (Emplacements de stock → Import emplacement via EmpStk.csv)."
        />

        <Card>
          <CardContent className="space-y-4">
            <div
              className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-10 cursor-pointer hover:bg-muted/40 transition-colors"
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                addFiles(e.dataTransfer.files);
              }}
            >
              <FileImage className="h-10 w-10 text-muted-foreground/60" />
              <div className="text-center">
                <p className="text-sm font-medium">
                  {sheets.length ? `${sheets.length} feuille(s) — cliquer pour en ajouter` : "Glisser les photos des feuilles ici ou cliquer"}
                </p>
                <p className="text-xs text-muted-foreground">Une photo par feuille, bien droite et nette (JPEG ou PNG)</p>
              </div>
              <input
                ref={inputRef}
                type="file"
                multiple
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <label className="space-y-1 text-sm">
                <span className="text-xs text-muted-foreground">Code dépôt</span>
                <Input value={depot} onChange={(e) => setDepot(e.target.value)} className="h-9 w-24 font-mono" />
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-xs text-muted-foreground">Code saison</span>
                <Input
                  value={season}
                  onChange={(e) => setSeason(e.target.value.toUpperCase())}
                  className={`h-9 w-24 font-mono ${seasonOk ? "" : "border-red-400"}`}
                />
              </label>
              <Button onClick={readAll} disabled={!sheets.length || reading || allRead} className="gap-2">
                {reading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanText className="h-4 w-4" />}
                Lire les feuilles
              </Button>
              <Button
                onClick={download}
                variant="outline"
                disabled={!allRead || reading || !lines.length || !seasonOk || !depotOk}
                className="gap-2"
              >
                <Download className="h-4 w-4" />
                Télécharger {EMPSTK_FILE_NAME}
              </Button>
              {sheets.length > 0 && (
                <Button variant="ghost" onClick={resetLot} disabled={reading} className="gap-2 ml-auto">
                  <Trash2 className="h-4 w-4" /> Nouveau lot
                </Button>
              )}
            </div>
            {!seasonOk && <p className="text-xs text-red-600">Code saison Texas attendu : 3 caractères (ex. W26, ou 000 pour les permanents).</p>}
            {lotId && (
              <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                <Cloud className="h-3.5 w-3.5" />
                {saveState === "saving"
                  ? "Enregistrement…"
                  : saveState === "error"
                    ? "Échec de l'enregistrement — vos lectures restent à l'écran, réessai à la prochaine modification."
                    : "Lot enregistré : retrouvez-le depuis n'importe quel appareil dans « Lots enregistrés »."}
              </p>
            )}
            {reading && (
              <p className="text-xs text-muted-foreground">
                {sheets.filter((s) => s.status === "done").length} / {sheets.length} feuilles lues…
              </p>
            )}
            {allRows.length > 0 && (
              <p className="text-sm">
                <strong>{lines.length}</strong> ligne(s) dans le fichier — {withLocation} référence·coloris avec
                emplacement sur {allRows.length} lus.
              </p>
            )}
          </CardContent>
        </Card>

        {errors.length > 0 && !reading && (
          <Card className="border-amber-200 bg-amber-50/40">
            <CardContent className="text-sm space-y-1">
              {errors.map((s) => (
                <p key={s.id}>
                  ⚠️ {s.fileName} : {s.error}. Relancez « Lire les feuilles ».
                </p>
              ))}
            </CardContent>
          </Card>
        )}

        {sheets.some((s) => s.rows.length > 0) && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <CardTitle className="text-base">Lignes lues</CardTitle>
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={showEmpty} onCheckedChange={setShowEmpty} />
                Afficher les lignes sans emplacement
              </label>
            </CardHeader>
            <CardContent className="space-y-6">
              {sheets
                .filter((s) => s.rows.length > 0)
                .map((s) => (
                  <div key={s.id} className="space-y-2">
                    <p className="text-xs text-muted-foreground">{s.fileName}</p>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-muted-foreground">
                          <th className="py-1 pr-3 font-medium">Référence</th>
                          <th className="py-1 pr-3 font-medium">Coloris</th>
                          <th className="py-1 font-medium">Emplacement(s)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {s.rows.map((r, i) =>
                          !showEmpty && r.locations.length === 0 ? null : (
                            <tr key={i} className="border-t">
                              <td className="py-1 pr-3 font-mono">{r.reference}</td>
                              <td className="py-1 pr-3 font-mono">{r.colorCode}</td>
                              <td className="py-1">
                                <div className="flex items-center gap-2">
                                  <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                                  <Input
                                    defaultValue={r.locations.join(", ")}
                                    placeholder="—"
                                    className="h-8 w-40 font-mono"
                                    onBlur={(e) => setLocation(s.id, i, e.target.value)}
                                  />
                                </div>
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                ))}
            </CardContent>
          </Card>
        )}

        {sheets.length > 0 && !sheets.some((s) => s.rows.length > 0) && !reading && (
          <p className="text-sm text-muted-foreground flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" /> Cliquez sur « Lire les feuilles » pour lancer la lecture.
          </p>
        )}

        {lots.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Lots enregistrés</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="py-1 pr-3 font-medium">Date</th>
                    <th className="py-1 pr-3 font-medium">Par</th>
                    <th className="py-1 pr-3 font-medium">Saison</th>
                    <th className="py-1 pr-3 font-medium">Feuilles</th>
                    <th className="py-1 pr-3 font-medium">Lignes</th>
                    <th className="py-1 font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {lots.map((l) => (
                    <tr key={l.id} className={`border-t ${l.id === lotId ? "bg-muted/50" : ""}`}>
                      <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDate(l.createdAt)}</td>
                      <td className="py-1.5 pr-3">{l.createdBy ?? "—"}</td>
                      <td className="py-1.5 pr-3 font-mono">{l.season}</td>
                      <td className="py-1.5 pr-3">{l.sheetCount}</td>
                      <td className="py-1.5 pr-3">{l.lineCount}</td>
                      <td className="py-1.5">
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => openLot(l.id)} disabled={reading}>
                            <FolderOpen className="h-4 w-4" /> Ouvrir
                          </Button>
                          <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => downloadLot(l.id)} disabled={!l.lineCount}>
                            <Download className="h-4 w-4" /> {EMPSTK_FILE_NAME}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => deleteLot(l.id)} disabled={reading} aria-label="Supprimer">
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
      </div>
    </div>
  );
}
