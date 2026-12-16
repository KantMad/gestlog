import { describe, it, expect } from "vitest";
import {
  cartonHeight,
  columnOf,
  columnsFrom,
  computePlacement,
  DEFAULT_WAREHOUSE_PLAN,
  guessSeason,
  handlingSheet,
  levelOf,
  moveCarton,
  orderGroupCartons,
  parseLocation,
  parsePackingListCartons,
  parseWarehousePlan,
  placementEmpStkLines,
  rowOrder,
  slotLabel,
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
const group = (ref: string, n: number, from: number, heightCm = 40) =>
  Array.from({ length: n }, (_, i) => carton(from + i, ["M"], ref, "001", heightCm));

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
    const joined = placementEmpStkLines(r.placements, { depot: "000", season: "S27", joined: true });
    expect(joined[0]).toEqual({ depot: "000", product: "S27SMCHML_C006", colorCode: "006", location: "H01/H02/H03" });
    const split = placementEmpStkLines(r.placements, { depot: "000", season: "S27", joined: false });
    expect(split.slice(0, 3).map((l) => l.location)).toEqual(["H01", "H02", "H03"]);
  });

  it("devine la saison d'après le titre", () => {
    expect(guessSeason([["MCS S27 LIZAY LOT 1 PACKING LIST"]])).toBe("S27");
    expect(guessSeason([["FW26 TDH ARETEX PL"]])).toBe("W26");
    expect(guessSeason([["rien"]])).toBeNull();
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
