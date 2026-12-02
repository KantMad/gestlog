import { describe, it, expect } from "vitest";
import { fichesPourChemin, fichesDuTutoriel } from "./aide-ecran";
import { APP_SCREEN_KEYS } from "./screens";
import { HELP_THEMES } from "@/app/(app)/aide/content";

describe("fiche d'aide de l'écran courant", () => {
  it("trouve une fiche pour CHAQUE écran de l'application", () => {
    // Sans cela, la bulle « ? » serait muette sur un écran — c'est justement ce qu'elle
    // est censée ne jamais être.
    const sansFiche = APP_SCREEN_KEYS.filter((k) => fichesPourChemin(k).length === 0);
    expect(sansFiche).toEqual([]);
  });

  it("retient le rattachement le plus spécifique", () => {
    const fiches = fichesPourChemin("/import/receptions");
    expect(fiches.length).toBeGreaterThan(0);
    expect(fiches.every((f) => f.article.screen === "/import/receptions")).toBe(true);
  });

  it("garde l'écran parent quand le chemin n'a pas de fiche plus précise", () => {
    const fiches = fichesPourChemin("/import");
    expect(fiches.every((f) => f.article.screen === "/import")).toBe(true);
  });

  it("suit un chemin enfant inconnu jusqu'à la fiche du parent", () => {
    const fiches = fichesPourChemin("/recap/un-client-quelconque");
    expect(fiches.length).toBeGreaterThan(0);
    expect(fiches[0].article.screen).toBe("/recap");
  });

  it("ne confond pas deux écrans dont l'un préfixe l'autre par la chaîne", () => {
    // « /controle-commandes » ne doit pas répondre pour « /controle-tio-texas ».
    const fiches = fichesPourChemin("/controle-tio-texas");
    expect(fiches.every((f) => f.article.screen === "/controle-tio-texas")).toBe(true);
  });

  it("tolère une barre oblique finale", () => {
    expect(fichesPourChemin("/export/")).toEqual(fichesPourChemin("/export"));
  });

  it("ne rend rien pour un chemin hors application", () => {
    expect(fichesPourChemin("/login")).toEqual([]);
    expect(fichesPourChemin("")).toEqual([]);
  });

  it("rend toutes les fiches d'un écran qui en compte plusieurs", () => {
    const fiches = fichesPourChemin("/allocation");
    expect(fiches.length).toBeGreaterThan(1);
    expect(new Set(fiches.map((f) => f.article.id)).size).toBe(fiches.length);
  });

  it("accompagne chaque fiche de son thème", () => {
    for (const f of fichesPourChemin("/export")) {
      expect(HELP_THEMES.some((t) => t.id === f.theme.id)).toBe(true);
      expect(f.theme.articles).toContain(f.article);
    }
  });
});

describe("tutoriel", () => {
  const etapes = fichesDuTutoriel();

  it("existe et forme un parcours", () => {
    expect(etapes.length).toBeGreaterThanOrEqual(7);
  });

  it("donne une marche à suivre à chaque étape", () => {
    for (const a of etapes) {
      expect(a.etapes?.length, `fiche ${a.id}`).toBeGreaterThan(0);
    }
  });

  it("renvoie vers des écrans qui existent", () => {
    for (const a of etapes) {
      if (!a.screen) continue;
      expect(APP_SCREEN_KEYS, `fiche ${a.id}`).toContain(a.screen);
    }
  });

  it("n'a aucun identifiant de fiche en double dans tout le centre d'aide", () => {
    const ids = HELP_THEMES.flatMap((t) => t.articles.map((a) => a.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
