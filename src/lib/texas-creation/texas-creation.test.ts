import { describe, expect, it } from "vitest";
import { isHistoryExport, parseTexasFile, templateDefaults } from "./referentiels";
import { checkCollectionSheet, collectionBrand, isCollectionSheet, parseCollection, seasonFromFileName } from "./collection";
import {
  compositionKey,
  deduceAll,
  deduceLine,
  firstWord,
  learn,
  parseSizeSpec,
  referenceType,
  sizePositions,
  supplierKey,
  tarifsOf,
  type TexasContext,
} from "./deduction";
import { anomalySheets, explainProblems } from "./problems";
import { buildDescriptionRows, buildProductRows, colorisSpecifique, firstLine } from "./trames";

// En-tête réduit de la trame produits Texas (ExpPFTar), dans l'ordre réel des colonnes utiles.
const TAR_HEADERS = [
  "Code saison", "Code produit", "Libellé 1", "Libellé 2", "Code marque", "Gamme de taille", "Taille début",
  "Taille fin", "Gestion du stock", "Code famille compta", "Code famille stat",
  "Code sous famille stat", "Code composition", "Code interne NCEE", "Code origine", "Poids",
  "Code fournisseur", "Tarif-Saison tarif", "Prix 1ère taille", "Prix 2ème taille", "Prix 3ème taille",
  "Prix 4ème taille", "Prix 5ème taille", "Prix 6ème taille", "Prix 7ème taille", "Prix 8ème taille",
  "Coloris spécifique (Code1-Libellé1 §§ Code2-Libellé2 §§ ...)", " ",
];
const tar = (code: string, label: string, fam: string, sfam: string, cpta: string, ncee: string, gamme: string, orig: string, poids: string, fourn: string) =>
  ["S27", code, label, " ", "000", gamme, "1", "7", "1", cpta, fam, sfam, "00002", ncee, orig, poids, fourn,
   "000-S27", "33", "33", "33", "33", "33", "33", "33", " ", "752-Bleu marine§§", null];

const TAR_ROWS = [
  TAR_HEADERS,
  tar("SMCHML_C001", "Chemise ml lin unie", "CHE", "CML", "002", "001", "HAU", "TR", "0.3", "ENTEKS"),
  tar("SMCHML_C002", "Chemise ml rayure", "CHE", "CML", "002", "001", "HAU", "TR", "0.3", "ENTEKS"),
  tar("SMCHML_C003", "Chemise ml voile", "CHE", "CML", "002", "013", "HAU", "TR", "0.3", "ENTEKS"),
  tar("SMPULL_C001", "Pull col rond", "KNI", "PUL", "028", "029", "HAU", "IT", "0.25", "ARETEX"),
  tar("SMPULL_C002", "Pull col v", "KNI", "PUL", "028", "029", "HAU", "IT", "0.25", "ARETEX"),
  // Vieille fiche : « 000 » = non renseigné, ne doit pas compter dans l'apprentissage.
  tar("SMPULL_C003", "Pull ancien", "KNI", "PUL", "028", "000", "HAU", "000", "0", "ARETEX"),
  tar("SMPULL_C004", "Pull ancien 2", "KNI", "PUL", "028", "000", "HAU", "000", "0", "ARETEX"),
];

function context(): TexasContext {
  const p = parseTexasFile("PFTarif", TAR_ROWS);
  if (!p || p.kind !== "TEMPLATE") throw new Error("trame non reconnue");
  return {
    lists: {
      COLORIS: [{ code: "752", label: "Bleu marine" }, { code: "213", label: "Chocolat" }, { code: "630", label: "Violet figue" }],
      FAMSTAT: [{ code: "CHE", label: "Chemise" }, { code: "KNI", label: "Knitwear" }, { code: "OUT", label: "Outerwear" }],
      SFAMSTAT: [{ code: "CML", label: "Chemise ML" }, { code: "PUL", label: "Pull" }, { code: "PAR", label: "Parka" }],
      FAMCPTA: [{ code: "002", label: "VENTES CHEMISES" }, { code: "028", label: "VENTES MAILLE" }, { code: "033", label: "VENTES OUTERWEAR" }],
      GTAILLE: [
        { code: "000", label: "Mono taille", sizes: ["TU"] },
        { code: "HAU", label: "Taille Haut", sizes: ["S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL"] },
        { code: "PAN", label: "Taille Pantalon", sizes: ["28", "29", "30", "31", "32", "33", "34", "36", "38", "40", "42", "44", "46"] },
      ],
      COMPOSIT: [{ code: "00007", label: "98% coton 2% élasthanne" }, { code: "00056", label: "80% laine 20% polyamide" }],
      ORIGINE: [{ code: "TR", label: "TURQUIE" }, { code: "IT", label: "ITALIE" }],
    },
    learned: learn(p.articles),
    rules: [],
    existing: { AMBAGS_P006: ["000"] },
  };
}

