import { describe, it, expect } from "vitest";
import { checkPlacement, slotLabel, type Carton, type Slot } from "./placement-sorbiers";
import { computeWithReassort, fullWalk, insertWithShift, planReassort, removeAndClose, type ExistingCarton } from "./placement-reassort";
import type { Placement } from "./placement-sorbiers";

const H = [{ row: "H", start: 1, end: 35 }, { row: "HH", start: 1, end: 35 }];
const walk = fullWalk(H, 1);
const cell = (i: number): Slot => walk[i];
const carton = (box: number, ref: string, size: string): Carton => ({
  box,
  reference: ref,
  colorCode: "001",
  sizes: [size],
  quantities: { [size]: 10 },
  pieces: 10,
  heightCm: 40,
});
const old = (lotId: string, box: number, ref: string, size: string, i: number): ExistingCarton => ({
  lotId,
  box,
  reference: ref,
  colorCode: "001",
  sizes: [size],
  slot: cell(i),
});

// Lot précédent, cases 0 à 7 : JEAN (3 cartons, H01G–H01D), puis CHEMISE (5 cartons, H02G–H03M).
const before: ExistingCarton[] = [
  old("L1", 1, "JEAN", "30", 0),
  old("L1", 2, "JEAN", "31", 1),
  old("L1", 3, "JEAN", "32", 2),
  ...["S", "M", "L", "XL", "2XL"].map((s, j) => old("L1", 10 + j, "CHEMISE", s, 3 + j)),
];

