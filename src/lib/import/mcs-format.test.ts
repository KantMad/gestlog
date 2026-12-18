import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { detectMcsFormat, parseMcsPackingList, groupReceptionsByOrder, texasClientMissingColumns, decodeTexasSizesByGrid, parseTexasClientFile } from "./mcs-format";

// Construit un classeur xlsx en mémoire à partir d'une matrice (une ligne = un tableau).
function bufferFromRows(rows: (string | number | null)[][]): ArrayBuffer {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "WK");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

describe("réception — template KESSLY (tailles GROUPÉES « S/M », « L/XL », « TU »)", () => {
  // Accessoires : les colonnes de tailles sont groupées par « / ». Sans les reconnaître, une
  // seule colonne (TU) était vue comme taille → moins de 2 → format non détecté, import KO.
  const rows: (string | number | null)[][] = [
    ["W26 COUNTRY KESSLY LOT 1 PL", null, null, null, null, null],
    ["COMMANDE FOURNISSEUR", "Référence", "CODE COULEUR", "S/M", "L/XL", "TU"],
    [100777, "CCAH26_CA01", "006-Beige", "", "", 56],
    [100777, "CCAH26_CA02", "207-Camel", "", "", 38],
    [100777, "CCAH26_CA13", "951-Gris Anthracite", 12, 12, ""],
  ];
  const buffer = bufferFromRows(rows);

  it("détecte le format malgré les tailles groupées", () => {
    expect(detectMcsFormat(buffer)).toBe("packing-list");
  });

  it("lit S/M, L/XL et TU comme des tailles distinctes", () => {
    const lines = parseMcsPackingList(buffer);
    const ca13 = lines.find((l) => l.reference === "CCAH26_CA13")!;
    expect(ca13.sizes).toEqual({ "S/M": 12, "L/XL": 12 });
    const ca01 = lines.find((l) => l.reference === "CCAH26_CA01")!;
    expect(ca01.sizes).toEqual({ TU: 56 });
    expect(ca01.colorCode).toBe("006");
    const total = lines.reduce((s, l) => s + Object.values(l.sizes).reduce((a, b) => a + b, 0), 0);
    expect(total).toBe(56 + 38 + 24);
  });
});

describe("réception — template LVIE (en-tête « REF PRODEUIT », récap par catégorie en bas)", () => {
  // En-tête maison : la colonne référence s'appelle « REF PRODEUIT » (faute de frappe),
  // couleur = « code couleur » + libellé « COLOR ». Un RÉCAPITULATIF par catégorie termine
  // le fichier, avec des « références » comme « CH 02 » / « CH 10 12 13 » (avec espaces) et
  // des nombres dans des colonnes décalées → sans garde-fou ils gonflaient le total.
  const rows: (string | number | null)[][] = [
    ["", "COUNTRY W26 LVIE PACKING LIST", null, null, null, null, null, null, null, null, null, null, null],
    ["commande fournisseur", "REF PRODEUIT ", "code couleur", "COLOR ", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "", "TOTAL"],
    [100773, "CCAH26_CH02 ", "752", "752 marine ", 1, 4, 5, 5, 4, 0, 0, "", 19],
    [100773, "CCAH26_CH02 ", "811", "811 vert kaki ", 1, 5, 5, 5, 3, 0, 0, "", 19],
    [100773, "CCAH26_CH04", "001", "001 BLANC", 1, 5, 5, 6, 3, 0, 0, "", 20],
    // ── récapitulatif par catégorie (à ignorer) : « référence » avec espace, nombres décalés ──
    ["", "CH 02  ", "", "", "", "", "=", 329, "", "", "", "", ""],
    ["", "CH 10 12 13 14 ", "", "", "", "", "=", 1109, "", "", "", "", ""],
    ["", "", "", "", "TOTAL : ", "", "", "", "", "", "", "", ""],
  ];
  const buffer = bufferFromRows(rows);

  it("détecte le format packing-list malgré l'en-tête « REF PRODEUIT »", () => {
    expect(detectMcsFormat(buffer)).toBe("packing-list");
  });

  it("ignore le récapitulatif (réf. avec espaces) et somme le détail par TAILLE", () => {
    const lines = parseMcsPackingList(buffer);
    // Seuls les vrais produits : CCAH26_CH02 (2 couleurs) + CCAH26_CH04.
    expect(lines.map((l) => l.reference).sort()).toEqual(["CCAH26_CH02", "CCAH26_CH02", "CCAH26_CH04"]);
    const total = lines.reduce((s, l) => s + Object.values(l.sizes).reduce((a, b) => a + b, 0), 0);
    // 19 + 19 + 20 (sommes de tailles), PAS les 329/1109 du récap.
    expect(total).toBe(58);
    // Aucune « référence » fantôme issue du récap.
    expect(lines.some((l) => l.reference.includes("CH 02") || /\s/.test(l.reference))).toBe(false);
  });
});