const SHEET = [
  [null, " Références MCS", "désignation TEXAS", "COULEURS MCS", "contexture", "TAILLES", "poids en GR", "Fournisseurs", "Description produits FR", "Description produits ANG", "prix whosale détaillant", "PVTTC détaillant", "PAHT whosale EU", "PVTTC  conseillé EU", "PAHT dollars FOB", "PAHT € FOB/CIF/DDU", "PAHT RENDU"],
  ["Knitwear", "TMPULL_W001", "Pull lambswool col rond", "Marine 752", "80% laine 20% polyamide", "S au 4XL", null, "ARETEX", "Pull en laine :\nCol rond.", "Lambswool jumper:\nCrew neck.", "36,3333", "109"],
  ["Knitwear", null, null, "Chocolat 213", null, null, null, null, null, null],
  ["Knitwear", null, null, "Violet figue", null, null, null, null, null, null],
  [null, null, null, null, null, null, null, null, null, null],
  ["Outerwear", "TMPARK_C001", "Parka armurée", "Marine 752", "?", "S au 2XL", "1200", "KATA", null, null],
  ["Accessoires", "AMBAGS_P006", "Sac weekend cuir", "Chocolat 213", null, "TU", null, null, null, null],
  ["Accessoires", "AMBAGS_P006", null, "Bleu 999", null, null, null, null, null, null],
];

describe("référentiels Texas", () => {
  it("un export rangé en saison 000 ou TDH est un historique (trame conservée)", () => {
    expect(isHistoryExport(["000", "000"])).toBe(true);
    expect(isHistoryExport(["TDH"])).toBe(true);
    expect(isHistoryExport(["S27", "S27"])).toBe(false);
    expect(isHistoryExport(["W26", "TDH"])).toBe(false);
    expect(isHistoryExport([])).toBe(false);
  });

  it("reconnaît les fichiers à leur en-tête", () => {
    expect(parseTexasFile("FamStat", [["Code famille statistique", "Libellé"], ["000", "Sans"], ["CHE", "Chemise"]]))
      .toEqual({ kind: "LIST", list: "FAMSTAT", items: [{ code: "000", label: "Sans" }, { code: "CHE", label: "Chemise" }] });
    expect(parseTexasFile("x", [["Colonne inconnue"]])).toBeNull();
  });

  it("lit les gammes de tailles dans l'ordre Texas, bornées au nombre maxi", () => {
    const r = parseTexasFile("GTaille", [
      ["Code gamme", "Code langue", "Libellé", "Nombre tailles maxi", "Libellé taille 1 à X 1", "Libellé taille 1 à X 2", "Libellé taille 1 à X 3"],
      ["CAS", "FRA", "Taille casquette", "2", "S/M", "L/XL", " "],
    ]);
    expect(r).toEqual({ kind: "LIST", list: "GTAILLE", items: [{ code: "CAS", label: "Taille casquette", sizes: ["S/M", "L/XL"] }] });
  });

  it("préfère la famille de coloris 000 et écarte les coloris bloqués", () => {
    const r = parseTexasFile("CFamCol", [
      ["Clé famille coloris PF", "Code coloris", "Libellé", "Bloqué"],
      ["W27FRA000", "752", "Marine W27", "0"],
      ["000FRA000", "752", "Bleu marine", "0"],
      ["000FRA000", "001", "Blanc", "1"],
    ]);
    expect(r).toEqual({ kind: "LIST", list: "COLORIS", items: [{ code: "752", label: "Bleu marine" }] });
  });

  it("garde comme défaut la valeur d'une colonne présente sur 90 % des lignes", () => {
    const d = templateDefaults(["A", "B"], [["1", "x"], ["1", "y"], ["1", "x"]]);
    expect(d).toEqual({ A: "1", B: " " });
  });

  it("sépare saison et code dans l'export des descriptions", () => {
    const r = parseTexasFile("ComplémentsPF", [
      ["Code Produit", "Code Langue", "Description"],
      ["S27SMACCE_C001", "ANG", "x"],
      ["S27SMACCE_C001", "FRA", "y"],
    ]);
    expect(r?.kind === "TEMPLATE" && r.articles).toEqual([{ season: "S27", code: "SMACCE_C001", label: null, fields: null }]);
  });
});

