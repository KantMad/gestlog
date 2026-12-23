import { describe, it, expect } from "vitest";
import {
  alignSizesToCatalogue,
  boxLabel,
  nextStockBox,
  stockCarton,
  stockMoves,
  withStockSizes,
  cartonHeight,
  checkPlacement,
  columnOf,
  columnsFrom,
  computePlacement,
  DEFAULT_WAREHOUSE_PLAN,
  firstFreeShelf,
  guessSeason,
  handlingSheet,
  levelOf,
  moveCarton,
  orderGroupCartons,
  parseLocation,
  parsePackingListCartons,
  parseShelfRange,
  parseWarehousePlan,
  placementEmpStkLines,
  positionKey,
  releasedAfterEdit,
  rowOrder,
  slotLabel,
  splitDepot2,
  texasLocations,
  type Carton,
  type Placement,
} from "./placement-sorbiers";
import { LIZAY_LOT1_SHEET } from "./placement-sorbiers.fixture";

const H = [{ row: "H", start: 1, end: 175 }, { row: "HH", start: 1, end: 175 }];
const shelfOf = (p: Placement) => `${p.slot.row}${String(p.slot.shelf).padStart(2, "0")}`;

const carton = (box: number, sizes: string[], ref = "REF_A", color = "001", heightCm = 40): Carton => ({
  box,
  reference: ref,
  colorCode: color,
  sizes,
  quantities: Object.fromEntries(sizes.map((s) => [s, 10])),
  pieces: sizes.length * 10,
  heightCm,
});
// Un carton par « taille » (T1, T2…) : la règle du dépôt 2 (2 cartons max par taille) ne joue pas.
const group = (ref: string, n: number, from: number, heightCm = 40) =>
  Array.from({ length: n }, (_, i) => carton(from + i, [`T${i + 1}`], ref, "001", heightCm));

describe("lecture de la packing list (Lizay lot 1)", () => {
  const pl = parsePackingListCartons(LIZAY_LOT1_SHEET);

  it("lit 162 cartons en stock et met de côté les 8 cartons préparés pour des boutiques", () => {
    expect(pl.cartons).toHaveLength(162);
    expect(pl.excluded.map((e) => e.box)).toEqual([163, 164, 165, 166, 167, 168, 169, 170]);
    expect(pl.excluded[0].reason).toContain("boutique");
    expect(pl.excluded[0].lines).toHaveLength(3);
  });

  it("garde les tailles lettres de la ligne du dessus, pas les tailles de col", () => {
    expect(pl.sizeColumns).toEqual(["S", "M", "L", "XL", "2XL", "3XL", "4XL"]);
    const c7 = pl.cartons.find((c) => c.box === 7)!;
    expect(c7).toMatchObject({ reference: "SMCHML_C006", colorCode: "006", sizes: ["S", "M"], pieces: 26, heightCm: 40 });
    expect(c7.quantities).toEqual({ S: 13, M: 13 });
  });

  it("ignore les lignes de sous-total et le total", () => {
    expect(pl.cartons.map((c) => c.box)).toEqual(Array.from({ length: 162 }, (_, i) => i + 1));
  });

  it("refuse une feuille sans ligne de titres", () => {
    expect(() => parsePackingListCartons([["bonjour"]])).toThrow(/titres/);
  });

  it("lit la hauteur du carton", () => {
    expect(cartonHeight("60*40*40")).toBe(40);
    expect(cartonHeight("60 x 40 x 20")).toBe(20);
    expect(cartonHeight("")).toBeNull();
  });
});

