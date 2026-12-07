"use client";

import { useEffect, useMemo, useState } from "react";
import { Topbar } from "@/components/layout/topbar";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Search, ArrowLeft, ChevronRight, LifeBuoy, Compass, GraduationCap, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { visibleNav, isGroup, NAV_FOOTER } from "@/lib/navigation";
import { canAccessScreen } from "@/lib/screens";
import { searchHelp } from "@/lib/aide-recherche-fiches";
import { useAuth } from "@/lib/auth-context";
import { HELP_THEMES, type HelpArticle } from "./content";
import { CorpsFiche, whereLabel } from "@/components/aide/article-body";

function ArticleCard({ article, themeTitle, defaultOpen = false }: { article: HelpArticle; themeTitle?: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const { user } = useAuth();
  const where = whereLabel(article.screen);
  // Lien direct vers l'écran, seulement s'il est ouvert à la personne.
  const canGo = !!article.screen && !!user && canAccessScreen(user.role, user.screenAccess, article.screen);
  return (
    <div className="rounded-lg border bg-card">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen((o) => !o);
          }
        }}
        className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-lg">{article.icon}</span>
          <span className="font-medium">{article.title}</span>
          {where && (
            <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs font-normal text-muted-foreground">
              <Compass className="h-3 w-3" />
              {where}
            </span>
          )}
        </span>
        <div className="flex items-center gap-2">
          {canGo && (
            <Link
              href={article.screen!}
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90"
            >
              Ouvrir l&apos;écran
              <ArrowRight className="h-3 w-3" />
            </Link>
          )}
          {themeTitle && (
            <span className="hidden rounded bg-secondary px-1.5 py-0.5 text-xs text-muted-foreground sm:inline">
              {themeTitle}
            </span>
          )}
          <ChevronRight className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-90")} />
        </div>
      </div>
      {open && (
        <div className="border-t px-4 py-4">
          <CorpsFiche article={article} />
        </div>
      )}
    </div>
  );
}

/**
 * Plan du menu — construit depuis NAV_TREE et filtré par les droits de l'utilisateur.
 * On n'annonce jamais un écran auquel la personne n'a pas accès, et l'ordre affiché est
 * exactement celui du menu réel.
 */