describe("réception — template CLUB JU (détail par colis + récapitulatif décalé)", () => {
  // Le fichier porte DEUX blocs : le détail (une ligne par colis, précédé de
  // « CDE FOURNISSEUR / Box number / Client ») puis un RÉCAPITULATIF dont l'en-tête est
  // décalé d'une colonne. Sans garde-fou, le récap était relu comme du détail → quantités
  // DOUBLÉES (cas réel : 3130 pièces au lieu de 1748).
  const rows: (string | number | null)[][] = [
    ["", "W26 COUNTRY CLUB JU LOT 2 PL", null, null, null, null, null, null, null, null, null],
    ["CDE FOURNISSEUR", "Box number", "Client", "FULL MCS PRODUCT REF", "", "COLOR\r\nCODE", "DESCR COLOR", "S", "M", "L", "Qty"],
    [100771, 1, "MCS", "CCAH26_SW03", "%65 COTTON", 752, "BLEU MARINE", 4, 14, null, 18],
    [100771, 2, "MCS", "CCAH26_SW03", "%65 COTTON", 752, "BLEU MARINE", null, 8, 10, 18],
    [100771, 3, "MCS", "CCAH26_SW03", "%65 COTTON", 850, "TAUPE", 1, 2, 3, 6],
    // ── récapitulatif : en-tête DÉCALÉ (la réf passe en colonne 2) ──
    [null, null, "FULL MCS PRODUCT REF", "COLOR\r\nCODE", "DESCR COLOR", "S", "M", "L", null, null, "TOTAL"],
    [null, null, "CCAH26_SW03", 752, "BLEU MARINE", 4, 22, 10, null, null, 36],
    [null, null, "CCAH26_SW03", 850, "TAUPE", 1, 2, 3, null, null, 6],
    [null, null, null, null, null, null, null, null, null, "TOTAL", 42],
  ];
  const buffer = bufferFromRows(rows);

  it("détecte le format packing-list", () => {
    expect(detectMcsFormat(buffer)).toBe("packing-list");
  });

  it("s'arrête au récapitulatif et ne double PAS les quantités", () => {
    const lines = parseMcsPackingList(buffer);
    const total = lines.reduce(
      (s, l) => s + Object.values(l.sizes).reduce((a, b) => a + b, 0),
      0
    );
    // Seul le détail est compté : 18 + 18 + 6 = 42 (et non 84).
    expect(total).toBe(42);
    expect(lines).toHaveLength(2);
    const marine = lines.find((l) => l.colorCode === "752")!;
    expect(marine.sizes).toEqual({ S: 4, M: 22, L: 10 });
    // Aucune ligne fantôme issue du récap (référence = un code couleur).
    expect(lines.map((l) => l.reference)).toEqual(["CCAH26_SW03", "CCAH26_SW03"]);
  });
});