describe("Google Sheet collection", () => {
  it("regroupe les couleurs sous leur référence et s'arrête aux lignes vides", () => {
    const p = parseCollection(SHEET);
    expect(p.map((x) => x.reference)).toEqual(["TMPULL_W001", "TMPARK_C001", "AMBAGS_P006"]);
    expect(p[0].colors).toEqual(["Marine 752", "Chocolat 213", "Violet figue"]);
    expect(p[2].colors).toEqual(["Chocolat 213", "Bleu 999"]);
    expect(p[1].weightGrams).toBe(1200);
  });

  it("écarte les couleurs barrées et supprime un produit dont tout est barré", () => {
    // Cases barrées : « Chocolat 213 » du pull (ligne 2, col. 3) et la parka entière (ligne 5).
    const p = parseCollection(SHEET, new Set(["2,3", "5,1", "5,3"]));
    expect(p[0].colors).toEqual(["Marine 752", "Violet figue"]);
    expect(p[0]).toMatchObject({ struckColors: ["Chocolat 213"], removed: false });
    expect(p[1]).toMatchObject({ reference: "TMPARK_C001", colors: [], removed: true });
    expect(p[2].removed).toBe(false);
  });

  it("n'accepte que la structure de la sheet collection, MCS ou TDH", () => {
    expect(isCollectionSheet(SHEET)).toBe(true);
    expect(collectionBrand(SHEET)).toBe("MCS");

    // Même structure, marque TDH : acceptée, références TDH lues.
    const tdh = SHEET.map((r, i) =>
      i === 0 ? r.map((h) => (typeof h === "string" ? h.replace("MCS", "TDH") : h)) : i === 1 ? [r[0], "THTPULL_901", ...r.slice(2)] : r
    );
    expect(isCollectionSheet(tdh)).toBe(true);
    expect(collectionBrand(tdh)).toBe("TDH");
    expect(parseCollection(tdh)[0]).toMatchObject({ reference: "THTPULL_901", colors: ["Marine 752", "Chocolat 213", "Violet figue"] });

    // Autre structure (colonne renommée ou absente) : refusée, avec la liste de ce qui manque.
    const other = SHEET.map((r, i) =>
      i === 0 ? r.map((h) => (h === "désignation TEXAS" ? "désignation" : h === "TAILLES" ? "Tailles dispo" : h)) : r
    );
    expect(isCollectionSheet(other)).toBe(false);
    expect(parseCollection(other)).toEqual([]);
    expect(checkCollectionSheet(other)).toEqual({ brand: "MCS", missing: ["désignation TEXAS", "TAILLES"] });
    expect(checkCollectionSheet([["Marketing", "Ranking"]])).toBeNull();
  });

  it("devine la saison Texas depuis le nom du fichier", () => {
    expect(seasonFromFileName("Collection MCS HIVER 27.xlsx")).toBe("W27");
    expect(seasonFromFileName("Collection MCS ETE 28.xlsx")).toBe("S28");
    expect(seasonFromFileName("collection.xlsx")).toBe("");
  });
});

describe("outils de déduction", () => {
  it("lit le type dans la référence", () => {
    expect(referenceType("TMPTCH_C001")).toBe("PTCH");
    expect(referenceType("SMD201_C001")).toBe("D201");
    expect(referenceType("TMMANT-W001")).toBe("MANT");
    expect(referenceType("THTPTCH_101")).toBe("PTCH");
    expect(referenceType("THRCHML_901")).toBe("CHML");
    expect(referenceType("THTIMP_901")).toBe("IMP");
    expect(firstWord("Gants en maille")).toBe("gant");
  });

  it("comprend les écritures de tailles de la sheet", () => {
    const hau = ["S", "M", "L", "XL", "2XL", "3XL", "4XL"];
    expect(sizePositions(parseSizeSpec("S au 4XL")!, hau)).toEqual({ debut: 1, fin: 7 });
    expect(sizePositions(parseSizeSpec("S à  XXL")!, hau)).toEqual({ debut: 1, fin: 5 });
    expect(sizePositions(parseSizeSpec("3XLà 4XL")!, hau)).toEqual({ debut: 6, fin: 7 });
    expect(sizePositions(parseSizeSpec("38 à 54")!, ["38", "40", "42", "44", "46", "48", "50", "52", "54"])).toEqual({ debut: 1, fin: 9 });
    expect(sizePositions(parseSizeSpec("L et 3XL")!, ["L", "3XL"])).toEqual({ debut: 1, fin: 2 });
    expect(sizePositions(parseSizeSpec("S/M-L/XL-2XL/3XL")!, ["S-M", "L-XL", "2XL-3XL"])).toEqual({ debut: 1, fin: 3 });
    expect(sizePositions(parseSizeSpec("TU")!, ["TU"])).toEqual({ debut: 1, fin: 1 });
    expect(parseSizeSpec("28*16*7")).toBeNull();
  });

  it("compare les compositions quelle que soit l'écriture", () => {
    expect(compositionKey("98% coton 2% élasthanne")).toBe(compositionKey("2% EA, 98% CO"));
    expect(compositionKey("80% laine 20% polyamide")).not.toBe(compositionKey("80% polyester 20% laine"));
    expect(compositionKey("70% laine 25% polyamide 5% AF")).toBe(compositionKey("70% laine 25% polyamide 5% autres fibres"));
    expect(compositionKey("73% coton 25% lyocell 2% élasthanne")).toBe(compositionKey("73% coton 25% tencel 2% elasthanne"));
    expect(compositionKey("100% polyester recyclé")).toBe(compositionKey("100% polyester"));
    expect(compositionKey("99% CO / 1% EA")).toBe(compositionKey("99% coton 1% élasthanne"));
    expect(compositionKey("100% cuir d'agneau")).toBe(compositionKey("100% cuir d agneau"));
  });
});

