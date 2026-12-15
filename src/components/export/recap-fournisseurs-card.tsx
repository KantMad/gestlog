"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { texasSeasonCode } from "@/lib/repartition-xlsx";
import { cn } from "@/lib/utils";
import { Download, Factory, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";

// Récap fournisseurs : l'export commandes clients de Texas (« StatGen ») entre, un ZIP
// ressort avec UN FICHIER PAR FOURNISSEUR (« Aretex repart mag W26.xlsx ») = ce qu'il doit
// produire, client par client, mis en page. Même moteur que l'écran Répartition magasin
// (/api/repartition, format=zip). L'export Texas ne dit pas la saison : elle est saisie ici,
// préremplie d'après la saison choisie en haut de la page Exports.
//
// Tri des BOUTIQUES (et non des références : une boutique Country Classic commande aussi
// des produits partagés avec MCS). Dès le dépôt du fichier, la liste de ses boutiques
// s'affiche ; les Country Classic (commande sur un catalogue « Country Classic » de la
// saison) sont cochées d'office.

interface Result {
  suppliers: number;
  totalLines: number;
  totalDropped: number;
  missingRefs: string[];
  fileName: string;
  fileBase64: string;
}

interface Shop {
  code: string;
  ville: string;
  lines: number;
  pieces: number;
  country: boolean;
}

function downloadBase64(base64: string, fileName: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function RecapFournisseursCard({
  season,
}: {
  season: { id: string; year: number; type: string } | null;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [seasonCode, setSeasonCode] = useState("");
  useEffect(() => setSeasonCode(texasSeasonCode(season)), [season]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [shops, setShops] = useState<Shop[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loadingShops, setLoadingShops] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const seasonId = season?.id ?? "";

  // Boutiques du fichier (rechargées si la saison change : le repère Country Classic en dépend).
  useEffect(() => {
    if (!file) {
      setShops([]);
      setSelected(new Set());
      return;
    }
    let cancelled = false;
    (async () => {
      setLoadingShops(true);
      try {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("mode", "clients");
        fd.append("seasonId", seasonId);
        const res = await fetch("/api/repartition", { method: "POST", body: fd });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || "Fichier illisible");
        if (cancelled) return;
        const list: Shop[] = d.clients;
        setShops(list);
        const cc = list.filter((s) => s.country);
        setSelected(new Set((cc.length ? cc : list).map((s) => s.code)));
      } catch (e) {
        if (!cancelled) toast.error(e instanceof Error ? e.message : "Erreur");
      } finally {
        if (!cancelled) setLoadingShops(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [file, seasonId]);

  const countryCodes = useMemo(() => shops.filter((s) => s.country).map((s) => s.code), [shops]);
  const selectedPieces = shops.filter((s) => selected.has(s.code)).reduce((n, s) => n + s.pieces, 0);

  const pick = (codes: string[]) => {
    setSelected(new Set(codes));
    setResult(null);
  };
  const toggle = (code: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
    setResult(null);
  };

  const generate = async () => {
    if (!file || selected.size === 0) return;
    setBusy(true);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("format", "zip");
      fd.append("season", seasonCode);
      fd.append("clients", JSON.stringify([...selected]));
      const res = await fetch("/api/repartition", { method: "POST", body: fd });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Échec de la génération");
      downloadBase64(d.fileBase64, d.fileName);
      setResult(d);
      toast.success(`${d.suppliers} fichier(s) fournisseur téléchargés (zip)`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Factory className="h-4 w-4 text-orange-600" />
          Récap fournisseurs — commandes clients Texas
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Déposez l&apos;export commandes clients de Texas (<strong>StatGen</strong>) et choisissez
          les boutiques. Vous téléchargez un <strong>.zip</strong> avec <strong>un fichier par
          fournisseur</strong>, nommé « Aretex repart mag W26 » : ce qu&apos;il doit produire, client
          par client (Client, Ville, Référence, Coloris, tailles, TOTAL), avec la ville colorée par
          magasin.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Saison</span>
            <Input
              value={seasonCode}
              onChange={(e) => {
                setSeasonCode(e.target.value.toUpperCase());
                setResult(null);
              }}
              placeholder="W26"
              className="h-9 w-20"
            />
          </label>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => {
              setFile(e.target.files?.[0] || null);
              setResult(null);
              e.target.value = "";
            }}
          />
          <Button variant="outline" onClick={() => inputRef.current?.click()} className="gap-2">
            <Upload className="h-4 w-4" />
            {file ? file.name : "Choisir le fichier Texas"}
          </Button>
        </div>

        {file && (
          <div className="rounded-md border">
            <div className="flex flex-wrap items-center gap-2 border-b p-2 text-xs">
              <span className="font-medium">Boutiques</span>
              {loadingShops ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
              ) : (
                <span className="text-muted-foreground">
                  {selected.size}/{shops.length} cochée(s) · {selectedPieces} pièces
                </span>
              )}
              <div className="ml-auto flex gap-1.5">
                <button
                  type="button"
                  onClick={() => pick(countryCodes)}
                  disabled={countryCodes.length === 0}
                  className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-amber-800 hover:bg-amber-100 disabled:opacity-40"
                >
                  Country Classic ({countryCodes.length})
                </button>
                <button
                  type="button"
                  onClick={() => pick(shops.map((s) => s.code))}
                  className="rounded border px-2 py-0.5 hover:bg-accent"
                >
                  Toutes
                </button>
                <button
                  type="button"
                  onClick={() => pick([])}
                  className="rounded border px-2 py-0.5 text-muted-foreground hover:bg-accent"
                >
                  Aucune
                </button>
              </div>
            </div>
            <div className="grid max-h-64 gap-x-4 overflow-y-auto p-1 sm:grid-cols-2 lg:grid-cols-3">
              {shops.map((s) => (
                <label
                  key={s.code}
                  className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted/50"
                >
                  <input
                    type="checkbox"
                    checked={selected.has(s.code)}
                    onChange={() => toggle(s.code)}
                    className="h-3.5 w-3.5"
                  />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-mono text-xs">{s.code}</span>{" "}
                    <span className="text-xs text-muted-foreground">
                      {s.ville || "—"} · {s.pieces} pcs
                    </span>
                  </span>
                  {s.country && (
                    <span
                      className={cn(
                        "rounded px-1 text-[10px] font-semibold",
                        "bg-amber-100 text-amber-800"
                      )}
                      title="Commande sur un catalogue Country Classic de la saison"
                    >
                      CC
                    </span>
                  )}
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={generate}
            disabled={!file || busy || loadingShops || selected.size === 0}
            className="gap-2"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Exporter le récap
          </Button>
          {result && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => downloadBase64(result.fileBase64, result.fileName)}
              className="gap-2"
            >
              <Download className="h-4 w-4" />
              Retélécharger
            </Button>
          )}
        </div>

        {result && (
          <div className="text-xs text-muted-foreground space-y-1">
            <p>
              {result.fileName} · {result.suppliers} fichier(s) fournisseur · {result.totalLines} ligne(s)
            </p>
            {result.totalDropped > 0 && (
              <p className="text-amber-700">
                ⚠️ {result.totalDropped} pièce(s) avec une taille hors de la grille de leur onglet.
              </p>
            )}
            {result.missingRefs.length > 0 && (
              <p className="text-amber-700">
                ⚠️ {result.missingRefs.length} référence(s) absentes du catalogue GestLog (tailles
                devinées) : {result.missingRefs.slice(0, 8).join(", ")}
                {result.missingRefs.length > 8 ? "…" : ""}
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
