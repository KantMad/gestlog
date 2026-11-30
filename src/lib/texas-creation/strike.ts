// Cases BARRÉES d'une feuille Excel (export de la Google Sheet collection).
//
// Dans la sheet collection, une couleur barrée = variante abandonnée : elle ne doit pas
// partir dans Texas. SheetJS (édition gratuite) lit les polices (`Styles.Fonts[].strike`)
// mais n'indique pas sur la cellule quelle police elle utilise : on relit donc le XML de
// la feuille (`<c r="E65" s="12">`) et on suit style → police → barré.
//
// Le classeur doit être lu avec `{ cellStyles: true, bookFiles: true }`.

import * as XLSX from "xlsx";

interface ZipFile {
  content?: unknown;
}

function fileText(wb: XLSX.WorkBook, path: string): string {
  const files = (wb as unknown as { files?: Record<string, ZipFile> }).files ?? {};
  const f = files[path] ?? files[`/${path}`];
  const c = f?.content;
  if (typeof c === "string") return c;
  if (c instanceof Uint8Array) return new TextDecoder().decode(c);
  if (Array.isArray(c)) return new TextDecoder().decode(Uint8Array.from(c as number[]));
  return "";
}

function attr(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
}

const decodeXml = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** Chemin (dans le zip) du XML de la feuille `sheetName`. */
function sheetPath(wb: XLSX.WorkBook, sheetName: string): string | null {
  const rels: Record<string, string> = {};
  for (const m of fileText(wb, "xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], "Id");
    const target = attr(m[0], "Target");
    if (id && target) rels[id] = target;
  }
  for (const m of fileText(wb, "xl/workbook.xml").matchAll(/<sheet\b[^>]*>/g)) {
    if (decodeXml(attr(m[0], "name") ?? "") !== sheetName) continue;
    const target = rels[attr(m[0], "r:id") ?? ""];
    if (!target) return null;
    return target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  }
  return null;
}

/**
 * Cases barrées de la feuille, en coordonnées des lignes de `sheet_to_json({ header: 1 })` :
 * `"ligne,colonne"` (0 = première ligne / colonne de la plage de la feuille).
 * Vide si le classeur n'a pas été lu avec les styles ou si rien n'est barré.
 */
export function struckCells(wb: XLSX.WorkBook, sheetName: string): Set<string> {
  const out = new Set<string>();
  const styles = (wb as unknown as { Styles?: { Fonts?: { strike?: unknown }[]; CellXf?: { fontId?: number }[] } })
    .Styles;
  const fonts = styles?.Fonts ?? [];
  const xfs = styles?.CellXf ?? [];
  const strikeXf = new Set(xfs.map((x, i) => (fonts[x.fontId ?? -1]?.strike ? i : -1)).filter((i) => i >= 0));
  if (!strikeXf.size) return out;

  const path = sheetPath(wb, sheetName);
  const ws = wb.Sheets[sheetName];
  if (!path || !ws?.["!ref"]) return out;
  const start = XLSX.utils.decode_range(ws["!ref"]).s;

  for (const m of fileText(wb, path).matchAll(/<c\b[^>]*>/g)) {
    const s = attr(m[0], "s");
    const r = attr(m[0], "r");
    if (!s || !r || !strikeXf.has(Number(s))) continue;
    const a = XLSX.utils.decode_cell(r);
    out.add(`${a.r - start.r},${a.c - start.c}`);
  }
  return out;
}
