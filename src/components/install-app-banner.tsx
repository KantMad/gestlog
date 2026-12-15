"use client";

import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";
import { Button } from "@/components/ui/button";

// Bandeau « Installer GestLog sur ce téléphone » (PWA). Visible seulement sur téléphone,
// hors application déjà installée, jusqu'à ce que l'utilisateur le ferme.
// - Android / Chrome : un bouton qui ouvre la fenêtre d'installation du navigateur.
// - iPhone : Safari n'offre pas ce bouton → on explique le geste (Partager → Sur l'écran d'accueil).

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "gestlog-install-banner-closed";

export function InstallAppBanner() {
  const [mode, setMode] = useState<"hidden" | "android" | "ios">("hidden");
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const isPhone = window.matchMedia("(max-width: 820px)").matches && "ontouchstart" in window;
    if (standalone || !isPhone || localStorage.getItem(DISMISS_KEY)) return;

    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as InstallPromptEvent);
      setMode("android");
    };
    const onInstalled = () => setMode("hidden");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    // iPhone : pas d'événement d'installation, on affiche directement l'explication.
    const t = ios ? setTimeout(() => setMode("ios"), 0) : undefined;
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      if (t) clearTimeout(t);
    };
  }, []);

  if (mode === "hidden") return null;

  const close = () => {
    localStorage.setItem(DISMISS_KEY, "1");
    setMode("hidden");
  };

  const install = async () => {
    if (!promptEvent) return;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === "accepted") setMode("hidden");
    setPromptEvent(null);
  };

  return (
    <div className="fixed inset-x-3 bottom-3 z-50 rounded-xl border bg-background p-4 shadow-lg">
      <button onClick={close} className="absolute right-2 top-2 p-1 text-muted-foreground" aria-label="Fermer">
        <X className="h-4 w-4" />
      </button>
      <p className="pr-6 text-sm font-medium">📲 Installer GestLog sur ce téléphone</p>
      {mode === "android" ? (
        <>
          <p className="mt-1 text-xs text-muted-foreground">
            GestLog aura son icône sur l&apos;écran d&apos;accueil, comme une application.
          </p>
          <Button onClick={install} size="sm" className="mt-3 w-full gap-2">
            <Download className="h-4 w-4" /> Installer
          </Button>
        </>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
          Touchez <Share className="inline h-3.5 w-3.5 -mt-0.5" /> <strong>Partager</strong> en bas de l&apos;écran, puis{" "}
          <strong>« Sur l&apos;écran d&apos;accueil »</strong> et <strong>Ajouter</strong>. GestLog aura son icône comme une
          application.
        </p>
      )}
    </div>
  );
}
