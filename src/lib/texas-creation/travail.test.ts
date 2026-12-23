import { describe, expect, it } from "vitest";
import { clearTravail, loadTravail, saveTravail } from "./travail";

// Sous Node, IndexedDB n'existe pas : c'est le cas « navigateur qui refuse », où la copie
// en mémoire doit suffire.
describe("travail en cours gardé dans le navigateur", () => {
  it("se retrouve en revenant sur l'écran, sans se mélanger entre utilisateurs", async () => {
    await saveTravail("u1", "saisie", { season: "W27" });
    await saveTravail("u1", "controle", { products: 1 });
    expect(await loadTravail("u1", "saisie")).toEqual({ season: "W27" });
    expect(await loadTravail("u2", "saisie")).toBeNull();
    await clearTravail("u1");
    expect([await loadTravail("u1", "saisie"), await loadTravail("u1", "controle")]).toEqual([null, null]);
  });
});
