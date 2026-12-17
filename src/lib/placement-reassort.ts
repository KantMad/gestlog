// ─── Réassort : faire de la place au milieu des cartons déjà rangés ─────────────
//
// Spécification : docs/13-placement-sorbiers.md, règle 9. Logique pure, testée
// (placement-reassort.test.ts).
//
// Quand un arrivage contient une référence-couleur déjà rangée par l'outil (un placement
// enregistré), ses nouveaux cartons doivent rejoindre ceux déjà en rayon. Deux façons :
//  - « décaler » : on ouvre de la place juste après le groupe existant, en décalant les
//    cartons suivants (autres références) d'autant de cases, comme des livres sur une
//    étagère, jusqu'à absorber des cases vides. Chaque référence reste d'un bloc ;
//  - « déplacer » : le groupe existant part, avec les nouveaux, vers la première suite de
//    cases libres assez longue.
// L'outil calcule les deux, avec le nombre de cartons à déplacer ; l'équipe choisit.

import {
  columnsFrom,
  countBySku,
  computePlacement,
  majorityHeight,
  MAX_CARTONS_PER_SKU,
  orderGroupCartons,
  positionKey,
  rowOrder,
  shelfLabel,
  slotLabel,
  splitDepot2,
  type Carton,
  type Placement,
  type PlacementOptions,
  type PlacementResult,
  type Slot,
  type WarehouseRow,
} from "./placement-sorbiers";

/** Un carton d'un autre placement enregistré, encore au dépôt. */
export interface ExistingCarton {
  lotId: string;
  fileName?: string | null;
  box: number;
  reference: string;
  colorCode: string;
  sizes: string[];
  slot: Slot;
}

export type ReassortStrategy = "decaler" | "deplacer";

/** Un carton d'un autre lot à déplacer avant de ranger l'arrivage. */
export interface CarryMove {
  lotId: string;
  fileName?: string | null;
  box: number;
  reference: string;
  colorCode: string;
  sizes: string[];
  from: Slot;
  to: Slot;
}

export interface ReassortGroup {
  /** « REF|COL ». */
  key: string;
  reference: string;
  colorCode: string;
  /** Cartons déjà en rayon (autres lots). */
  existing: number;
  /** Nouveaux cartons rangés avec eux. */
  added: number;
  /** Cartons à déplacer pour chaque solution (null : impossible). */
  shiftMoves: number | null;
  relocateMoves: number | null;
  strategy: ReassortStrategy | null;
  /** Étagères du groupe une fois rangé (« H06–H09 »). */
  where: string;
  /** Explication pour le contrôle. */
  note: string;
}

export interface ReassortPlan {
  groups: ReassortGroup[];
  /** Nouveaux cartons des références réassorties, rangés avec le stock existant. */
  placements: Placement[];
  /** Cartons d'autres lots à déplacer, dans l'ordre où les faire. */
  moves: CarryMove[];
  /** Cases occupées après les déplacements et le rangement du réassort (clés « H03G »). */
  occupiedAfter: Set<string>;
  /** Cases occupées par les autres lots après les déplacements (et cases manuelles) : pour le contrôle. */
  othersAfter: Set<string>;
  /** Cartons des nouveaux arrivages traités ici (n° de colis). */
  handled: Set<number>;
}

type Occupant = { kind: "existing"; e: ExistingCarton } | { kind: "new"; c: Carton };
const keyOf = (x: { reference: string; colorCode: string }) => `${x.reference}|${x.colorCode}`;

/** Toutes les places du dépôt, de la première allée à la dernière, dans l'ordre de rangement. */
export function fullWalk(rows: WarehouseRow[], stack: 1 | 2): Slot[] {
  const sorted = [...rows].filter((r) => r.end >= r.start).sort((a, b) => rowOrder(a.row, b.row));
  if (!sorted.length) return [];
  return columnsFrom(sorted, shelfLabel(sorted[0].row, sorted[0].start), stack).flat();
}

function rangeLabel(slots: Slot[]): string {
  if (!slots.length) return "";
  const s = [...slots].sort((a, b) => rowOrder(a.row, b.row) || a.shelf - b.shelf);
  const a = shelfLabel(s[0].row, s[0].shelf);
  const b = shelfLabel(s.at(-1)!.row, s.at(-1)!.shelf);
  return a === b ? a : `${a}–${b}`;
}