describe("le dépôt", () => {
  it("numérote les étagères de bas en haut, colonne après colonne", () => {
    expect([1, 5, 6, 10, 11].map(columnOf)).toEqual([1, 1, 2, 2, 3]);
    expect([1, 5, 6, 13].map(levelOf)).toEqual([1, 5, 1, 3]);
  });

  it("parcourt les allées A, AA, B, BB… H, HH, I", () => {
    expect(["I", "HH", "B", "AA", "H", "A", "II"].sort(rowOrder)).toEqual(["A", "AA", "B", "H", "HH", "I", "II"]);
  });

  it("lit les emplacements écrits à la main", () => {
    expect(parseLocation("H 03 G")).toEqual({ row: "H", shelf: 3, position: "G", level: null });
    expect(parseLocation("mm12")).toEqual({ row: "MM", shelf: 12, position: null, level: null });
    expect(parseLocation("H03G-haut")?.level).toBe(2);
    expect(parseLocation("HI12")).toBeNull();
  });

  it("une colonne = 15 places ; un départ en H12 laisse 12 places dans la première colonne", () => {
    expect(columnsFrom(H, "H01", 1)[0]).toHaveLength(15);
    const cols = columnsFrom(H, "H12", 1);
    expect(cols[0]).toHaveLength(12);
    expect(slotLabel(cols[0][0])).toBe("H12G");
    expect(slotLabel(cols[1][0])).toBe("H16G");
  });

  it("enchaîne sur l'allée suivante sans saisie", () => {
    const cols = columnsFrom([{ row: "HH", start: 1, end: 5 }, { row: "H", start: 1, end: 5 }], "H01", 1);
    expect(cols.map((c) => slotLabel(c[0]))).toEqual(["H01G", "HH01G"]);
  });

  it("refuse un départ hors du plan", () => {
    expect(() => columnsFrom(H, "Z01", 1)).toThrow(/pas dans le plan/);
    expect(() => columnsFrom(H, "H200", 1)).toThrow(/hors de l'allée/);
    expect(() => columnsFrom(H, "??", 1)).toThrow(/illisible/);
  });
});

describe("ordre des cartons d'une référence-couleur", () => {
  it("la suite des tailles d'abord, puis les doubles (cas C006/6 de Lizay)", () => {
    const cs = parsePackingListCartons(LIZAY_LOT1_SHEET).cartons.filter((c) => c.reference === "SMCHML_C006" && c.colorCode === "006");
    // 7 = S/M, 5 = M, 3 = L, 1 = XL, 6 = 2XL, 8 = 3XL/4XL ; doubles : 4 (L), 2 (XL).
    expect(orderGroupCartons(cs).map((c) => c.box)).toEqual([7, 5, 3, 1, 6, 8, 4, 2]);
  });
});

describe("placement du cas réel Lizay lot 1", () => {
  const pl = parsePackingListCartons(LIZAY_LOT1_SHEET);
  const r = computePlacement(pl.cartons, { start: "H01", rows: H });

  it("place les 162 cartons sans aucun trou (l'équipe en laisse 1 sur les 60 premières places)", () => {
    expect(r.placements).toHaveLength(162);
    expect(r.unplaced).toHaveLength(0);
    expect(r.holes).toHaveLength(0);
    expect(r.heightCm).toBe(40);
    // 162 cartons = 54 étagères pleines : le prochain arrivage démarre en H55.
    expect(r.nextFree && slotLabel(r.nextFree)).toBe("H55G");
  });

  it("une place par carton", () => {
    expect(new Set(r.placements.map((p) => slotLabel(p.slot))).size).toBe(162);
  });

  it("chaque référence-couleur est groupée, et tient dans une seule colonne", () => {
    const order = r.placements.map((p) => `${p.reference}|${p.colorCode}`);
    const seen = new Set<string>();
    order.forEach((k, i) => {
      if (i > 0 && order[i - 1] !== k) expect(seen.has(k), `${k} coupée`).toBe(false);
      seen.add(k);
    });
    const columns = new Map<string, Set<number>>();
    for (const p of r.placements) columns.set(`${p.reference}|${p.colorCode}`, (columns.get(`${p.reference}|${p.colorCode}`) ?? new Set()).add(columnOf(p.slot.shelf)));
    for (const [k, cols] of columns) expect(cols.size, k).toBe(1);
  });

  it("range C006/6 comme l'équipe : S/M, M, L | XL, 2XL, 3XL/4XL, puis les doubles", () => {
    const shelves = (n: string) => r.placements.filter((p) => shelfOf(p) === n).map((p) => p.box);
    expect(shelves("H01")).toEqual([7, 5, 3]);
    expect(shelves("H02")).toEqual([1, 6, 8]);
    expect(shelves("H03").slice(0, 2)).toEqual([4, 2]);
  });

  it("feuille de manutention : n° de colis → casier, triée par colis", () => {
    const sheet = handlingSheet(r.placements);
    expect(sheet).toHaveLength(162);
    expect(sheet.slice(0, 3)).toEqual([
      { box: 1, location: "H02G" },
      { box: 2, location: "H03M" },
      { box: 3, location: "H01D" },
    ]);
  });

  it("export Texas : une ligne par référence-couleur, étagères complètes séparées par /", () => {
    const tx = texasLocations(r.placements);
    expect(tx).toHaveLength(37);
    expect(tx[0]).toEqual({ reference: "SMCHML_C006", colorCode: "006", location: "H01/H02/H03" });
    expect(tx.every((t) => /^H\d{2}(\/H\d{2})*$/.test(t.location))).toBe(true);
  });

  it("est déterministe", () => {
    expect(computePlacement(pl.cartons, { start: "H01", rows: H })).toEqual(r);
  });
});

describe("règles de remplissage", () => {
  it("choisit les références qui remplissent exactement la colonne (8 + 7), pas l'ordre de la liste", () => {
    const cs = [...group("A", 8, 1), ...group("B", 9, 20), ...group("C", 7, 40)];
    const r = computePlacement(cs, { start: "H01", rows: H });
    expect(r.placements.slice(0, 15).map((p) => p.reference)).toEqual([...Array(8).fill("A"), ...Array(7).fill("C")]);
    expect(r.placements[15].slot.shelf).toBe(6); // B commence la colonne suivante
    expect(r.holes).toHaveLength(0);
  });

  it("tolère 2 trous plutôt que de couper une référence", () => {
    const r = computePlacement([...group("A", 13, 1), ...group("B", 10, 20)], { start: "H01", rows: H });
    expect(r.holes.map(slotLabel)).toEqual(["H05M", "H05D"]);
    expect(r.placements.find((p) => p.reference === "B")!.slot.shelf).toBe(6);
  });

  it("au-delà, commence la référence suivante, qui continue dans la colonne d'à côté", () => {
    const r = computePlacement([...group("A", 10, 1), ...group("B", 10, 20)], { start: "H01", rows: H });
    expect(r.holes).toHaveLength(0);
    const b = r.placements.filter((p) => p.reference === "B").map(shelfOf);
    expect(b).toEqual(["H04M", "H04D", "H05G", "H05M", "H05D", "H06G", "H06M", "H06D", "H07G", "H07M"].map((l) => l.slice(0, 3)));
  });

  it("une référence plus grande qu'une colonne déborde sur la suivante", () => {
    const r = computePlacement(group("A", 20, 1), { start: "H01", rows: H });
    expect(r.placements.map((p) => slotLabel(p.slot)).at(-1)).toBe("H07M");
  });

  it("signale les cartons sans place quand le plan est épuisé", () => {
    const r = computePlacement(group("A", 20, 1), { start: "H01", rows: [{ row: "H", start: 1, end: 5 }] });
    expect(r.placements).toHaveLength(15);
    expect(r.unplaced).toHaveLength(5);
    expect(r.nextFree).toBeNull();
  });

  it("cartons de 20 cm : deux par position, 30 par colonne", () => {
    const r = computePlacement(group("P", 30, 1, 20), { start: "H01", rows: H });
    expect(r.heightCm).toBe(20);
    expect(r.placements.slice(0, 2).map((p) => slotLabel(p.slot))).toEqual(["H01G-bas", "H01G-haut"]);
    expect(r.placements.at(-1)!.slot.shelf).toBe(5);
  });

  it("met de côté les cartons d'un autre format", () => {
    const r = computePlacement([...group("A", 3, 1), carton(9, ["M"], "B", "001", 20)], { start: "H01", rows: H });
    expect(r.otherFormat.map((c) => c.box)).toEqual([9]);
  });
});

describe("corrections manuelles", () => {
  const r = computePlacement(group("A", 4, 1), { start: "H01", rows: H });

  it("déposer un carton sur un autre échange leurs places", () => {
    const moved = moveCarton(r.placements, 1, "H02G");
    expect(slotLabel(moved.find((p) => p.box === 1)!.slot)).toBe("H02G");
    expect(slotLabel(moved.find((p) => p.box === 4)!.slot)).toBe("H01G");
  });

  it("déposer sur une place libre déplace simplement le carton", () => {
    const moved = moveCarton(r.placements, 1, "H09D");
    expect(slotLabel(moved.find((p) => p.box === 1)!.slot)).toBe("H09D");
    expect(moved.filter((p) => p.slot.shelf === 1)).toHaveLength(2);
  });

  it("refuse un casier sans position", () => {
    expect(() => moveCarton(r.placements, 1, "H02")).toThrow(/illisible/);
  });
});

describe("exports Texas et plan du dépôt", () => {
  const pl = parsePackingListCartons(LIZAY_LOT1_SHEET);
  const r = computePlacement(pl.cartons, { start: "H01", rows: H });

  it("EmpStk.csv : une ligne par référence-couleur avec H01/H02/H03, ou une ligne par étagère", () => {
    const joined = placementEmpStkLines(r.placements, { depot: "000", joined: true });
    expect(joined[0]).toEqual({ depot: "000", product: "000SMCHML_C006", colorCode: "006", location: "H01/H02/H03" });
    const split = placementEmpStkLines(r.placements, { depot: "000", joined: false });
    expect(split.slice(0, 3).map((l) => l.location)).toEqual(["H01", "H02", "H03"]);
  });

  it("devine la saison d'après le titre", () => {
    expect(guessSeason([["MCS S27 LIZAY LOT 1 PACKING LIST"]])).toBe("S27");
    expect(guessSeason([["FW26 TDH ARETEX PL"]])).toBe("W26");
    expect(guessSeason([["rien"]])).toBeNull();
    expect(guessSeason([["Copie de 27SS RASEN LOT 1 PL.xlsx"]])).toBe("S27");
    expect(guessSeason([["LIZAY AH26"]])).toBe("W26");
    expect(guessSeason([["REF"], ["CCPE27_JE12 Jean 101"]])).toBe("S27");
    expect(guessSeason([["SMD201"]])).toBeNull();
  });

  it("lit le plan du dépôt et ignore les lignes d'exemple", () => {
    const { rows, errors } = parseWarehousePlan([
      ["Rangée", "Début", "Fin", "Remarque"],
      ["H", 1, 175, "EXEMPLE — à remplacer"],
      ["HH", 1, 170, ""],
      ["h", 1, 160, "poteaux"],
      ["HI", 1, 10],
      ["I", 5, 2],
    ]);
    expect(rows).toEqual([{ row: "H", start: 1, end: 160 }, { row: "HH", start: 1, end: 170 }]);
    expect(errors).toHaveLength(2);
  });

  it("plan relevé le 16/12/2026 : A (1-30), AA… QQ", () => {
    expect(DEFAULT_WAREHOUSE_PLAN).toHaveLength(34);
    expect(DEFAULT_WAREHOUSE_PLAN.slice(0, 2)).toEqual([{ row: "A", start: 1, end: 30 }, { row: "AA", start: 1, end: 35 }]);
    expect(DEFAULT_WAREHOUSE_PLAN.at(-1)).toEqual({ row: "QQ", start: 1, end: 35 });
    expect(DEFAULT_WAREHOUSE_PLAN.every((r) => r.end % 5 === 0)).toBe(true); // des colonnes entières
  });

  it("avec le vrai plan, Lizay remplit l'allée H (105 cartons) puis continue en HH", () => {
    const real = computePlacement(pl.cartons, { start: "H01", rows: DEFAULT_WAREHOUSE_PLAN });
    expect(real.placements.filter((p) => p.slot.row === "H")).toHaveLength(105);
    expect(real.placements.filter((p) => p.slot.row === "HH")).toHaveLength(57);
    expect(real.holes).toHaveLength(0);
    expect(real.nextFree && slotLabel(real.nextFree)).toBe("HH20G");
  });
});

describe("contrôle de la packing list (Lizay lot 1)", () => {
  const pl = parsePackingListCartons(LIZAY_LOT1_SHEET);

  it("lit ce que la packing list annonce : 170 cartons, 5317 pièces, le récapitulatif par taille", () => {
    expect(pl.control.declaredCartons).toBe(170);
    expect(pl.control.declaredPieces).toBe(5317);
    expect(pl.control.countedPieces).toBe(5317);
    expect(pl.control.qtyMismatches).toEqual([]);
    expect(pl.control.recap?.find((r) => r.reference === "SMCHML_C006" && r.colorCode === "006")?.quantities).toEqual({
      S: 13, M: 49, L: 69, XL: 70, "2XL": 36, "3XL": 16, "4XL": 3,
    });
  });

  it("le placement calculé passe tous les contrôles, sans erreur ni avertissement", () => {
    const r = computePlacement(pl.cartons, { start: "H01", rows: DEFAULT_WAREHOUSE_PLAN });
    const c = checkPlacement({ ...pl, placements: r.placements, heightCm: r.heightCm, start: "H01", rows: DEFAULT_WAREHOUSE_PLAN });
    expect(c.issues).toEqual([]);
    expect(c.counts).toMatchObject({ boxes: 170, placed: 162, excluded: 8, piecesRead: 5317 });
    expect(c.counts.piecesPlaced + c.counts.piecesAside).toBe(5317);
    expect(c.groupsOk).toBe(c.groups);
  });

  it("repère une colonne de taille mal lue (Qty ≠ tailles) et l'écart au récapitulatif", () => {
    const sheet = LIZAY_LOT1_SHEET.map((r) => [...r]);
    const row = sheet.findIndex((r) => r[0] === 1);
    sheet[row][8] = 30; // CTN 1 : 30 XL au lieu de 37, Qty reste à 37
    const p2 = parsePackingListCartons(sheet);
    const r = computePlacement(p2.cartons, { start: "H01", rows: DEFAULT_WAREHOUSE_PLAN });
    const c = checkPlacement({ ...p2, placements: r.placements, heightCm: r.heightCm, start: "H01", rows: DEFAULT_WAREHOUSE_PLAN });
    const msgs = c.issues.filter((i) => i.level === "error").map((i) => i.message);
    expect(msgs.some((m) => m.includes("CTN 1") && m.includes("Qty indique 37"))).toBe(true);
    expect(msgs.some((m) => m.includes("TOTAL") && m.includes("écart -7"))).toBe(true);
    expect(msgs.some((m) => m.startsWith("SMCHML_C006/006") && m.includes("XL : 63 au lieu de 70"))).toBe(true);
  });

  it("repère un carton oublié par rapport au nombre annoncé", () => {
    const sheet = LIZAY_LOT1_SHEET.filter((r) => r[0] !== 57);
    const p2 = parsePackingListCartons(sheet);
    const r = computePlacement(p2.cartons, { start: "H01", rows: DEFAULT_WAREHOUSE_PLAN });
    const c = checkPlacement({ ...p2, placements: r.placements, heightCm: r.heightCm, start: "H01", rows: DEFAULT_WAREHOUSE_PLAN });
    expect(c.issues.some((i) => i.level === "error" && i.message.includes("annonce 170 cartons, GestLog en a lu 169"))).toBe(true);
    expect(c.issues.some((i) => i.message.includes("Numéros de colis absents") && i.boxes?.includes(57))).toBe(true);
  });
});

describe("contrôle du regroupement", () => {
  const rows = H;
  const run = (cs: Carton[], start = "H01", occupied?: Set<string>) => {
    const r = computePlacement(cs, { start, rows, occupied });
    return { r, check: (placements = r.placements) => checkPlacement({ cartons: cs, excluded: [], placements, heightCm: r.heightCm, start, rows, occupied }) };
  };
  const groupWarnings = (c: ReturnType<typeof checkPlacement>) => c.issues.filter((i) => i.topic === "groupe").map((i) => i.message);

  it("une référence plus grande qu'une colonne : avertissement avec la raison", () => {
    const { check } = run(group("A", 20, 1));
    expect(groupWarnings(check())).toEqual(["A/001 : sur 2 colonnes (H01–H05 puis H06–H10), parce que 20 cartons, c'est plus qu'une colonne (15 places)."]);
  });

  it("une référence coupée pour ne pas laisser de trous : avertissement avec la raison", () => {
    const { check } = run([...group("A", 10, 1), ...group("B", 10, 20)]);
    const w = groupWarnings(check());
    expect(w).toHaveLength(1);
    expect(w[0]).toMatch(/^B\/001 : sur 2 colonnes \(H01–H05 puis H06–H10\), parce que aucune autre combinaison/);
  });

  it("un départ au milieu d'une colonne", () => {
    const { check } = run(group("A", 10, 1), "H03");
    expect(groupWarnings(check())[0]).toContain("le départ H03 tombe au milieu de la colonne H01–H05 (9 places seulement)");
  });

  it("une colonne en partie occupée par un autre lot", () => {
    const occupied = new Set(["H01G", "H01M", "H01D", "H02G", "H02M", "H02D"]);
    const { r, check } = run(group("A", 12, 1), "H01", occupied);
    expect(r.placements[0].slot.shelf).toBe(3); // saute les cases occupées
    expect(groupWarnings(check())[0]).toContain("la colonne H01–H05 est en partie occupée par un autre lot (9 places libres sur 15)");
  });

  it("une correction à la main qui coupe le bloc ou casse l'ordre des tailles", () => {
    const { r, check } = run([...group("A", 5, 1), ...group("B", 5, 20)]);
    const swapped = moveCarton(r.placements, 1, slotLabel(r.placements.find((p) => p.box === 24)!.slot));
    const w = groupWarnings(check(swapped));
    expect(w.some((m) => m.startsWith("A/001 : pas d'un seul bloc") && m.includes("déplacé à la main"))).toBe(true);
    const sizes = [carton(1, ["S"]), carton(2, ["M"]), carton(3, ["L"])];
    const s = run(sizes);
    const reordered = moveCarton(s.r.placements, 1, slotLabel(s.r.placements[2].slot));
    expect(groupWarnings(s.check(reordered))[0]).toContain("tailles pas dans l'ordre");
  });

  it("signale deux cartons dans la même case et une case déjà occupée", () => {
    const { r } = run(group("A", 3, 1));
    const clash = r.placements.map((p) => (p.box === 2 ? { ...p, slot: r.placements[0].slot } : p));
    const c = checkPlacement({ cartons: group("A", 3, 1), excluded: [], placements: clash, heightCm: 40, start: "H01", rows, occupied: new Set(["H01G"]) });
    expect(c.issues.some((i) => i.level === "error" && i.message.startsWith("H01G contient 2 cartons"))).toBe(true);
    expect(c.issues.some((i) => i.level === "error" && i.message.includes("déjà occupée"))).toBe(true);
  });
});

describe("occupation du dépôt", () => {
  it("lit une plage d'étagères", () => {
    const plan = DEFAULT_WAREHOUSE_PLAN;
    expect(parseShelfRange("H01-H20", plan)).toEqual({ row: "H", from: 1, to: 20 });
    expect(parseShelfRange("h 5 à 10", plan)).toEqual({ row: "H", from: 5, to: 10 });
    expect(parseShelfRange("HH", plan)).toEqual({ row: "HH", from: 1, to: 35 });
    expect(parseShelfRange("A12", plan)).toEqual({ row: "A", from: 12, to: 12 });
    expect(parseShelfRange("H40", plan)).toBeNull();
    expect(parseShelfRange("Z1", plan)).toBeNull();
  });

  it("propose la première étagère entièrement libre", () => {
    const plan = [{ row: "H", start: 1, end: 10 }, { row: "HH", start: 1, end: 10 }];
    const occ = new Set(["H01G", "H01M", "H01D", "H02M"]);
    expect(firstFreeShelf(plan, occ)).toBe("H03");
    expect(firstFreeShelf(plan, occ, "H09")).toBe("H09");
    expect(positionKey({ row: "H", shelf: 3, position: "G" })).toBe("H03G");
  });

  it("un carton libéré puis déplacé reprend sa place ; les autres restent libérés", () => {
    const r = computePlacement(group("A", 3, 1), { start: "H01", rows: H });
    const moved = moveCarton(r.placements, 1, "H09D");
    expect(releasedAfterEdit(r.placements, moved, [1, 2])).toEqual([2]);
    expect(releasedAfterEdit(r.placements, r.placements.slice(1), [1, 2])).toEqual([2]);
  });
});

describe("tailles des bas : chiffres au lieu des lettres (trame Rasen)", () => {
  // Trame MCS : lettres TU… 4XL au-dessus de 27… 36, puis 38… 46 sans lettre.
  const letters = ["TU", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "", "", "", "", ""];
  const numbers = [27, 28, 29, 30, 31, 32, 33, 34, 36, 38, 40, 42, 44, 46];
  const line = (box: number | string, ref: string, qty: Record<number, number>) => {
    const sizes = numbers.map((n) => qty[n] ?? "");
    const total = Object.values(qty).reduce((a, b) => a + b, 0);
    return [box, "", ref, "000", "BLEU", ...sizes, total, "60*40*20"];
  };
  const sheet = [
    ["Cartons", "", 3],
    ["", "", "", "", "", ...letters],
    ["Box number", "Client", "FULL MCS PRODUCT REF", "COLOR CODE", "DESCR COLOR", ...numbers, "Qty", "Dimensions"],
    line(1, "SMD201_D220", { 31: 17 }),
    line(2, "SMD201_D220", { 30: 5, 38: 9 }),
    line(3, "SMCHML_C006", { 29: 10, 30: 10 }),
    ["", "", "TOTAL", "", "", ...numbers.map(() => ""), 51],
    [],
    ["", "", "", "", "", ...letters],
    ["", "", "FULL MCS PRODUCT REF", "COLOR CODE", "DESCR COLOR", ...numbers, "Qty"],
    line("", "SMD201_D220", { 30: 5, 31: 17, 38: 9 }),
    line("", "SMCHML_C006", { 29: 10, 30: 10 }),
  ];

  it("un bas (quantités en 38, 40…) se lit en chiffres, une chemise en lettres", () => {
    const pl = parsePackingListCartons(sheet);
    expect(pl.doubleSizeRow).toBe(true);
    expect(pl.numericReferences).toEqual(["SMD201_D220"]);
    expect(pl.cartons.find((c) => c.box === 1)!.sizes).toEqual(["31"]); // et non « L »
    expect(pl.cartons.find((c) => c.box === 2)!.quantities).toEqual({ "30": 5, "38": 9 }); // et non « M / 38 »
    expect(pl.cartons.find((c) => c.box === 3)!.sizes).toEqual(["S", "M"]);
  });

  it("le récapitulatif est lu avec la même grille : le contrôle taille par taille passe", () => {
    const pl = parsePackingListCartons(sheet);
    const r = computePlacement(pl.cartons, { start: "H01", rows: H });
    const c = checkPlacement({ ...pl, placements: r.placements, heightCm: r.heightCm, start: "H01", rows: H });
    expect(c.issues.filter((i) => i.topic === "pieces")).toEqual([]);
  });

  it("le choix manuel s'applique à tout le fichier", () => {
    expect(parsePackingListCartons(sheet, { sizeMode: "letters" }).cartons[0].sizes).toEqual(["L"]);
    const num = parsePackingListCartons(sheet, { sizeMode: "numbers" });
    expect(num.cartons.find((c) => c.box === 3)!.sizes).toEqual(["29", "30"]);
    expect(num.numericReferences).toEqual(["SMCHML_C006", "SMD201_D220"]);
  });

  const grids = { SMD201_D220: ["29", "30", "31", "32", "33", "34", "36", "38", "40", "42", "44"], SMCHML_C006: ["S", "M", "L", "XL", "2XL", "3XL", "4XL"] };

  it("le catalogue GestLog décide : bas en chiffres, haut en lettres, même sans quantité en 38", () => {
    // Le carton 2 seul (30 + 38) n'aurait pas suffi à la règle automatique : le catalogue tranche.
    const onlyLetters = sheet.map((r, i) => (i === 4 ? line(2, "SMD201_D220", { 30: 5 }) : r));
    expect(parsePackingListCartons(onlyLetters).cartons.find((c) => c.box === 1)!.sizes).toEqual(["31"]);
    const pl = parsePackingListCartons(sheet, { grids });
    expect(pl.cartons.find((c) => c.box === 1)!.sizes).toEqual(["31"]);
    expect(pl.cartons.find((c) => c.box === 3)!.sizes).toEqual(["S", "M"]);
    expect(pl.uncatalogued).toEqual([]);
    expect(parsePackingListCartons(sheet, { grids: { SMCHML_C006: grids.SMCHML_C006 } }).uncatalogued).toEqual(["SMD201_D220"]);
  });

  it("un placement enregistré en lettres est remis dans la grille du catalogue", () => {
    const wrong = parsePackingListCartons(sheet, { sizeMode: "letters" });
    const r = computePlacement(wrong.cartons, { start: "H01", rows: H });
    const fixed = alignSizesToCatalogue({ ...wrong, placements: r.placements }, grids);
    expect(fixed.changed).toBe(true);
    expect(fixed.cartons.find((c) => c.box === 1)!.sizes).toEqual(["31"]);
    expect(fixed.cartons.find((c) => c.box === 2)!.quantities).toEqual({ "30": 5, "38": 9 });
    expect(fixed.cartons.find((c) => c.box === 3)!.sizes).toEqual(["S", "M"]);
    expect(fixed.placements.find((p) => p.box === 1)!.sizes).toEqual(["31"]);
    expect(fixed.control!.recap!.find((x) => x.reference === "SMD201_D220")!.quantities).toEqual({ "30": 5, "31": 17, "38": 9 });
    const right = parsePackingListCartons(sheet, { grids });
    expect(alignSizesToCatalogue({ ...right, placements: [] }, grids).changed).toBe(false);
  });

  it("le contrôle signale une taille absente de la grille du catalogue", () => {
    const wrong = parsePackingListCartons(sheet, { sizeMode: "letters" });
    const r = computePlacement(wrong.cartons, { start: "H01", rows: H });
    const c = checkPlacement({ ...wrong, placements: r.placements, heightCm: r.heightCm, start: "H01", rows: H, grids });
    expect(c.issues.some((i) => i.level === "error" && i.message.startsWith("SMD201_D220/000 : tailles M, L absentes de la grille GestLog"))).toBe(true);
    const ok = parsePackingListCartons(sheet, { grids });
    const r2 = computePlacement(ok.cartons, { start: "H01", rows: H });
    const c2 = checkPlacement({ ...ok, placements: r2.placements, heightCm: r2.heightCm, start: "H01", rows: H, grids });
    expect(c2.issues.filter((i) => i.topic === "pieces")).toEqual([]);
  });

  it("Lizay (chemises) reste en lettres", () => {
    const pl = parsePackingListCartons(LIZAY_LOT1_SHEET);
    expect(pl.numericReferences).toEqual([]);
    expect(pl.sizeColumns).toEqual(["S", "M", "L", "XL", "2XL", "3XL", "4XL"]);
  });
});

describe("dépôt 2 : pas plus de 2 cartons d'un même produit-couleur-taille en rayon", () => {
  // Rasen : 4 cartons du même jean en 32 → 2 en rayon, 2 au dépôt 2.
  const jeans = [
    carton(1, ["31"], "JEAN"),
    carton(2, ["32"], "JEAN"),
    carton(3, ["32"], "JEAN"),
    carton(4, ["32"], "JEAN"),
    carton(5, ["32"], "JEAN"),
    carton(6, ["32"], "JEAN", "002"), // autre couleur : compté à part
    carton(7, ["31", "32"], "JEAN"), // multitaille : reste en rayon
  ];

  it("garde les 2 premiers numéros de colis en rayon, les suivants au dépôt 2", () => {
    const { shelf, depot2 } = splitDepot2(jeans);
    expect(depot2.map((c) => c.box)).toEqual([4, 5]);
    expect(shelf.map((c) => c.box)).toEqual([1, 2, 3, 6, 7]);
    expect(splitDepot2(jeans, 3).depot2.map((c) => c.box)).toEqual([5]);
  });

  it("le placement range les autres et met de côté le surplus ; le contrôle compte tout", () => {
    const r = computePlacement(jeans, { start: "H01", rows: H });
    expect(r.depot2.map((c) => c.box)).toEqual([4, 5]);
    expect(r.placements.map((p) => p.box).sort()).toEqual([1, 2, 3, 6, 7]);
    const c = checkPlacement({ cartons: jeans, excluded: [], placements: r.placements, heightCm: 40, start: "H01", rows: H });
    expect(c.counts.depot2).toBe(2);
    expect(c.counts.piecesDepot2).toBe(20);
    expect(c.counts.unplaced).toBe(0);
    expect(c.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(handlingSheet(r.placements, r.depot2).filter((l) => l.location === "DÉPÔT 2").map((l) => l.box)).toEqual([4, 5]);
  });

  it("un 3ᵉ carton remis en rayon à la main est signalé", () => {
    const r = computePlacement(jeans, { start: "H01", rows: H });
    const extra = { ...r.placements[0], box: 4, sizes: ["32"], reference: "JEAN", colorCode: "001", pieces: 10, slot: { ...r.placements[0].slot, shelf: 20 } };
    const c = checkPlacement({ cartons: jeans, excluded: [], placements: [...r.placements, extra], heightCm: 40, start: "H01", rows: H });
    expect(c.counts.depot2).toBe(1);
    expect(c.issues.some((i) => i.message.startsWith("JEAN/001 taille 32 : 3 cartons en rayon"))).toBe(true);
  });

  it("Lizay n'envoie rien au dépôt 2", () => {
    const pl = parsePackingListCartons(LIZAY_LOT1_SHEET);
    expect(splitDepot2(pl.cartons).depot2).toEqual([]);
  });
});

describe("anciens cartons (stock restant au dépôt, réassort)", () => {
  // Réassort du jean : 2 nouveaux cartons en 32, 1 en 33 ; il reste au dépôt 1 carton en 32 et 2 en 33.
  const fresh = [carton(1, ["32"], "JEAN"), carton(2, ["32"], "JEAN"), carton(3, ["33"], "JEAN"), ...group("AUTRE", 5, 10)];
  const old = [stockCarton(-1, "JEAN", "001", ["32"], 40), stockCarton(-2, "JEAN", "001", ["33"], 40), stockCarton(-3, "JEAN", "001", ["33"], 40)];
  const all = [...fresh, ...old];

  it("numéros, noms et format", () => {
    expect(nextStockBox(fresh)).toBe(-1);
    expect(nextStockBox(all)).toBe(-4);
    expect(boxLabel(-3)).toBe("Stock 3");
    expect(boxLabel(12)).toBe("CTN 12");
    expect(() => stockCarton(4, "JEAN", "001", ["32"], 40)).toThrow();
  });

  it("les anciens restent en rayon en premier, les nouveaux en trop partent au dépôt 2", () => {
    const r = computePlacement(all, { start: "H01", rows: H });
    // 32 : 1 ancien + 2 nouveaux → l'ancien et le CTN 1 en rayon, CTN 2 au dépôt 2.
    // 33 : 2 anciens + 1 nouveau → les 2 anciens en rayon, CTN 3 au dépôt 2.
    expect(r.depot2.map((c) => c.box).sort((a, b) => a - b)).toEqual([2, 3]);
    const jean = r.placements.filter((p) => p.reference === "JEAN");
    expect(jean.map((p) => p.box)).toEqual([-1, -2, 1, -3]); // la suite 32, 33, puis les doubles
    expect(jean.filter((p) => p.stock).length).toBe(3);
  });

  it("le contrôle ne compte pas les anciens cartons comme des colis de la packing list", () => {
    const r = computePlacement(all, { start: "H01", rows: H });
    const c = checkPlacement({
      cartons: all,
      excluded: [],
      control: { declaredCartons: 8, declaredPieces: 80, countedPieces: 80, qtyMismatches: [], recap: null },
      placements: r.placements,
      heightCm: 40,
      start: "H01",
      rows: H,
    });
    expect(c.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(c.counts.boxes).toBe(8);
    expect(c.counts.piecesRead).toBe(80);
  });

  it("un ancien carton ajouté après le calcul est signalé, avec la marche à suivre", () => {
    const r = computePlacement(all, { start: "H01", rows: H });
    const more = [...all, stockCarton(-4, "JEAN", "001", ["34"], 40)];
    const c = checkPlacement({ cartons: more, excluded: [], placements: r.placements, heightCm: 40, start: "H01", rows: H });
    expect(c.issues.some((i) => i.message.startsWith("1 ancien carton sans casier (Stock 4) : clique sur Recalculer"))).toBe(true);
  });

  it("feuilles : la manutention ne liste que les colis, les anciens cartons ont leur onglet", () => {
    const r = computePlacement(all, { start: "H01", rows: H });
    expect(handlingSheet(r.placements, r.depot2).every((l) => l.box > 0)).toBe(true);
    const moves = stockMoves(r.placements, r.depot2);
    expect(moves.map((m) => [m.box, m.size])).toEqual([[-1, "32"], [-2, "33"], [-3, "33"]]);
    expect(moves.every((m) => /^H\d\d[GMD]$/.test(m.location))).toBe(true);
  });

  it("une référence absente de l'arrivage (stock déjà prévendu) peut avoir des anciens cartons", () => {
    const rcp = [stockCarton(-4, "RCP", "002", ["31"], 40), stockCarton(-5, "RCP", "002", ["32"], 40)];
    const cs = [...all, ...rcp];
    const r = computePlacement(cs, { start: "H01", rows: H });
    const placed = r.placements.filter((p) => p.reference === "RCP");
    expect(placed.map((p) => p.box)).toEqual([-4, -5]);
    expect(r.depot2.some((c) => c.reference === "RCP")).toBe(false);
    const c = checkPlacement({
      cartons: cs,
      excluded: [],
      control: { declaredCartons: 8, declaredPieces: 80, countedPieces: 80, qtyMismatches: [], recap: null },
      placements: r.placements,
      heightCm: 40,
      start: "H01",
      rows: H,
    });
    expect(c.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(c.counts.boxes).toBe(8);
  });

  it("un ancien carton multi-tailles est rangé avec son groupe, hors règle des 2 cartons", () => {
    const mixed = [-4, -5, -6].map((b) => stockCarton(b, "RCP", "002", ["33", "31", "33"], 40));
    expect(mixed[0].sizes).toEqual(["31", "33"]);
    const r = computePlacement([...all, ...mixed], { start: "H01", rows: H });
    expect(r.placements.filter((p) => p.reference === "RCP").map((p) => p.box)).toEqual([-4, -5, -6]);
    expect(r.depot2.some((c) => c.reference === "RCP")).toBe(false);
    expect(stockMoves(r.placements, r.depot2).find((m) => m.box === -4)?.size).toBe("31/33");
    expect(() => stockCarton(-7, "RCP", "002", [], 40)).toThrow();
  });

  it("change les tailles d'un ancien carton, jamais celles d'un colis de la packing list", () => {
    const list = [{ box: -1, sizes: ["31"], stock: true }, { box: 1, sizes: ["31"] }];
    expect(withStockSizes(list, -1, ["34", "32"])[0].sizes).toEqual(["32", "34"]);
    expect(withStockSizes(list, 1, ["34"])).toEqual(list);
    expect(withStockSizes(list, -1, [])).toEqual(list);
  });

  it("la remise en grille du catalogue garde la taille d'un ancien carton", () => {
    const lot = { cartons: [stockCarton(-1, "JEAN", "001", ["L"], 40)], excluded: [], control: null, placements: [] };
    const fixed = alignSizesToCatalogue(lot, { JEAN: ["29", "30", "31", "32"] });
    expect(fixed.cartons[0].sizes).toEqual(["31"]);
    expect(fixed.changed).toBe(true);
  });
});