describe("déduction d'une collection", () => {
  const ctx = context();
  const lines = deduceAll(parseCollection(SHEET), ctx);
  const [pull, parka, bag] = lines;

  it("déduit un type connu à partir des produits Texas", () => {
    expect(pull.fields.famStat).toMatchObject({ value: "KNI", status: "ok" });
    expect(pull.fields.sFamStat.value).toBe("PUL");
    expect(pull.fields.famCpta.value).toBe("028");
    expect(pull.fields.gamme.value).toBe("HAU");
    expect([pull.fields.tailleDebut.value, pull.fields.tailleFin.value]).toEqual(["1", "7"]);
    expect(pull.fields.composition).toMatchObject({ value: "00056", status: "ok" });
    expect(pull.fields.origine).toMatchObject({ value: "IT", status: "ok" });
    // Les deux fiches « 000 » ne font pas tomber le NCEE 029 sous les 80 %.
    expect(pull.fields.ncee).toMatchObject({ value: "029", status: "ok" });
    // Tarifs proposés : 000 (gros) et 001 (PVC) ont une colonne dans la sheet de test.
    expect(pull.prices.filter((p) => p.value)).toEqual([
      { tarif: "000", value: "36.33", status: "ok" },
      { tarif: "001", value: "109", status: "ok" },
      { tarif: "003", value: "109", status: "ok" }, // Monde = 001
    ]);
    expect(pull.colors.map((c) => [c.code, c.status])).toEqual([["752", "ok"], ["213", "ok"], ["630", "guess"]]);
  });

  it("fournisseur : retrouvé par code ou par nom dans la liste Texas, sans données bancaires", () => {
    const file = parseTexasFile("Fourniss", [
      ["Code fournisseur", "Code dossier texas2", "Raison sociale", "Code IBAN"],
      ["HEPSY", "00", "HESPY TRADING", "FR76SECRET"],
      ["TOPMONDAY", "00", "Top Monday", ""],
      ["BARON1983", "00", "Silverstone", ""],
      ["VESTINEO", "00", "SAS FGTALA VESTINEO", ""],
    ]);
    expect(JSON.stringify(file)).not.toContain("SECRET");
    if (file?.kind !== "LIST") throw new Error();
    const p = parseCollection(SHEET)[0];
    const c = { ...ctx, lists: { ...ctx.lists, FOURNISS: file.items } };
    const s = (supplier: string) => { const f = deduceLine({ ...p, supplier }, c).fields.fournisseur; return [f.value, f.status]; };
    expect([s("Hespy"), s("TOP MONDAY"), s("Baron 1983"), s("Vestinéo"), s("Inconnu")]).toEqual([
      ["HEPSY", "guess"], ["TOPMONDAY", "ok"], ["BARON1983", "ok"], ["VESTINEO", "ok"], ["INCONNU", "guess"],
    ]);
  });

  it("003 Monde = 001 : réglage enregistré sans 003, et prix 001 saisi à la main", () => {
    const p = parseCollection(SHEET)[0];
    const saved = { ...ctx, rules: [...ctx.rules, { kind: "TARIFS", key: "config", value: { "000": "prix whosale detaillant", "001": "pvttc detaillant", ACH: "paht rendu" } }] };
    expect(Object.keys(tarifsOf(saved))).toEqual(["000", "001", "003", "ACH"]);
    const monde = (o: Record<string, string>) => deduceLine(p, saved, { prices: o }).prices.find((x) => x.tarif === "003")?.value;
    expect([monde({}), monde({ "001": "99" }), monde({ "001": "99", "003": "95" })]).toEqual(["109", "99", "95"]);
  });

  it("prend le prix d'achat en dollars FOB, sinon en € FOB/CIF/DDU, sinon rendu", () => {
    const p = parseCollection(SHEET)[0];
    const ach = (values: Record<string, string>) =>
      deduceLine({ ...p, values: { ...p.values, ...values } }, ctx).prices.find((x) => x.tarif === "ACH");
    expect(ach({ "paht dollars fob": "12,5", "paht € fob/cif/ddu": "11" })).toEqual({ tarif: "ACH", value: "12.5", status: "ok" });
    expect(ach({ "paht dollars fob": "", "paht € fob/cif/ddu": "11" })).toMatchObject({ value: "11", status: "ok" });
    expect(ach({ "paht dollars fob": "", "paht € fob/cif/ddu": "", "paht rendu": "14" })).toMatchObject({ value: "14", status: "ok" });
    expect(ach({})).toMatchObject({ value: "", status: "guess" });
    // Un réglage enregistré avec l'ancienne valeur proposée suit la nouvelle.
    const saved = { ...ctx, rules: [...ctx.rules, { kind: "TARIFS", key: "config", value: { "000": "prix whosale detaillant", ACH: "paht dollars fob || paht € fob/cif/ddu" } }] };
    expect(deduceLine({ ...p, values: { ...p.values, "paht dollars fob": "", "paht € fob/cif/ddu": "", "paht rendu": "14" } }, saved).prices.find((x) => x.tarif === "ACH")).toMatchObject({ value: "14" });
  });

  it("devine un type inconnu sans le valider ; composition manquante non bloquante", () => {
    expect(parka.fields.sFamStat).toMatchObject({ value: "PAR", status: "guess" });
    expect(parka.fields.famStat).toMatchObject({ value: "OUT", status: "guess" });
    expect(parka.fields.composition.status).toBe("missing");
    expect(parka.fields.poids.value).toBe("1.2");
    // Bloquée par la famille compta ; une fois saisie, il ne reste que composition, NCEE et
    // origine en rouge : ils ne bloquent pas la ligne.
    expect(parka.status).toBe("missing");
    const fixed = deduceAll(parseCollection(SHEET), ctx, { [parka.key]: { famCpta: "033", descriptionFr: "Parka" } })[1];
    expect(["ncee", "composition", "origine"].map((k) => fixed.fields[k as "ncee"].status)).toEqual(["missing", "missing", "missing"]);
    expect(fixed.status).toBe("guess");
    // Fournisseur vide : non bloquant non plus. Description FR vide : bloquant.
    const noSupplier = deduceAll([{ ...parseCollection(SHEET)[1], supplier: "" }], ctx, { [parka.key]: { famCpta: "033", descriptionFr: "Parka" } })[0];
    expect([noSupplier.fields.fournisseur.status, noSupplier.status]).toEqual(["missing", "guess"]);
    const noFr = deduceAll(parseCollection(SHEET), ctx, { [parka.key]: { famCpta: "033", descriptionFr: "" } })[1];
    expect(noFr.status).toBe("missing");
    expect(explainProblems([noFr]).find((g) => g.id === "sansFrancais")?.level).toBe("missing");
    // Un champ bloquant (référence incomplète) bloque toujours.
    expect(deduceLine({ ...parseCollection(SHEET)[0], reference: "TMP?" }, ctx).status).toBe("missing");
  });

  it("récapitulatif « À corriger » : chaque case rouge rangée et expliquée", () => {
    const groups = explainProblems(lines);
    const byId = Object.fromEntries(groups.map((g) => [g.id, g.refs.map((r) => r.reference)]));
    // Parka : composition « ? » ; sac : composition vide et couleur « 999 » inconnue de Texas.
    expect(byId.compoSheet).toEqual(["TMPARK_C001", "AMBAGS_P006"]);
    expect(byId.couleurInconnue).toEqual(["AMBAGS_P006"]);
    expect(byId.autre).toBeUndefined();
    // Chaque groupe a son explication et sa marche à suivre.
    for (const g of groups) expect(g.why && g.todo).toBeTruthy();
    // Les rouges passent avant les cases orange et les simples informations.
    const levels = groups.map((g) => g.level);
    expect(levels.lastIndexOf("missing")).toBeLessThan(Math.max(levels.indexOf("guess"), levels.indexOf("info"), levels.length));
  });

  it("exporte les anomalies : une ligne par produit et une par anomalie", () => {
    const [summary, detail] = anomalySheets(lines, explainProblems(lines));
    expect(summary.rows[0]).toEqual(["Référence", "Libellé", "Fournisseur", "Ligne de la sheet", "Génération", "Anomalies"]);
    const bagRow = summary.rows.find((r) => r[0] === "AMBAGS_P006")!;
    expect(bagRow[4]).toBe("Bloquée");
    expect(bagRow[5]).toContain("Code couleur inconnu de Texas (");
    expect(detail.rows.filter((r) => r[0] === "AMBAGS_P006").map((r) => r[3])).toContain("Bloquant");
    expect(detail.rows.every((r) => r.length === 8)).toBe(true);
    expect(detail.rows.some((r) => r[4] === "Valeurs devinées, à relire")).toBe(false);
  });

  it("propose la correspondance à ajouter, puis l'applique (saisie à la main)", () => {
    const base = parseCollection(SHEET)[0];
    const tie = { ...base, reference: "THTCRAV_901", designation: "Cravate soie", supplier: "BARON1983" };
    const before = deduceLine(tie, ctx);
    expect(before.fields.ncee.status).toBe("missing");
    expect(before.fields.origine.status).toBe("missing");
    const g = Object.fromEntries(explainProblems([before]).map((x) => [x.id, x]));
    expect(g.ncee).toMatchObject({ fix: "TYPE", refs: [{ fixKeys: ["CRAV"] }] });
    expect(g.origine).toMatchObject({ fix: "FOURNISSEUR", refs: [{ fixKeys: ["BARON1983"] }] });
    expect([g.ncee.level, g.origine.level]).toEqual(["soft", "soft"]);
    // Non bloquant : familles et poids connus, la ligne se génère, NCEE et origine sortent vides.
    const soft = deduceLine({ ...tie, weightGrams: 80 }, { ...ctx, rules: [{ kind: "TYPE", key: "CRAV", value: { famStat: "KNI", sFamStat: "PUL", famCpta: "028" } }] });
    expect(soft.status).not.toBe("missing");
    const tpl2 = parseTexasFile("PFTarif", TAR_ROWS);
    if (!tpl2 || tpl2.kind !== "TEMPLATE") throw new Error();
    const out = buildProductRows([soft], tpl2, "W27", "000");
    const row = Object.fromEntries(out[0].map((h, i) => [h, out[1][i]]));
    expect([row["Code interne NCEE"], row["Code origine"]].map((v) => v.trim())).toEqual(["", ""]);

    // Ce qu'enregistre la fenêtre « Ajouter une correspondance ».
    const after = deduceLine(tie, {
      ...ctx,
      rules: [
        { kind: "TYPE", key: "CRAV", value: { famStat: "KNI", sFamStat: "PUL", famCpta: "028", ncee: "065" } },
        { kind: "FOURNISSEUR", key: supplierKey("Baron 1983"), value: { origine: "IT" } },
      ],
    });
    expect(after.fields.ncee).toMatchObject({ value: "065", status: "ok" });
    expect(after.fields.origine).toMatchObject({ value: "IT", status: "ok" });
  });

  it("signale un produit déjà dans Texas et une couleur inconnue", () => {
    expect(bag.existsIn).toEqual(["000"]);
    expect(bag.colors[1]).toMatchObject({ code: "999", status: "missing" });
  });

  it("applique les règles mémorisées et les saisies à la main", () => {
    const withRules: TexasContext = {
      ...ctx,
      rules: [
        { kind: "TYPE", key: "PARK", value: { famStat: "OUT", famCpta: "033", ncee: "020" } },
        { kind: "COMPOSITION", key: compositionKey("?"), value: { code: "00056" } },
      ],
    };
    const [, p] = deduceAll(parseCollection(SHEET), withRules, {
      [`${parka.source.row}:TMPARK_C001`]: { composition: "00007" },
    });
    expect(p.fields.famStat).toMatchObject({ value: "OUT", status: "ok" });
    expect(p.fields.famCpta).toMatchObject({ value: "033", status: "ok" });
    expect(p.fields.composition).toMatchObject({ value: "00007", status: "ok" });
  });

  it("prend le prix et les descriptions saisis à la main", () => {
    const [p] = deduceAll(parseCollection(SHEET), ctx, {
      [`${pull.source.row}:TMPULL_W001`]: { prices: { "000": "40,5" }, descriptionFr: "Pull doux" },
    });
    expect(p.prices[0]).toMatchObject({ tarif: "000", value: "40.5" });
    expect(p.descriptionFr).toBe("Pull doux");
  });

  it("compte les espaces dans les 40 caractères du libellé", () => {
    const long = "Pull col rond en laine et cachemire doux"; // 40 caractères avec les espaces
    const key = `${pull.source.row}:TMPULL_W001`;
    expect(deduceAll(parseCollection(SHEET), ctx, { [key]: { libelle: long } })[0].fields.libelle.status).toBe("ok");
    expect(deduceAll(parseCollection(SHEET), ctx, { [key]: { libelle: `${long} !` } })[0].fields.libelle.status).toBe("missing");
  });

  it("rejette un code absent de la liste Texas", () => {
    const [p] = deduceAll(parseCollection(SHEET), ctx, { [`${pull.source.row}:TMPULL_W001`]: { famStat: "ZZZ" } });
    expect(p.fields.famStat.status).toBe("missing");
  });
});

