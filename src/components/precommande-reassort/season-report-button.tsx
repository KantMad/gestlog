"use client";

import { useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildSeasonReport, type ReportInput } from "@/lib/season-report";

const POPUP_BLOCKED = "Le navigateur a bloqué l'ouverture du document. Autorise les fenêtres pour GestLog, puis réessaie.";

/** Ouvre le document pour la direction dans un onglet : relecture, corrections, puis PDF. */
export function SeasonReportButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const open = async () => {
    // Ouvert tout de suite, pendant le clic : après l'attente, le navigateur le bloquerait.
    const tab = window.open("", "_blank");
    if (!tab) return setError(POPUP_BLOCKED);
    tab.document.body.textContent = "Préparation du document…";
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/precommande-reassort/document");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const report = buildSeasonReport((await res.json()) as ReportInput);
      if (!report) {
        tab.close();
        return setError("Il faut au moins deux saisons complètes pour faire le document.");
      }
      if (tab.closed) return;
      tab.document.open();
      tab.document.write(report.html);
      tab.document.close();
      tab.document.getElementById("save")?.addEventListener("click", () => tab.print());
    } catch (e) {
      console.error("Erreur document direction:", e);
      tab.close();
      setError("Le document n'a pas pu être préparé. Réessaie dans un instant.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="outline" onClick={open} disabled={busy}>
        {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <FileText className="h-4 w-4 mr-2" />}
        Document pour la direction
      </Button>
      {error && (
        <p role="alert" className="w-full text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