describe("réception — template IMDER (en-tête « REFERENCE produit fini », tailles en colonnes)", () => {
  // Reproduit « FW26 COUNTRY IMDER PL GESTLOG.xlsx » : titre + ligne COMMANDE FOURNISSEUR
  // au-dessus, puis l'en-tête RÉEL en ligne 2 (celui qui porte les tailles S,M,L,…).
  const rows: (string | number | null)[][] = [
    ["W26 COUNTRY IMDER PACKING LIST", null, null, null, null, null, null, null, null, null, null],
    ["COMMANDE FOURNISSEUR", 100770, null, null, null, null, null, null, null, null, null],
    ["REFERENCE produit fini", "COLOR CODE", "Coloris produit fini", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "Total quantités"],
    ["CCAH25_CT02", 999, "NOIR", null, 2, 2, 2, 2, 2, 2, 12],
    ["CCAH25_CT02", 999, "NOIR", null, null, 3, 6, 3, null, null, 12], // même réf+couleur → sommé
    ["CCAH25_CT01", 213, "CHOCALAT", 1, 2, 1, 3, 2, 1, 2, 12],
  ];
  const buffer = bufferFromRows(rows);

  it("détecte le format packing-list malgré l'en-tête enfoui et le libellé français", () => {
    expect(detectMcsFormat(buffer)).toBe("packing-list");
  });

  it("lit la bonne ligne d'en-tête (tailles en colonnes) et somme les colis", () => {
    const lines = parseMcsPackingList(buffer);
    const ct02 = lines.find((l) => l.reference === "CCAH25_CT02" && l.colorCode === "999");
    const ct01 = lines.find((l) => l.reference === "CCAH25_CT01" && l.colorCode === "213");

    expect(ct02).toBeDefined();
    // row3 (M2,L2,XL2,2XL2,3XL2,4XL2) + row4 (L3,XL6,2XL3)
    expect(ct02!.sizes).toEqual({ M: 2, L: 5, XL: 8, "2XL": 5, "3XL": 2, "4XL": 2 });
    expect(ct02!.colorName).toBe("NOIR");

    expect(ct01).toBeDefined();
    expect(ct01!.sizes).toEqual({ S: 1, M: 2, L: 1, XL: 3, "2XL": 2, "3XL": 1, "4XL": 2 });

    // La colonne « Total quantités » ne doit JAMAIS être lue comme une taille.
    expect(Object.keys(ct01!.sizes)).not.toContain("TOTALQUANTITÉS");
  });
});

describe("réception — plusieurs commandes fournisseur dans UN fichier", () => {
  // Reproduit « W26 KATA LOT 4 PL GESTLOG » : deux n° de commande dans la même liste.
  const rows: (string | number | null)[][] = [
    [null, null, null, null, null, null, null],
    ["COMMANDE FOURNISEUR", "FULL MCS PRODUCT REF", "COLOR\r\nCODE", "DESCR COLOR", "S", "M", "L"],
    [100748, "AMPOMC_C013", "001", "Blanc", 4, 38, 65],
    [100748, "AMPOML_C013", "005", "Sable", 2, 19, 32],
    [100747, "RMBLOU_W002", "752", "Bleu marine", null, 2, 2],
  ];
  const buffer = bufferFromRows(rows);

  it("rattache chaque ligne à sa commande, malgré la coquille « FOURNISEUR »", () => {
    const lines = parseMcsPackingList(buffer);
    expect(lines.map((l) => l.orderNumber).sort()).toEqual(["100747", "100748", "100748"]);
  });

  it("découpe en un bloc par commande, le plus gros d'abord", () => {
    const groups = groupReceptionsByOrder(parseMcsPackingList(buffer));
    expect(groups.map((g) => [g.orderNumber, g.lines.length, g.pieces])).toEqual([
      ["100748", 2, 160],
      ["100747", 1, 4],
    ]);
  });

  it("ne FUSIONNE pas deux commandes livrant la même référence et le même coloris", () => {
    const lines = parseMcsPackingList(
      bufferFromRows([
        ["COMMANDE FOURNISSEUR", "Référence", "CODE COULEUR", "M"],
        [1, "REF_A", "001", 5],
        [2, "REF_A", "001", 3],
      ])
    );
    expect(lines).toHaveLength(2);
    expect(groupReceptionsByOrder(lines).map((g) => g.pieces).sort()).toEqual([3, 5]);
  });

  it("rend un seul bloc sans n° quand le fichier n'a pas la colonne", () => {
    const groups = groupReceptionsByOrder(
      parseMcsPackingList(
        bufferFromRows([
          ["Référence", "CODE COULEUR", "S", "M"],
          ["REF_B", "001", 1, 2],
        ])
      )
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].orderNumber).toBe("");
    expect(groups[0].pieces).toBe(3);
  });
});