/**
 * Range les nouveaux cartons des références déjà au dépôt avec leur stock existant.
 * `cartons` : cartons de l'arrivage qui vont en rayon (dépôt 2 déjà retiré), au bon format.
 */
export function planReassort(input: {
  cartons: Carton[];
  existing: ExistingCarton[];
  /** Cases marquées occupées à la main (contenu inconnu : on ne les déplace pas). */
  manual: ReadonlySet<string>;
  rows: WarehouseRow[];
  stack: 1 | 2;
  choices?: Readonly<Record<string, ReassortStrategy>>;
}): ReassortPlan {
  const { stack } = input;
  // Une case occupée par un carton d'un autre format ne bouge pas, comme les cases manuelles.
  const blocked = new Set(input.manual);
  const occ = new Map<string, Occupant>();
  for (const e of input.existing) {
    if ((e.slot.level === null) !== (stack === 1)) blocked.add(positionKey(e.slot));
    else occ.set(slotLabel(e.slot), { kind: "existing", e });
  }
  const walk = fullWalk(input.rows, stack).filter((s) => !blocked.has(positionKey(s)));
  const at = (i: number) => occ.get(slotLabel(walk[i]));
  const indexOf = new Map(walk.map((s, i) => [slotLabel(s), i]));

  // Références de l'arrivage déjà en rayon, dans l'ordre du dépôt.
  const existingKeys = new Set(input.existing.filter((e) => occ.has(slotLabel(e.slot))).map(keyOf));
  const byKey = new Map<string, Carton[]>();
  for (const c of input.cartons) if (existingKeys.has(keyOf(c))) byKey.set(keyOf(c), [...(byKey.get(keyOf(c)) ?? []), c]);
  const firstIdx = (k: string) =>
    Math.min(...[...occ].filter(([, o]) => o.kind === "existing" && keyOf(o.e) === k).map(([l]) => indexOf.get(l) ?? Infinity));
  const keys = [...byKey.keys()].sort((a, b) => firstIdx(a) - firstIdx(b));

  // Position d'origine de chaque carton existant, pour la liste des déplacements.
  const origin = new Map(input.existing.map((e) => [`${e.lotId}|${e.box}`, e.slot]));
  const groups: ReassortGroup[] = [];
  const handled = new Set<number>();

  for (const k of keys) {
    const fresh = orderGroupCartons(byKey.get(k)!);
    const need = fresh.length;
    const own = walk.map((_, i) => i).filter((i) => {
      const o = at(i);
      return o?.kind === "existing" && keyOf(o.e) === k;
    });
    if (!own.length) continue;
    const last = Math.max(...own);
    const [reference, colorCode] = k.split("|");

    // Solution 1 : décaler ce qui suit le groupe jusqu'à trouver `need` cases vides.
    let shift: { cells: number[]; moves: number } | null = null;
    {
      const cells: number[] = [];
      let free = 0;
      let moves = 0;
      for (let i = last + 1; i < walk.length && free < need; i++) {
        cells.push(i);
        const o = at(i);
        if (!o) free++;
        else if (o.kind === "existing") moves++;
      }
      if (free === need) shift = { cells, moves };
    }

    // Solution 2 : déplacer tout le groupe (anciens + nouveaux) vers une suite de cases libres.
    let relocate: { cells: number[]; moves: number } | null = null;
    {
      const size = own.length + need;
      const usable = (i: number) => {
        const o = at(i);
        return !o || (o.kind === "existing" && keyOf(o.e) === k);
      };
      const tryFrom = (from: number, to: number) => {
        let run = 0;
        for (let i = from; i < to; i++) {
          run = usable(i) ? run + 1 : 0;
          if (run === size) return i - size + 1;
        }
        return -1;
      };
      let begin = tryFrom(Math.min(...own), walk.length);
      if (begin < 0) begin = tryFrom(0, walk.length);
      if (begin >= 0) {
        const cells = Array.from({ length: size }, (_, j) => begin + j);
        // Les anciens gardent leur ordre ; ceux déjà à la bonne place ne bougent pas.
        const moves = own.filter((i, j) => cells[j] !== i).length;
        relocate = { cells, moves };
      }
    }

    const strategy: ReassortStrategy | null =
      input.choices?.[k] === "deplacer" && relocate ? "deplacer" : shift ? "decaler" : relocate ? "deplacer" : null;
    const group: ReassortGroup = {
      key: k,
      reference,
      colorCode,
      existing: own.length,
      added: need,
      shiftMoves: shift?.moves ?? null,
      relocateMoves: relocate?.moves ?? null,
      strategy,
      where: "",
      note: "",
    };
    groups.push(group);
    if (!strategy) {
      group.note = "réassort impossible à ranger avec le stock existant (plus de place) : rangé comme une nouvelle référence.";
      continue;
    }

    if (strategy === "decaler") {
      const cells = shift!.cells;
      const riders = cells.map(at).filter((o): o is Occupant => !!o);
      const labels = cells.map((i) => slotLabel(walk[i]));
      for (const l of labels) occ.delete(l);
      fresh.forEach((c, j) => occ.set(labels[j], { kind: "new", c }));
      riders.forEach((o, j) => occ.set(labels[need + j], o));
    } else {
      const cells = relocate!.cells;
      const olds = own.map((i) => at(i)!);
      for (const i of own) occ.delete(slotLabel(walk[i]));
      const labels = cells.map((i) => slotLabel(walk[i]));
      olds.forEach((o, j) => occ.set(labels[j], o));
      fresh.forEach((c, j) => occ.set(labels[own.length + j], { kind: "new", c }));
    }
    for (const c of fresh) handled.add(c.box);
  }

  // Résultat : où est chaque carton à la fin.
  const placements: Placement[] = [];
  const finalSlot = new Map<string, Slot>();
  for (const [label, o] of occ) {
    const slot = walk[indexOf.get(label)!];
    if (o.kind === "new")
      placements.push({
        box: o.c.box,
        reference: o.c.reference,
        colorCode: o.c.colorCode,
        sizes: o.c.sizes,
        pieces: o.c.pieces,
        slot,
        ...(o.c.stock ? { stock: true } : {}),
      });
    else finalSlot.set(`${o.e.lotId}|${o.e.box}`, slot);
  }
  for (const g of groups) {
    if (!g.strategy) continue;
    const slots = [
      ...placements.filter((p) => keyOf(p) === g.key).map((p) => p.slot),
      ...input.existing.filter((e) => keyOf(e) === g.key).map((e) => finalSlot.get(`${e.lotId}|${e.box}`) ?? e.slot),
    ];
    g.where = rangeLabel(slots);
    const moved = g.strategy === "decaler" ? g.shiftMoves! : g.relocateMoves!;
    g.note =
      g.strategy === "decaler"
        ? `réassort rangé à la suite des ${g.existing} carton(s) déjà en rayon (${g.where})${moved ? `, ${moved} carton(s) d'autres références décalé(s)` : ""}.`
        : `réassort : le groupe entier (${g.existing} ancien(s) + ${g.added} nouveau(x)) déménage en ${g.where}, ${moved} carton(s) déplacé(s).`;
  }

  // Déplacements, dans un ordre faisable : on ne pose un carton que sur une case déjà vidée.
  const pending: CarryMove[] = [];
  for (const e of input.existing) {
    const to = finalSlot.get(`${e.lotId}|${e.box}`);
    const from = origin.get(`${e.lotId}|${e.box}`)!;
    if (to && slotLabel(to) !== slotLabel(from))
      pending.push({ lotId: e.lotId, fileName: e.fileName, box: e.box, reference: e.reference, colorCode: e.colorCode, sizes: e.sizes, from, to });
  }
  const taken = new Set(input.existing.map((e) => slotLabel(e.slot)));
  const moves: CarryMove[] = [];
  while (pending.length) {
    const i = pending.findIndex((m) => !taken.has(slotLabel(m.to)));
    const m = pending.splice(i < 0 ? 0 : i, 1)[0]; // i < 0 : boucle impossible en pratique
    taken.delete(slotLabel(m.from));
    taken.add(slotLabel(m.to));
    moves.push(m);
  }

  const occupiedAfter = new Set(blocked);
  const othersAfter = new Set(blocked);
  for (const [label, o] of occ) {
    const pos = positionKey(walk[indexOf.get(label)!]);
    occupiedAfter.add(pos);
    if (o.kind === "existing") othersAfter.add(pos);
  }
  return { groups, placements, moves, occupiedAfter, othersAfter, handled };
}

