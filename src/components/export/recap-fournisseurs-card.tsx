"use client";

import { useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Download, Factory, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";

// Récap fournisseurs : l'export commandes clients de Texas (« StatGen ») entre, un
// classeur mis en page ressort, avec UN ONGLET PAR FOURNISSEUR = ce qu'il doit produire,
// client par client. Même moteur que l'écran Répartition magasin (/api/repartition).

interface Result {
  suppliers: number;
  totalLines: number;
  totalDropped: number;
  missingRefs: string[];
  fileName: string;
  fileBase64: string;
}

function downloadBase64(base64: string, fileName: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function RecapFournisseursCard() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const generate = async () => {
    if (!file) return;
    setBusy(true);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/repartition", { method: "POST", body: fd });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Échec de la génération");
      const name = String(d.fileName || "recap.xlsx").replace(/ - repartition\.xlsx$/, " - recap fournisseurs.xlsx");
      downloadBase64(d.fileBase64, name);
      setResult({ ...d, fileName: name });
      toast.success(`${d.suppliers} onglet(s) fournisseur téléchargés`);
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
          Déposez l&apos;export commandes clients de Texas (<strong>StatGen</strong>). Le fichier
          téléchargé contient <strong>un onglet par fournisseur</strong> : ce qu&apos;il doit produire,
          client par client (Client, Ville, Référence, Coloris, tailles, TOTAL), avec la ville
          colorée par magasin.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => {
              setFile(e.target.files?.[0] || null);
              setResult(null);
            }}
          />
          <Button variant="outline" onClick={() => inputRef.current?.click()} className="gap-2">
            <Upload className="h-4 w-4" />
            {file ? file.name : "Choisir le fichier Texas"}
          </Button>
          <Button onClick={generate} disabled={!file || busy} className="gap-2">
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
              {result.suppliers} fournisseur(s) · {result.totalLines} ligne(s)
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