describe("commande client Texas — colonnes manquantes de l'export", () => {
  // Cas réel SS27 (17/12/2026) : export refait sans « Clé Langue+Gamme », « Montant… »,
  // « Référence commande client » ni « Soldé » → 204 commandes vides sans alerte.
  const base = ["Saison", "Fiche produit fini", "Coloris produit fini", "N° commande client", "Total Q", "Q. 1", "Q. 2"];
  const tail = ["Taille début(Produit fini)", "Taille fin(Produit fini)", "Code client(Commande client)"];
  const legend = [" ", " ", " ", " ", "CAL", "S-M", "L-XL"];

  it("liste les colonnes absentes, bloquantes ou non", () => {
    const buf = bufferFromRows([[...base, ...tail], legend, ["S27", "REF1", "213-Chocolat", "111487", 6, 6, 0, 1, 1, "C1"]]);
    const r = texasClientMissingColumns(buf)!;
    expect(r.noLegend).toBe(false);
    expect(r.missing.map((c) => c.label)).toEqual([
      "Clé Langue+Gamme (Produit fini)",
      "Montant commandé net total (Commande client)",
      "Référence commande client (Commande client)",
      "Soldé (Commande client)",
    ]);
    // Format réduit : aucune n'est bloquante (tailles via la grille produit).
    expect(r.missing.filter((c) => c.blocking).length).toBe(0);
  });

  it("ne signale rien sur un export complet", () => {
    const full = [...base, "Clé Langue+Gamme(Produit fini)", ...tail, "Montant commandé net total(Commande client)",
      "Référence commande client(Commande client)", "Soldé(Commande client)"];
    const buf = bufferFromRows([full, legend, ["S27", "REF1", "213", "111487", 6, 6, 0, "FRACAL", 1, 1, "C1", 100, "PO-1", "N"]]);
    expect(texasClientMissingColumns(buf)).toEqual({ missing: [], noLegend: false });
  });

  it("repère l'absence du tableau des gammes", () => {
    const buf = bufferFromRows([[...base, ...tail], ["S27", "REF1", "213", "111487", 6, 6, 0, 1, 1, "C1"]]);
    expect(texasClientMissingColumns(buf)!.noLegend).toBe(true);
  });
});

describe("commande client Texas — format réduit : tailles via la grille produit", () => {
  const legend = [
    ["S", "M", "L", "XL", "2XL", "3XL", "4XL"],
    ["44", "46", "48", "50", "52", "54", "56", "58", "60", "62"],
    ["38", "40", "42", "44", "46", "48", "50", "52", "54"],
    ["28", "29", "30", "31", "32", "33", "34", "36", "38", "40", "42", "44", "46"],
  ];
  const q = (vals: Record<number, number>) => Array.from({ length: 16 }, (_, i) => vals[i + 1] || 0);

  it("grille produit confirmée par une gamme : lecture position par position", () => {
    expect(decodeTexasSizesByGrid(q({ 2: 3, 4: 1 }), 1, 7, legend, ["S", "M", "L", "XL", "2XL", "3XL", "4XL"])).toEqual({ M: 3, XL: 1 });
  });

  it("plage décalée (Taille début = 2)", () => {
    // Gamme VES 44…62, produit 46…62 : Q.2 = 46.
    expect(decodeTexasSizesByGrid(q({ 2: 1, 3: 2 }), 2, 10, legend, ["46", "48", "50", "52", "54", "56", "58", "60", "62"])).toEqual({ "46": 1, "48": 2 });
  });

  it("grille GestLog incomplète (sans le 46) : gamme du fichier dont les tailles commandées sont connues", () => {
    // Cas réel THSBLAZ_903/206 : Texas 2-10 (46…62), GestLog 48…62. Seule la gamme VES colle.
    expect(decodeTexasSizesByGrid(q({ 3: 2, 4: 5, 10: 1 }), 2, 10, legend, ["48", "50", "52", "54", "56", "58", "60", "62"])).toEqual({ "48": 2, "50": 5, "62": 1 });
  });

  it("ambigu ou incompatible → null (ligne signalée, rien d'inventé)", () => {
    expect(decodeTexasSizesByGrid(q({ 1: 1 }), 1, 3, legend, ["XS", "TU"])).toBeNull();
    // Quantité hors de la plage du produit.
    expect(decodeTexasSizesByGrid(q({ 9: 1 }), 1, 7, legend, ["S", "M", "L", "XL", "2XL", "3XL", "4XL"])).toBeNull();
  });

  it("le parseur expose Taille début / fin et le tableau des gammes", () => {
    const buf = bufferFromRows([
      ["Saison", "Fiche produit fini", "Coloris produit fini", "N° commande client", "Total Q", "Q. 1", "Q. 2", "Taille début(Produit fini)", "Taille fin(Produit fini)", "Code client(Commande client)"],
      [" ", " ", " ", " ", "CAL", "S-M", "L-XL"],
      ["S27", "REF1", "213-Chocolat", "111487", 6, 6, 0, 1, 2, "C1"],
    ]);
    const { lines, legend: lg } = parseTexasClientFile(buf);
    expect(lg).toEqual([["S-M", "L-XL"]]);
    expect(lines[0]).toMatchObject({ sizeStart: 1, sizeEnd: 2 });
    expect(lines[0].sizes).toBeUndefined();
  });
});
