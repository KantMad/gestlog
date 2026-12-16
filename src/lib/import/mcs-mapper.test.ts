import { describe, it, expect, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { pickSiblingSizeScale } from "./mcs-mapper";

describe("pickSiblingSizeScale (nouveau coloris sans grille dans le fichier)", () => {
  const q7 = [9, 18, 24, 21, 12, 8, 2, 0, 0, 0];

  it("reprend la grille la plus fréquente des autres coloris", () => {
    expect(
      pickSiblingSizeScale(["S,M,L,XL,2XL,3XL,4XL", "S, M,L,XL,2XL,3XL,4XL", "M,L,XL"], q7)
    ).toBe("S,M,L,XL,2XL,3XL,4XL");
  });

  it("à égalité, prend la plus longue", () => {
    expect(pickSiblingSizeScale(["S,M,L", "S,M,L,XL,2XL,3XL,4XL"], [1, 2, 3])).toBe(
      "S,M,L,XL,2XL,3XL,4XL"
    );
  });

  it("refuse si des quantités dépassent la grille", () => {
    expect(pickSiblingSizeScale(["S,M,L"], q7)).toBeUndefined();
  });

  it("aucun coloris connu → pas de grille", () => {
    expect(pickSiblingSizeScale([null, ""], q7)).toBeUndefined();
  });
});