describe("réassort : faire de la place au milieu", () => {
  it("décaler : les nouveaux cartons suivent le groupe, la référence voisine se décale d'autant", () => {
    const plan = planReassort({ cartons: [carton(1, "JEAN", "33"), carton(2, "JEAN", "34")], existing: before, manual: new Set(), rows: H, stack: 1 });
    expect(plan.groups).toHaveLength(1);
    const g = plan.groups[0];
    expect(g).toMatchObject({ key: "JEAN|001", existing: 3, added: 2, shiftMoves: 5, strategy: "decaler" });
    // Le JEAN occupe maintenant H01G → H02M, sans trou.
    expect(plan.placements.map((p) => slotLabel(p.slot))).toEqual([slotLabel(cell(3)), slotLabel(cell(4))]);
    // Les 5 chemises glissent de 2 cases, dans un ordre où chaque carton est posé sur une case vide.
    expect(plan.moves.map((m) => [m.box, slotLabel(m.from), slotLabel(m.to)]).sort()).toEqual(
      [10, 11, 12, 13, 14].map((b) => [b, slotLabel(cell(b - 7)), slotLabel(cell(b - 5))]).sort()
    );
    const taken = new Set(before.map((e) => slotLabel(e.slot)));
    for (const m of plan.moves) {
      expect(taken.has(slotLabel(m.to))).toBe(false);
      taken.delete(slotLabel(m.from));
      taken.add(slotLabel(m.to));
    }
    expect(g.where).toBe("H01–H02");
  });

  it("déplacer : le groupe entier part vers une suite de cases libres", () => {
    const plan = planReassort({
      cartons: [carton(1, "JEAN", "33"), carton(2, "JEAN", "34")],
      existing: before,
      manual: new Set(),
      rows: H,
      stack: 1,
      choices: { "JEAN|001": "deplacer" },
    });
    const g = plan.groups[0];
    expect(g.strategy).toBe("deplacer");
    expect(g.relocateMoves).toBe(3);
    // 5 cases libres à partir de la case 8 (après les chemises) : les 3 anciens puis les 2 nouveaux.
    expect(plan.moves.map((m) => [m.box, slotLabel(m.to)])).toEqual([1, 2, 3].map((b, j) => [b, slotLabel(cell(8 + j))]));
    expect(plan.placements.map((p) => slotLabel(p.slot))).toEqual([slotLabel(cell(11)), slotLabel(cell(12))]);
  });

  it("une case marquée occupée à la main ne bouge pas : le décalage passe par-dessus", () => {
    const manual = new Set([`H03D`]); // case 8
    const plan = planReassort({ cartons: [carton(1, "JEAN", "33")], existing: before, manual, rows: H, stack: 1 });
    // La dernière chemise (case 7) saute la case 8 et va en case 9.
    const last = plan.moves.find((m) => m.box === 14)!;
    expect(slotLabel(last.to)).toBe(slotLabel(cell(9)));
    expect(plan.occupiedAfter.has("H03D")).toBe(true);
  });

  it("calcul complet : dépôt 2 avec le stock en rayon, réassort avec son groupe, le reste au départ choisi", () => {
    const existing = [...before, old("L1", 4, "JEAN", "33", 20), old("L1", 5, "JEAN", "33", 21)]; // déjà 2 × 33 (plus loin)
    const fresh = [carton(1, "JEAN", "33"), carton(2, "JEAN", "34"), carton(3, "NEUF", "M"), carton(4, "NEUF", "L")];
    const r = computeWithReassort(fresh, { start: "HH01", rows: H, existing, manual: new Set() });
    expect(r.depot2.map((c) => c.box)).toEqual([1]); // 3e carton en 33 → dépôt 2
    expect(r.reassort.handled).toEqual(new Set([2]));
    const neuf = r.placements.filter((p) => p.reference === "NEUF").map((p) => slotLabel(p.slot));
    expect(neuf).toEqual(["HH01G", "HH01M"]);
    expect(r.alreadyInShelf.get("JEAN|001|33")).toBe(2);
  });

  it("le contrôle explique le réassort au lieu de le signaler hors parcours", () => {
    const fresh = [carton(1, "JEAN", "33")];
    const r = computeWithReassort(fresh, { start: "HH01", rows: H, existing: before, manual: new Set() });
    const c = checkPlacement({
      cartons: fresh,
      excluded: [],
      placements: r.placements,
      heightCm: 40,
      start: "HH01",
      rows: H,
      occupied: r.reassort.othersAfter,
      reassort: new Map(r.reassort.groups.map((g) => [g.key, g.note])),
      alreadyInShelf: r.alreadyInShelf,
    });
    expect(c.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(c.issues.map((i) => i.message)).toEqual([
      "JEAN/001 : réassort rangé à la suite des 3 carton(s) déjà en rayon (H01–H02), 5 carton(s) d'autres références décalé(s).",
    ]);
  });

  it("sans stock existant, rien ne change", () => {
    const fresh = [carton(1, "NEUF", "M")];
    const r = computeWithReassort(fresh, { start: "H01", rows: H, existing: [], manual: new Set() });
    expect(r.reassort.groups).toEqual([]);
    expect(r.reassort.moves).toEqual([]);
    expect(slotLabel(r.placements[0].slot)).toBe("H01G");
  });
});

describe("carton en plus glissé au milieu", () => {
  const pl = (box: number, i: number, ref = "JEAN"): Placement => ({ box, reference: ref, colorCode: "001", sizes: ["30"], pieces: 10, slot: cell(i) });
  // Cartons 1 à 4 en cases 0 à 3, case 4 vide, carton 5 en case 5.
  const ps = [pl(1, 0), pl(2, 1), pl(3, 2), pl(4, 3), pl(5, 5)];
  const extra: Placement = { box: -1, reference: "JEAN", colorCode: "001", sizes: ["31"], pieces: 0, slot: cell(1), stock: true };
  const where = (list: Placement[]) => Object.fromEntries(list.map((p) => [p.box, slotLabel(p.slot)]));

  it("posé sur un carton, il prend sa place et les suivants avancent jusqu'à la première case vide", () => {
    const r = insertWithShift(ps, extra, cell(1), walk)!;
    expect(where(r)).toEqual({
      1: slotLabel(cell(0)),
      [-1]: slotLabel(cell(1)),
      2: slotLabel(cell(2)),
      3: slotLabel(cell(3)),
      4: slotLabel(cell(4)),
      5: slotLabel(cell(5)), // après la case vide : ne bouge pas
    });
    expect(r.find((p) => p.box === -1)?.shifted).toEqual([2, 3, 4]);
  });

  it("les cases d'un autre lot sont sautées", () => {
    const walkSansCase4 = walk.filter((_, i) => i !== 4); // case 4 prise par un autre lot
    const r = insertWithShift(ps, extra, cell(1), walkSansCase4)!;
    expect(where(r)[4]).toBe(slotLabel(cell(5)));
    expect(where(r)[5]).toBe(slotLabel(cell(6)));
  });

  it("le retirer remet les cartons comme avant", () => {
    const r = insertWithShift(ps, extra, cell(1), walk)!;
    expect(where(removeAndClose(r, -1, walk))).toEqual(where(ps));
  });

  it("un carton posé sur une case vide se retire sans rien décaler", () => {
    const r = [...ps, { ...extra, slot: cell(4) }];
    expect(where(removeAndClose(r, -1, walk))).toEqual(where(ps));
  });

  it("plus de case libre : impossible", () => {
    expect(insertWithShift(ps, extra, cell(1), walk.slice(0, 4))).toBeNull();
  });
});
