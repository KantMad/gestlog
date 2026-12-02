// Quelle(s) fiche(s) d'aide correspondent à l'écran où se trouve l'utilisateur ?
//
// Sert à la bulle « ? » présente sur chaque écran : elle ouvre l'aide de l'écran courant,
// sans faire chercher dans le centre d'aide.
//
// ⚠️ Le rattachement se fait sur `HelpArticle.screen`, jamais sur un libellé recopié :
// déplacer une entrée de menu ou renommer un écran ne casse donc rien.

import { HELP_THEMES, type HelpArticle, type HelpTheme } from "@/app/(app)/aide/content";

export interface FicheEcran {
  article: HelpArticle;
  theme: HelpTheme;
}

/**
 * Fiches de l'écran correspondant à ce chemin, de la plus pertinente à la moins.
 *
 * 🔴 Seul le rattachement le PLUS SPÉCIFIQUE est retenu. Sur `/import/receptions`, les
 * fiches de la correction de réception gagnent contre celles de `/import` — sinon l'aide
 * de l'écran parent noierait celle de l'écran réellement affiché.
 *
 * Plusieurs fiches peuvent légitimement partager un écran (la répartition en a neuf) :
 * elles sont toutes renvoyées, dans l'ordre du centre d'aide.
 */
export function fichesPourChemin(pathname: string): FicheEcran[] {
  const chemin = (pathname || "").replace(/\/+$/, "") || "/";

  const candidates: { fiche: FicheEcran; longueur: number }[] = [];
  for (const theme of HELP_THEMES) {
    for (const article of theme.articles) {
      const screen = article.screen;
      if (!screen) continue;
      if (chemin === screen || chemin.startsWith(screen + "/")) {
        candidates.push({ fiche: { article, theme }, longueur: screen.length });
      }
    }
  }
  if (candidates.length === 0) return [];

  const plusSpecifique = Math.max(...candidates.map((c) => c.longueur));
  return candidates.filter((c) => c.longueur === plusSpecifique).map((c) => c.fiche);
}

/** Le thème « Tutoriel », porte d'entrée proposée quand un écran n'a pas de fiche. */
export const ID_THEME_TUTORIEL = "tutoriel";

/** Les fiches du tutoriel, dans l'ordre du parcours. */
export function fichesDuTutoriel(): HelpArticle[] {
  return HELP_THEMES.find((t) => t.id === ID_THEME_TUTORIEL)?.articles ?? [];
}