describe("même produit sur plusieurs lignes", () => {
  const ctx = context();
  const tpl = parseTexasFile("PFTarif", TAR_ROWS);
  if (!tpl || tpl.kind !== "TEMPLATE") throw new Error();
  const row = (ref: string | null, color: string, sizes: string | null, eur: string | null, desig: string | null = null) =>
    ["Knitwear", ref, desig, color, desig && "80% laine 20% polyamide", sizes, null, desig && "ARETEX", desig && "Pull.", null, "36", "109", null, null, null, eur, null];
  const sheet = (...rows: unknown[][]) => [SHEET[0], ...rows];
  const ach = (l: { prices: { tarif: string }[] }) => l.prices.find((x) => x.tarif === "ACH") as Record<string, unknown>;

  it("deux lignes qui se suivent : un produit, un prix d'achat par taille", () => {
    const ps = parseCollection(sheet(row("TMPULL_W001", "Marine 752", "S au XL", "20", "Pull col rond"), row("TMPULL_W001", "Marine 752", "2XL au 4XL", "23")));
    expect(ps).toHaveLength(1);
    expect(ps[0].sizeRows.map((r) => r.sizes)).toEqual(["S au XL", "2XL au 4XL"]);
    const [l] = deduceAll(ps, ctx);
    expect([l.fields.gamme.value, l.fields.tailleDebut.value, l.fields.tailleFin.value]).toEqual(["HAU", "1", "7"]);
    expect(ach(l)).toMatchObject({ status: "ok", split: "S–XL 20 · 2XL–4XL 23" });
    // Même prix de vente sur les deux lignes : un seul prix, comme d'habitude.
    expect(l.prices.find((x) => x.tarif === "000")).toEqual({ tarif: "000", value: "36", status: "ok" });
    expect(explainProblems([l]).map((g) => g.id)).toContain("prixParTaille");
    const rows = buildProductRows([l], tpl, "W27", "000");
    const iTarif = TAR_HEADERS.indexOf("Tarif-Saison tarif");
    const achRow = rows.find((r) => r[iTarif] === "ACH-W27")!;
    const prix = (n: number) => achRow[TAR_HEADERS.indexOf(`Prix ${n}${n === 1 ? "ère" : "ème"} taille`)];
    expect([1, 4, 5, 7].map(prix)).toEqual(["20", "20", "23", "23"]);
  });

  it("ligne d'exception sans référence ni couleur (« 3XLà 4XL ») : son prix l'emporte sur ses tailles", () => {
    const ps = parseCollection(sheet(row("TMCUIR_P006", "Marron foncé 250", "S au 4XL", "82,79", "Veste nubuck vintage"), row(null, "", "3XLà 4XL", "84,87")));
    expect(ps).toHaveLength(1);
    const [l] = deduceAll(ps, ctx);
    expect([l.fields.tailleDebut.value, l.fields.tailleFin.value]).toEqual(["1", "7"]);
    expect(ach(l)).toMatchObject({ status: "ok", split: "S–2XL 82.79 · 3XL–4XL 84.87" });
    expect(l.prices.find((x) => x.tarif === "000")).toEqual({ tarif: "000", value: "36", status: "ok" });
  });

  it("deux lignes aux mêmes tailles et aux prix différents : bloque et l'explique", () => {
    const ps = parseCollection(sheet(row("TMPULL_W001", "Marine 752", "S au 4XL", "72", "Pull col rond"), row("TMPULL_W001", "Marine 752", "S au 4XL", "87,78")));
    const [l] = deduceAll(ps, ctx);
    expect(ach(l).status).toBe("missing");
    expect(l.status).toBe("missing");
    expect(explainProblems([l]).find((g) => g.id === "prixTailles")?.refs[0].detail).toContain("S : 72 (ligne 2) et 87.78 (ligne 3)");
  });

  it("ignore les tailles d'une ligne dont la couleur est barrée, et une ligne sans tailles", () => {
    const ps = parseCollection(
      sheet(row("TMPULL_W001", "Marine 752", "S au 4XL", "20", "Pull col rond"), row(null, "Noir 900", "2XL au 4XL", "99"), row(null, "Chocolat 213", null, "0")),
      new Set(["2,3"])
    );
    expect(ps[0].sizeRows).toHaveLength(1);
    expect(ach(deduceAll(ps, ctx)[0])).toMatchObject({ value: "20", status: "ok" });
    expect(ach(deduceAll(ps, ctx)[0]).split).toBeUndefined();
  });

  it("référence répétée plus bas (lignes qui ne se suivent pas) : garde la 1re non barrée", () => {
    const rows = sheet(
      row("TMPULL_W001", "Marine 752", "S au 4XL", "72", "Pull ancien"),
      row("TMPARK_C001", "Marine 752", "S au 2XL", "50", "Parka"),
      row("TMPULL_W001", "Marine 752", "S au 2XL", "87", "Pull nouveau")
    );
    const ps = parseCollection(rows);
    expect(ps.map((p) => [p.reference, p.designation, p.ignoredRows])).toEqual([
      ["TMPULL_W001", "Pull ancien", [4]],
      ["TMPARK_C001", "Parka", []],
    ]);
    const lines = deduceAll(ps, ctx);
    expect(lines[0].fields.code.status).not.toBe("missing");
    expect(explainProblems(lines).find((g) => g.id === "refRepetee")?.refs[0].detail).toBe("ligne ignorée : 4 (reprise : ligne 2)");
    // 1re occurrence entièrement barrée : c'est la suivante qui est reprise.
    const struck = parseCollection(rows, new Set(["1,3"]));
    expect(struck.map((p) => [p.reference, p.designation, p.ignoredRows])).toEqual([
      ["TMPARK_C001", "Parka", []],
      ["TMPULL_W001", "Pull nouveau", [2]],
    ]);
  });
});