function MenuMap() {
  const { user } = useAuth();
  const entries = useMemo(
    () => visibleNav(user?.role, user?.screenAccess),
    [user?.role, user?.screenAccess]
  );

  const blocks: { group: string | null; items: { href: string; label: string }[] }[] = [];
  const direct: { href: string; label: string }[] = [];
  for (const e of entries) {
    if (isGroup(e)) blocks.push({ group: e.label, items: e.items });
    else direct.push(e);
  }
  if (direct.length) blocks.unshift({ group: null, items: direct });
  blocks.push({ group: null, items: NAV_FOOTER });

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Compass className="h-4 w-4 text-primary" />
        <h2 className="text-base font-semibold">Où se trouve quoi ?</h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Le plan complet du menu de gauche. Clique sur un écran pour y aller directement.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {blocks.map((b, i) => (
          <div key={i} className="rounded-xl border bg-card p-4">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {b.group ?? "Accès direct"}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {b.items.map((it) => (
                <Link
                  key={it.href}
                  href={it.href}
                  className="rounded-md border px-2 py-1 text-xs font-medium transition-colors hover:border-primary/40 hover:bg-accent"
                >
                  {it.label}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AidePage() {
  const [query, setQuery] = useState("");
  const [activeTheme, setActiveTheme] = useState<string | null>(null);

  // /aide?q=… (lien depuis la bulle « ? ») : la recherche arrive déjà remplie.
  useEffect(() => {
    const q0 = new URLSearchParams(window.location.search).get("q");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture unique de l'URL au montage
    if (q0) setQuery(q0);
  }, []);

  // Recherche par phrase : petits mots ignorés, racines, synonymes métier, classement par
  // pertinence (cf. src/lib/aide-recherche.ts). La 1re réponse est ouverte d'office.
  const q = query.trim();
  const results = useMemo(() => (q ? searchHelp(q, 12) : []), [q]);

  const theme = HELP_THEMES.find((t) => t.id === activeTheme) || null;

  return (
    <div>
      <Topbar title="Centre d'aide" />
      <div className="mx-auto max-w-4xl p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Hero + recherche */}
        <div className="rounded-2xl border bg-gradient-to-br from-primary/10 via-primary/5 to-transparent p-6 sm:p-8">
          <div className="flex items-center gap-2 text-sm font-medium text-primary">
            <LifeBuoy className="h-4 w-4" />
            Centre d&apos;aide GestLog
          </div>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Comment peut-on t&apos;aider ? 👋</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Écris ta question comme tu la poserais (« où je vois les chemises fabriquées ? »), ou explore les thématiques. Chaque fiche explique{" "}
            <strong>à quoi ça sert</strong>, <strong>comment faire</strong> et{" "}
            <strong>ce qu&apos;il faut savoir</strong>.
          </p>
          <div className="relative mt-4">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveTheme(null);
              }}
              placeholder="Ex. « où je renomme les photos ? », « commandes pas encore livrées », « Texas »…"
              className="h-11 pl-9 text-base"
            />
          </div>
        </div>

        {/* Résultats de recherche */}
        {q ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {results.length
                ? `${results.length} fiche${results.length > 1 ? "s" : ""}, la plus probable en premier`
                : "Aucune fiche"}{" "}
              pour «&nbsp;{query}&nbsp;»
            </p>
            {results.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  Rien trouvé. Essaie avec d&apos;autres mots (ex. « répartition », « code barre »,
                  « livraison »), ou efface la recherche pour voir le plan du menu.
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-2">
                {results.map((r, i) => (
                  <ArticleCard
                    key={`${q}|${r.item.article.id}`}
                    article={r.item.article}
                    themeTitle={r.item.themeTitle}
                    defaultOpen={i === 0}
                  />
                ))}
              </div>
            )}
          </div>
        ) : theme ? (
          /* Une thématique ouverte */
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setActiveTheme(null)}
              className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
              Toutes les thématiques
            </button>
            <div className="flex items-center gap-3">
              <span className="text-3xl">{theme.emoji}</span>
              <div>
                <h2 className="text-xl font-bold">{theme.title}</h2>
                <p className="text-sm text-muted-foreground">{theme.blurb}</p>
              </div>
            </div>
            <div className="space-y-2 pt-1">
              {theme.articles.map((a) => (
                <ArticleCard key={a.id} article={a} />
              ))}
            </div>
          </div>
        ) : (
          /* Grille des thématiques */
          <div className="grid gap-3 sm:grid-cols-2">
            {HELP_THEMES.map((t) => {
              // Le tutoriel est un PARCOURS : on l'ouvre en entier, pas en accordéon.
              const tuile = (
                <>
                  <div className="flex items-start justify-between">
                    <span className="text-2xl">{t.emoji}</span>
                    {t.id === "tutoriel" ? (
                      <GraduationCap className="h-4 w-4 text-primary" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                    )}
                  </div>
                  <p className="mt-2 font-semibold">{t.title}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{t.blurb}</p>
                  <p className="mt-2 text-xs text-muted-foreground/70">
                    {t.id === "tutoriel"
                      ? `${t.articles.length} étapes`
                      : `${t.articles.length} fiche${t.articles.length > 1 ? "s" : ""}`}
                  </p>
                </>
              );
              const classes =
                "group rounded-xl border bg-card p-4 text-left transition-colors hover:border-primary/40 hover:bg-accent/40";
              return t.id === "tutoriel" ? (
                <Link key={t.id} href="/aide/tutoriel" className={cn(classes, "border-primary/30")}>
                  {tuile}
                </Link>
              ) : (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTheme(t.id)}
                  className={classes}
                >
                  {tuile}
                </button>
              );
            })}
          </div>
        )}

        {/* Le plan du menu n'est utile qu'en navigation libre : pendant une recherche
            ou dans une thématique, il éloignerait du résultat. */}
        {!q && !theme && (
          <div className="border-t pt-6">
            <MenuMap />
          </div>
        )}

        <p className="pt-2 text-center text-xs text-muted-foreground">
          Une question sans réponse ici ? Signale-la à l&apos;administrateur de l&apos;outil.
        </p>
      </div>
    </div>
  );
}
