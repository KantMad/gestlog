// Index de recherche du centre d'aide, construit depuis les fiches (`aide/content.ts`) et le
// menu réel (`menuPath`). Moteur : `aide-recherche.ts`.

import { HELP_THEMES, type HelpArticle } from "@/app/(app)/aide/content";
import { buildIndex, search, type SearchResult } from "./aide-recherche";
import { menuPath } from "./navigation";

export interface HelpHit {
  article: HelpArticle;
  themeTitle: string;
}

function where(screen?: string): string {
  const p = screen ? menuPath(screen) : null;
  return p ? [p.group, p.label].filter(Boolean).join(" ") : "";
}

let cached: ReturnType<typeof buildIndex<HelpHit>> | null = null;

export function helpIndex() {
  cached ??= buildIndex<HelpHit>(
    HELP_THEMES.flatMap((t) =>
      t.articles.map((a) => ({
        item: { article: a, themeTitle: `${t.emoji} ${t.title}` },
        title: a.title,
        where: where(a.screen),
        keywords: a.keywords,
        body: [
          ...(a.etapes ?? []),
          ...a.sections.flatMap((s) => [s.h ?? "", ...s.lines, s.tip ?? ""]),
        ]
          .join(" ")
          .replace(/\*\*/g, ""),
      }))
    )
  );
  return cached;
}

export function searchHelp(query: string, limit?: number): SearchResult<HelpHit>[] {
  return search(helpIndex(), query, limit);
}
