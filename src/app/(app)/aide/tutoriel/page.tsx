"use client";

// Tutoriel — le parcours complet, en une seule page qui se lit de haut en bas.
//
// Le centre d'aide (/aide) répond à « j'ai une question sur cet écran ». Cette page-ci
// répond à « je découvre l'outil, par où je commence ». Même source de contenu
// (`content.ts`, thème « tutoriel ») : une étape corrigée l'est aux deux endroits.

import Link from "next/link";
import { Topbar } from "@/components/layout/topbar";
import { ArrowRight, Compass, GraduationCap, LifeBuoy } from "lucide-react";
import { fichesDuTutoriel } from "@/lib/aide-ecran";
import { Etapes, RichLine, whereLabel } from "@/components/aide/article-body";

export default function TutorielPage() {
  const etapes = fichesDuTutoriel();

  return (
    <div>
      <Topbar title="Tutoriel" />
      <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6 lg:p-8">
        <div className="rounded-2xl border bg-gradient-to-br from-primary/10 via-primary/5 to-transparent p-6 sm:p-8">
          <div className="flex items-center gap-2 text-sm font-medium text-primary">
            <GraduationCap className="h-4 w-4" />
            Tutoriel
          </div>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Se servir de GestLog 🎓</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Le parcours complet, dans l&apos;ordre où on travaille : de la saison qui commence
            au fichier qu&apos;on envoie à l&apos;usine. Chaque étape renvoie vers l&apos;écran
            concerné — tu peux la faire en vrai au fur et à mesure.
          </p>
          <p className="mt-3 text-xs text-muted-foreground">
            Compte une vingtaine de minutes pour tout parcourir. Rien de ce qui est décrit ici
            n&apos;écrit quoi que ce soit tant que tu ne valides pas.
          </p>
        </div>

        {/* Sommaire : sur un parcours long, savoir où l'on va évite de décrocher. */}
        <nav className="rounded-xl border bg-card p-4">
          <p className="mb-2 text-sm font-semibold">Les étapes</p>
          <ol className="space-y-1 text-sm">
            {etapes.map((a) => (
              <li key={a.id}>
                <a
                  href={`#${a.id}`}
                  className="flex items-center gap-2 text-muted-foreground transition-colors hover:text-foreground"
                >
                  <span>{a.icon}</span>
                  <span>{a.title}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {etapes.map((a) => {
          const where = whereLabel(a.screen);
          return (
            <section
              key={a.id}
              id={a.id}
              className="scroll-mt-20 space-y-3 rounded-xl border bg-card p-5"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-2xl">{a.icon}</span>
                <h2 className="text-lg font-bold">{a.title}</h2>
                {where && a.screen && (
                  <Link
                    href={a.screen}
                    className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent"
                  >
                    <Compass className="h-3.5 w-3.5 text-primary" />
                    {where}
                    <ArrowRight className="h-3 w-3 text-muted-foreground" />
                  </Link>
                )}
              </div>

              {a.etapes && a.etapes.length > 0 && (
                <div className="text-sm text-muted-foreground">
                  <Etapes etapes={a.etapes} />
                </div>
              )}

              {a.sections.map((s, i) => (
                <div key={i} className="space-y-1.5 text-sm text-muted-foreground">
                  {s.h && <p className="font-semibold text-foreground">{s.h}</p>}
                  <ul className="space-y-1">
                    {s.lines.map((l, j) => (
                      <li key={j} className="flex gap-2">
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-muted-foreground/50" />
                        <span>
                          <RichLine text={l} />
                        </span>
                      </li>
                    ))}
                  </ul>
                  {s.tip && (
                    <div className="mt-2 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                      <span className="mt-0.5">💡</span>
                      <span>
                        <RichLine text={s.tip} />
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </section>
          );
        })}

        <div className="rounded-xl border bg-muted/30 p-5 text-sm text-muted-foreground">
          <p className="font-semibold text-foreground">Et après ?</p>
          <p className="mt-1">
            Chaque écran a sa propre fiche, plus détaillée : clique sur le bouton rond{" "}
            <strong>?</strong> en bas à droite, ou ouvre le centre d&apos;aide pour chercher un
            mot-clé.
          </p>
          <Link
            href="/aide"
            className="mt-3 inline-flex items-center gap-1.5 rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          >
            <LifeBuoy className="h-3.5 w-3.5 text-primary" />
            Centre d&apos;aide
            <ArrowRight className="h-3 w-3 text-muted-foreground" />
          </Link>
        </div>
      </div>
    </div>
  );
}