/**
 * Calcul complet d'un arrivage quand des cartons d'autres lots sont au dépôt : dépôt 2 (en
 * comptant le stock déjà en rayon), réassort rangé avec ce stock, puis le « Tetris » habituel
 * pour le reste, à partir du départ choisi.
 */
export function computeWithReassort(
  cartons: Carton[],
  opts: PlacementOptions & {
    existing: ExistingCarton[];
    manual: ReadonlySet<string>;
    choices?: Readonly<Record<string, ReassortStrategy>>;
  }
): PlacementResult & { reassort: ReassortPlan; alreadyInShelf: Map<string, number> } {
  const alreadyInShelf = countBySku(opts.existing);
  const heightCm = majorityHeight(cartons);
  const { shelf, depot2 } = splitDepot2(cartons, opts.maxPerSku ?? MAX_CARTONS_PER_SKU, alreadyInShelf);
  const reassort = planReassort({
    cartons: shelf.filter((c) => (c.heightCm ?? 40) === heightCm),
    existing: opts.existing,
    manual: opts.manual,
    rows: opts.rows,
    stack: heightCm === 20 ? 2 : 1,
    choices: opts.choices,
  });
  const rest = shelf.filter((c) => !reassort.handled.has(c.box));
  const r = computePlacement(rest, {
    ...opts,
    heightCm,
    occupied: reassort.occupiedAfter,
    maxPerSku: Number.MAX_SAFE_INTEGER, // dépôt 2 déjà appliqué
  });
  return { ...r, placements: [...reassort.placements, ...r.placements], depot2, reassort, alreadyInShelf };
}

