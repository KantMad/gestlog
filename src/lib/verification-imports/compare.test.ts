import { describe, it, expect } from "vitest";
import { compareImport, sizeDiff, type FileLine, type DbLine } from "./compare";

const f = (o: Partial<FileLine>): FileLine => ({
  orderNumber: "C1",
  partyCode: "BOUT1",
  reference: "REF",
  colorCode: "001",
  colorName: "",
  productId: "p1",
  sizes: { M: 2 },
  ...o,
});
const d = (o: Partial<DbLine>): DbLine => ({
  orderNumber: "C1",
  productId: "p1",
  reference: "REF",
  color: "001",
  colorLabel: null,
  sizes: { M: 2 },
  ...o,
});

describe("compareImport", () => {
  it("ligne identique = conforme", () => {
    const r = compareImport([f({})], [d({})]);
    expect(r.counts.OK).toBe(1);
    expect(r.lines).toHaveLength(1);
  });

  it("une taille à 0 équivaut à une taille absente", () => {
    const r = compareImport([f({ sizes: { M: 2, L: 0 } })], [d({})]);
    expect(r.lines[0].status).toBe("OK");
  });

  it("quantités différentes = écart, détaillé par taille", () => {
    const r = compareImport([f({ sizes: { M: 3, L: 1 } })], [d({ sizes: { M: 2 } })]);
    expect(r.lines[0].status).toBe("ECART");
    expect(r.lines[0].diff).toBe("M : 3 → 2, L : 1 → 0");
  });

  it("additionne une référence répétée dans le fichier", () => {
    const r = compareImport([f({ sizes: { M: 1 } }), f({ sizes: { M: 1 } })], [d({})]);
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0].status).toBe("OK");
  });

  it("produit introuvable, même si la commande existe", () => {
    const r = compareImport([f({}), f({ productId: null, reference: "NEW" })], [d({})]);
    expect(r.counts.PRODUIT_INTROUVABLE).toBe(1);
    expect(r.counts.OK).toBe(1);
  });

  it("commande absente de GestLog, avec la saison où elle se trouve", () => {
    const r = compareImport([f({ orderNumber: "C9" })], [], new Map([["C9", "AH26"]]));
    expect(r.lines[0].status).toBe("COMMANDE_ABSENTE");
    expect(r.orders.missing).toBe(1);
    expect(r.orders.otherSeason).toEqual([{ orderNumber: "C9", season: "AH26" }]);
  });

  it("ligne absente de GestLog et ligne en trop dans GestLog", () => {
    const r = compareImport([f({ productId: "p2" })], [d({})]);
    expect(r.counts.ABSENTE_GESTLOG).toBe(1);
    expect(r.counts.EN_TROP_GESTLOG).toBe(1);
  });

  it("ignore les commandes GestLog absentes du fichier", () => {
    const r = compareImport([f({})], [d({}), d({ orderNumber: "AUTRE" })]);
    expect(r.lines).toHaveLength(1);
    expect(r.pieces).toEqual({ file: 2, db: 2 });
  });

  it("ignore les lignes vides du fichier", () => {
    const r = compareImport([f({ sizes: {} })], []);
    expect(r.lines).toHaveLength(0);
  });

  it("place les problèmes avant les lignes conformes", () => {
    const r = compareImport([f({}), f({ productId: null, reference: "X" })], [d({})]);
    expect(r.lines.map((l) => l.status)).toEqual(["PRODUIT_INTROUVABLE", "OK"]);
  });
});

describe("sizeDiff", () => {
  it("vide quand tout est égal", () => {
    expect(sizeDiff({ S: 1 }, { S: 1 })).toBe("");
  });
});
