import { describe, it, expect } from "vitest";
import { parseScreenAccess, screenForPath, screensForPath, canAccessScreen, isLongSessionAccount } from "./screens";

describe("parseScreenAccess", () => {
  it("null/vide → null (accès à tout)", () => {
    expect(parseScreenAccess(null)).toBeNull();
    expect(parseScreenAccess("")).toBeNull();
  });
  it("JSON tableau → tableau", () => {
    expect(parseScreenAccess('["/reassort","/btoc"]')).toEqual(["/reassort", "/btoc"]);
  });
  it("tableau direct → tableau", () => {
    expect(parseScreenAccess(["/reassort"])).toEqual(["/reassort"]);
  });
  it("JSON invalide → null", () => {
    expect(parseScreenAccess("{bad")).toBeNull();
  });
});

describe("screenForPath", () => {
  it("page → son écran", () => {
    expect(screenForPath("/reassort")).toBe("/reassort");
    expect(screenForPath("/recap/abc")).toBe("/recap");
  });
  it("API → écran mappé", () => {
    expect(screenForPath("/api/reassort/lines")).toBe("/reassort");
    expect(screenForPath("/api/btoc/stats")).toBe("/btoc");
  });
  it("endpoint transverse → null", () => {
    expect(screenForPath("/api/seasons")).toBeNull();
    expect(screenForPath("/api/clients")).toBeNull();
  });
  it("/users non rattaché (gardé séparément ADMIN)", () => {
    expect(screenForPath("/users")).toBeNull();
    expect(screenForPath("/api/users")).toBeNull();
  });
});

describe("canAccessScreen", () => {
  it("ADMIN accède à tout", () => {
    expect(canAccessScreen("ADMIN", null, "/users")).toBe(true);
    expect(canAccessScreen("ADMIN", [], "/reassort")).toBe(true);
  });
  it("non-admin n'accède jamais à /users", () => {
    expect(canAccessScreen("USER", null, "/users")).toBe(false);
  });
  it("screenAccess null = tous les écrans (sauf /users)", () => {
    expect(canAccessScreen("USER", null, "/reassort")).toBe(true);
  });
  it("restreint : seulement les écrans accordés", () => {
    expect(canAccessScreen("USER", ["/btoc"], "/btoc")).toBe(true);
    expect(canAccessScreen("USER", ["/btoc"], "/reassort")).toBe(false);
  });
  it("sous-chemin d'un écran accordé", () => {
    expect(canAccessScreen("USER", ["/recap"], "/recap/client123")).toBe(true);
  });
});

describe("screensForPath — une API peut servir plusieurs écrans", () => {
  // Cas réel : Audrey a « Tableau de bord » mais PAS « Statistiques ». Le Dashboard se
  // nourrit de /api/statistics/{season,charts} ; rattachées au seul écran /statistics,
  // elles lui renvoyaient 403 → sa page plantait (« page couldn't be loaded »).
  it("les données du dashboard sont accessibles avec /dashboard SEUL", () => {
    const screens = screensForPath("/api/statistics/season")!;
    expect(screens).toContain("/dashboard");
    expect(screens.some((s) => canAccessScreen("USER", ["/dashboard"], s))).toBe(true);
    expect(screensForPath("/api/statistics/charts")!.some((s) => canAccessScreen("USER", ["/dashboard"], s))).toBe(true);
  });

  it("… et avec /statistics seul", () => {
    expect(screensForPath("/api/statistics/season")!.some((s) => canAccessScreen("USER", ["/statistics"], s))).toBe(true);
  });

  it("mais restent refusées sans aucun des deux", () => {
    const screens = screensForPath("/api/statistics/season")!;
    expect(screens.some((s) => canAccessScreen("USER", ["/import"], s))).toBe(false);
  });

  it("les comparaisons gardent leur écran propre (préfixe plus spécifique d'abord)", () => {
    expect(screensForPath("/api/statistics/season-comparison")).toEqual(["/season-comparison"]);
    // Avoir le dashboard ne donne PAS accès aux comparaisons.
    expect(
      screensForPath("/api/statistics/season-comparison")!.some((s) =>
        canAccessScreen("USER", ["/dashboard"], s)
      )
    ).toBe(false);
  });
});

describe("écran Échantillons", () => {
  it("est accessible via son propre écran OU via la répartition", () => {
    // Les prélèvements retirent du disponible à la répartition : qui gère la répartition
    // doit pouvoir les consulter sans qu'on lui coche un second écran.
    const screens = screensForPath("/api/samples")!;
    expect(screens.some((s) => canAccessScreen("USER", ["/samples"], s))).toBe(true);
    expect(screens.some((s) => canAccessScreen("USER", ["/allocation"], s))).toBe(true);
  });

  it("reste refusé sans aucun des deux", () => {
    const screens = screensForPath("/api/samples")!;
    expect(screens.some((s) => canAccessScreen("USER", ["/import"], s))).toBe(false);
  });

  it("la page /samples est bien un écran restreignable", () => {
    expect(screensForPath("/samples")).toEqual(["/samples"]);
    expect(canAccessScreen("USER", ["/samples"], "/samples")).toBe(true);
    expect(canAccessScreen("USER", ["/import"], "/samples")).toBe(false);
  });
});

describe("écran « À vendre » — accès", () => {
  it("est un écran restreignable, servi par son API", () => {
    expect(screensForPath("/a-vendre")).toEqual(["/a-vendre"]);
    expect(screensForPath("/api/a-vendre")).toEqual(["/a-vendre"]);
  });

  it("n'est accessible qu'aux utilisateurs qui l'ont", () => {
    // Cas réel : Nathalie a /dashboard, /statistics, /btoc, /a-vendre
    const nathalie = ["/dashboard", "/statistics", "/btoc", "/a-vendre"];
    expect(canAccessScreen("USER", nathalie, "/a-vendre")).toBe(true);
    // Un utilisateur sans le droit est refusé (et le middleware le renvoie sur son 1er écran)
    expect(canAccessScreen("USER", ["/dashboard", "/statistics"], "/a-vendre")).toBe(false);
    // Un admin passe toujours
    expect(canAccessScreen("ADMIN", null, "/a-vendre")).toBe(true);
  });
});

describe("isLongSessionAccount", () => {
  it("connexion longue seulement pour un compte limité à Placement dépôt", () => {
    expect(isLongSessionAccount("USER", ["/placement-depot"])).toBe(true);
    expect(isLongSessionAccount("USER", ["/placement-depot", "/export"])).toBe(false);
    expect(isLongSessionAccount("USER", null)).toBe(false);
    expect(isLongSessionAccount("USER", [])).toBe(false);
    expect(isLongSessionAccount("ADMIN", ["/placement-depot"])).toBe(false);
  });
});

describe("écran retiré Emplacement stock", () => {
  it("un ancien droit Emplacement stock donne Placement dépôt", () => {
    expect(parseScreenAccess('["/emplacement-stock","/export"]')).toEqual(["/placement-depot", "/export"]);
    expect(parseScreenAccess(["/emplacement-stock", "/placement-depot"])).toEqual(["/placement-depot"]);
    expect(isLongSessionAccount("USER", parseScreenAccess('["/emplacement-stock"]'))).toBe(true);
    // Jeton de session émis avant le retrait (porte encore l'ancienne clé)
    expect(canAccessScreen("USER", ["/emplacement-stock"], "/placement-depot")).toBe(true);
  });
  it("n'est plus un écran", () => {
    expect(screensForPath("/emplacement-stock")).toBeNull();
    expect(screensForPath("/api/emplacement-stock/lots")).toBeNull();
  });
});
