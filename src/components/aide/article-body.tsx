"use client";

// Rendu d'une fiche d'aide, partagé par le centre d'aide (/aide) et la bulle « ? »
// présente sur chaque écran. Une seule mise en forme pour les deux : une fiche corrigée
// se corrige partout.

import Link from "next/link";
import { ArrowRight, Compass, Lightbulb } from "lucide-react";
import { menuPath } from "@/lib/navigation";
import type { HelpArticle } from "@/app/(app)/aide/content";

/** Libellé de l'emplacement d'une fiche dans le menu, calculé depuis NAV_TREE. */
export function whereLabel(screen?: string): string | null {
  const p = screen ? menuPath(screen) : null;
  if (!p) return null;
  return p.group ? `${p.group} › ${p.label}` : p.label;
}

/**
 * Rendu d'une ligne avec **gras** inline — petit parseur maison, le contenu est maîtrisé
 * (il vient de `content.ts`, jamais d'une saisie utilisateur).
 */
export function RichLine({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("**") && p.endsWith("**") ? (
          <strong key={i} className="font-semibold text-foreground">
            {p.slice(2, -2)}
          </strong>
        ) : (
          <span key={i}>{p}</span>
        )
      )}
    </>
  );
}

/** La marche à suivre, numérotée. */
export function Etapes({ etapes }: { etapes: string[] }) {
  return (
    <ol className="space-y-2">
      {etapes.map((e, i) => (
        <li key={i} className="flex gap-2.5">
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
            {i + 1}
          </span>
          <span>
            <RichLine text={e} />
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * Corps d'une fiche : où la trouver dans le menu, la marche à suivre, puis les sections.
 *
 * `lienEcran` : afficher le raccourci « Menu : … » vers l'écran concerné. Inutile dans la
 * bulle quand on est DÉJÀ sur cet écran — on ne propose pas d'aller là où on est.
 */
export function CorpsFiche({
  article,
  lienEcran = true,
}: {
  article: HelpArticle;
  lienEcran?: boolean;
}) {
  const where = whereLabel(article.screen);
  return (
    <div className="space-y-4 text-sm text-muted-foreground">
      {lienEcran && where && article.screen && (
        <Link
          href={article.screen}
          className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
        >
          <Compass className="h-3.5 w-3.5 text-primary" />
          Menu : {where}
          <ArrowRight className="h-3 w-3 text-muted-foreground" />
        </Link>
      )}

      {article.etapes && article.etapes.length > 0 && (
        <div className="space-y-2">
          <p className="font-semibold text-foreground">Marche à suivre</p>
          <Etapes etapes={article.etapes} />
        </div>
      )}

      {article.sections.map((s, i) => (
        <div key={i} className="space-y-1.5">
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
              <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <RichLine text={s.tip} />
              </span>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