// ─── Carton en plus glissé au milieu des autres ─────────────────────────────────
//
// Poser un carton sur une case déjà prise par ce placement l'insère à cet endroit : les
// cartons suivants avancent d'une case chacun, dans l'ordre de rangement, jusqu'à la
// première case vide (les cases des autres lots et celles saisies à la main sont sautées).
// Le retirer ensuite fait l'inverse : les cartons qu'il avait poussés reculent d'une case.

/**
 * Insère `carton` en `slot` et décale les suivants. `walk` : les places du dépôt dans
 * l'ordre de rangement, sans les cases occupées par d'autres. Null si la fin du dépôt est
 * atteinte sans case vide.
 */
export function insertWithShift(placements: Placement[], carton: Placement, slot: Slot, walk: Slot[]): Placement[] | null {
  const at = new Map(placements.map((p) => [slotLabel(p.slot), p]));
  const start = walk.findIndex((s) => slotLabel(s) === slotLabel(slot));
  if (start < 0) return null;
  const next = new Map<number, Slot>();
  let carry: Placement = carton;
  for (let i = start; i < walk.length; i++) {
    next.set(carry.box, walk[i]);
    const here = at.get(slotLabel(walk[i]));
    if (!here) {
      const moved = placements.map((p) => (next.has(p.box) ? { ...p, slot: next.get(p.box)! } : p));
      const shifted = [...next.keys()].filter((b) => b !== carton.box);
      return [...moved, { ...carton, slot: next.get(carton.box)!, shifted }];
    }
    carry = here;
  }
  return null;
}

/** Retire un carton. S'il avait été inséré au milieu, les suivants reculent d'une case. */
export function removeAndClose(placements: Placement[], box: number, walk: Slot[]): Placement[] {
  const gone = placements.find((p) => p.box === box);
  const rest = placements.filter((p) => p.box !== box);
  const pushed = new Set(gone?.shifted ?? []);
  if (!gone || !pushed.size) return rest;
  const at = new Map(rest.map((p) => [slotLabel(p.slot), p]));
  const start = walk.findIndex((s) => slotLabel(s) === slotLabel(gone.slot));
  if (start < 0) return rest;
  const back = new Map<number, Slot>();
  for (let i = start + 1; i < walk.length; i++) {
    const here = at.get(slotLabel(walk[i]));
    if (!here || !pushed.has(here.box)) break;
    back.set(here.box, walk[i - 1]);
  }
  return rest.map((p) => (back.has(p.box) ? { ...p, slot: back.get(p.box)! } : p));
}
