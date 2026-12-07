"use client";

// Bulle « ? » — présente sur CHAQUE écran de l'application.
//
// Elle ouvre l'aide de l'écran où l'utilisateur se trouve, dans un panneau latéral, sans
// lui faire quitter son travail ni chercher dans le centre d'aide.
//
// Montée une seule fois dans `app/(app)/layout.tsx` : un nouvel écran est donc couvert
// sans rien ajouter, du moment qu'il a une fiche rattachée (ce que verrouille
// `aide-ecran.test.ts`).

import { useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { ArrowRight, CircleQuestionMark, GraduationCap, LifeBuoy, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { fichesPourChemin } from "@/lib/aide-ecran";
import { searchHelp } from "@/lib/aide-recherche-fiches";
import { canAccessScreen } from "@/lib/screens";
import { useAuth } from "@/lib/auth-context";
import { CorpsFiche, whereLabel } from "./article-body";

export function BulleAide() {
  const pathname = usePathname() || "";

  // On mémorise l'écran pour lequel le panneau a été ouvert, pas un simple « ouvert ».
  // Changer d'écran le referme donc TOUT SEUL : la disposition de l'application n'est pas
  // remontée d'une page à l'autre, et un panneau resté ouvert parlerait de l'écran
  // précédent.
  const [ouvertPour, setOuvertPour] = useState<string | null>(null);
  const ouvert = ouvertPour === pathname;
  // Recherche « je me perds » : une phrase → les écrans qui y répondent, sans quitter l'écran.
  const [question, setQuestion] = useState("");
  const { user } = useAuth();
  const reponses = useMemo(() => (question.trim() ? searchHelp(question, 5) : []), [question]);

  // Inutile sur le centre d'aide lui-même : on y est déjà.
  if (pathname === "/aide" || pathname.startsWith("/aide/")) return null;

  const fiches = fichesPourChemin(pathname);
  const where = fiches.length > 0 ? whereLabel(fiches[0].article.screen) : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOuvertPour(pathname)}
        aria-label="Aide de cet écran"
        title="Aide de cet écran"
        className={cn(
          "fixed bottom-4 right-4 z-30 flex h-11 w-11 items-center justify-center rounded-full",
          "bg-primary text-primary-foreground shadow-lg ring-1 ring-black/5",
          "transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2",
          "focus-visible:ring-primary focus-visible:ring-offset-2 print:hidden"
        )}
      >
        <CircleQuestionMark className="h-5 w-5" />
      </button>

      <Sheet open={ouvert} onOpenChange={(o) => setOuvertPour(o ? pathname : null)}>
        <SheetContent side="right" className="w-full overflow-y-auto p-0 sm:max-w-md">
          <SheetHeader className="border-b px-5 py-4">
            <SheetTitle className="flex items-center gap-2 text-base">
              <LifeBuoy className="h-4 w-4 text-primary" />
              Aide de cet écran
            </SheetTitle>
            {where && <p className="text-xs text-muted-foreground">Menu : {where}</p>}
          </SheetHeader>

          <div className="border-b px-5 py-4 space-y-2">
            <label className="text-xs font-medium text-muted-foreground" htmlFor="bulle-question">
              Tu cherches autre chose ? Écris ta question
            </label>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="bulle-question"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ex. « où je renomme les photos ? »"
                className="h-9 pl-8"
              />
            </div>
            {question.trim() &&
              (reponses.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Rien trouvé.{" "}
                  <Link href="/aide" className="underline">
                    Voir le plan du menu
                  </Link>
                </p>
              ) : (
                <ul className="space-y-1">
                  {reponses.map(({ item: { article } }) => {
                    const ecran = article.screen;
                    const ok = !!ecran && !!user && canAccessScreen(user.role, user.screenAccess, ecran);
                    const ou = whereLabel(ecran);
                    return (
                      <li key={article.id}>
                        <Link
                          href={ok ? ecran! : `/aide?q=${encodeURIComponent(question)}`}
                          onClick={() => setQuestion("")}
                          className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-sm transition-colors hover:bg-accent"
                        >
                          <span>
                            <span className="mr-1">{article.icon}</span>
                            {article.title}
                            {ou && <span className="block text-xs text-muted-foreground">Menu : {ou}</span>}
                          </span>
                          <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ))}
          </div>

          <div className="space-y-6 px-5 py-4">
            {fiches.length === 0 ? (
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  Cet écran n&apos;a pas encore de fiche d&apos;aide. La recherche du centre
                  d&apos;aide couvre tout le reste de l&apos;outil.
                </p>
                <Link
                  href="/aide"
                  className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  <Search className="h-3.5 w-3.5 text-primary" />
                  Chercher dans l&apos;aide
                </Link>
              </div>
            ) : (
              fiches.map(({ article }) => (
                <div key={article.id} className="space-y-3">
                  <p className="flex items-center gap-2 font-medium text-foreground">
                    <span className="text-lg">{article.icon}</span>
                    {article.title}
                  </p>
                  {/* Pas de raccourci « Menu : … » ici : on est déjà sur l'écran. */}
                  <CorpsFiche article={article} lienEcran={false} />
                </div>
              ))
            )}
          </div>

          <div className="mt-2 flex flex-wrap gap-2 border-t px-5 py-4">
            <Link
              href="/aide/tutoriel"
              className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-accent"
            >
              <GraduationCap className="h-3.5 w-3.5 text-primary" />
              Tutoriel complet
            </Link>
            <Link
              href="/aide"
              className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-accent"
            >
              <LifeBuoy className="h-3.5 w-3.5 text-primary" />
              Tout le centre d&apos;aide
            </Link>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