describe("génération des trames", () => {
  const ctx = context();
  const tpl = parseTexasFile("PFTarif", TAR_ROWS);
  if (!tpl || tpl.kind !== "TEMPLATE") throw new Error();
  const [pull] = deduceAll(parseCollection(SHEET), ctx);

  it("remplit la trame produits dans l'ordre exact des colonnes Texas", () => {
    const rows = buildProductRows([pull], tpl, "W27", "000");
    expect(rows[0]).toEqual(TAR_HEADERS);
    const r = Object.fromEntries(TAR_HEADERS.map((h, i) => [h, rows[1][i]]));
    expect(r["Code saison"]).toBe("W27");
    expect(r["Code produit"]).toBe("TMPULL_W001");
    expect(r["Libellé 2"]).toBe("W27"); // code saison
    expect(r["Code famille stat"]).toBe("KNI");
    expect(r["Gestion du stock"]).toBe("1"); // constante de l'export
    expect(r["Code composition"]).toBe("00056");
    expect(colorisSpecifique(pull)).toBe("752-Bleu marine§§213-Chocolat§§630-Violet figue§§");
    expect(r["Tarif-Saison tarif"]).toBe("000-W27");
    expect([1, 2, 7, 8].map((n) => r[`Prix ${n}${n === 1 ? "ère" : "ème"} taille`])).toEqual(["36.33", "36.33", "36.33", " "]);
  });

  it("répète le produit une fois par tarif, sans ligne de tarif quand il n'y a pas de prix", () => {
    const withTarifs: TexasContext = {
      ...ctx,
      rules: [{ kind: "TARIFS", key: "config", value: { "000": "prix whosale detaillant", "001": "pvttc detaillant" } }],
    };
    const [p, parka] = deduceAll(parseCollection(SHEET), withTarifs);
    const rows = buildProductRows([p, parka], tpl, "W27", "000");
    const iTarif = TAR_HEADERS.indexOf("Tarif-Saison tarif");
    const iCode = TAR_HEADERS.indexOf("Code produit");
    expect(rows.slice(1).map((r) => [r[iCode], r[iTarif]])).toEqual([
      ["TMPULL_W001", "000-W27"],
      ["TMPULL_W001", "001-W27"],
      ["TMPULL_W001", "003-W27"],
      ["TMPARK_C001", " "],
    ]);
    expect(parka.prices.every((x) => x.status === "guess")).toBe(true);
  });

  it("écrit deux lignes de description par produit, anglais puis français", () => {
    const t = { sheetName: "ComplémentsPF", headers: ["Code Produit", "Code Langue", "Description", "Libelle langue", "Libelle langue2"], defaults: {} };
    // TDH : saison « TDH », collection W27 en libellé 2 et tarif « 000-TDH ».
    const tdh = buildProductRows([pull], tpl, "TDH", "W27", "W27");
    const h = tdh[0];
    expect([tdh[1][h.indexOf("Code saison")], tdh[1][h.indexOf("Libellé 2")], tdh[1][h.indexOf("Code marque")], tdh[1][h.indexOf("Tarif-Saison tarif")]]).toEqual(["TDH", "W27", "W27", "000-TDH"]);
    const tdhDesc = buildDescriptionRows([pull], t, "TDH", "W27");
    expect(tdhDesc[1][tdhDesc[0].indexOf("Code Produit")]).toBe("TDHTMPULL_W001");
    expect(tdhDesc[1][tdhDesc[0].indexOf("Libelle langue2")]).toBe("W27");
    const rows = buildDescriptionRows([pull], t, "W27");
    expect(rows.slice(1)).toEqual([
      ["W27TMPULL_W001", "ANG", '"Lambswool jumper:\nCrew neck."', "Lambswool jumper", "W27"],
      ["W27TMPULL_W001", "FRA", '"Pull en laine :\nCol rond."', " ", " "],
    ]);
    expect(firstLine("\n Titre :\nsuite")).toBe("Titre");
    expect(firstLine("Plain gabardine tapered chino trousers.\nMore")).toBe("Plain gabardine tapered chino trousers");
    expect(firstLine("Lambswool 1/2-zip jumper, men's (gauge 7)!")).toBe("Lambswool 1/2-zip jumper men's gauge 7");
  });
});
