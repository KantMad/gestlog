import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { fillRepartitionWorkbook, repartFileName } from "@/lib/repartition-xlsx";
import { handleApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import {
  parseLegend,
  extractDataRows,
  pickGrid,
  buildRepartition,
  summarizeClients,
  filterByClients,
  normalizeSize,
  type Legend,
} from "@/lib/repartition";

// POST — Génère le fichier « répartition magasin » : importe un export commande
// client (Texas « StatGen » ou TIO, même disposition, mono-onglet) et renvoie un classeur avec UN ONGLET PAR FOURNISSEUR.
// Réponse JSON { report, fileBase64 } pour afficher un récap avant téléchargement.
//
// Champs facultatifs (carte Exports « Récap fournisseurs ») :
//  - mode=clients : ne génère rien, renvoie les BOUTIQUES du fichier (code, ville, volume)
//    et lesquelles sont « Country Classic » = ont une commande sur un catalogue dont le nom
//    contient « country » pour la saison `seasonId` (toutes saisons si absente ou vide) ;
//  - clients : JSON des codes boutique à garder (toutes leurs lignes, produits partagés
//    compris) ;
//  - format=zip + season : un fichier par fournisseur dans un zip.
export async function POST(request: NextRequest) {
  try {
    const form = await request.formData();
    const file = form.get("file") as File | null;
    if (!file) return NextResponse.json({ error: "Aucun fichier fourni." }, { status: 400 });

    const buffer = await file.arrayBuffer();
    const wb = XLSX.read(buffer, { type: "array" });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    if (!sheet) return NextResponse.json({ error: "Fichier illisible (aucun onglet)." }, { status: 400 });
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: "" });

    const legend = parseLegend(aoa);
    let dataRows = extractDataRows(aoa);
    if (dataRows.length === 0) {
      return NextResponse.json(
        { error: "Aucune ligne de commande détectée (référence + fournisseur)." },
        { status: 400 }
      );
    }

    // Ville : l'export Texas (StatGen) n'a pas de colonne Ville → on la prend dans la
    // fiche client GestLog (adresse de livraison).
    const noCity = [...new Set(dataRows.filter((d) => !d.ville && d.client).map((d) => d.client))];
    if (noCity.length) {
      const clients = await prisma.client.findMany({
        where: { code: { in: noCity } },
        select: { code: true, deliveryCity: true },
      });
      const cityByCode = new Map(clients.map((c) => [c.code, (c.deliveryCity || "").trim().toUpperCase()]));
      for (const d of dataRows) if (!d.ville) d.ville = cityByCode.get(d.client) || "";
    }

    if (form.get("mode") === "clients") {
      const list = summarizeClients(dataRows);
      const seasonId = String(form.get("seasonId") ?? "").trim();
      const countryOrders = await prisma.clientOrder.findMany({
        where: {
          client: { code: { in: list.map((c) => c.code) } },
          catalog: { name: { contains: "country", mode: "insensitive" } },
          ...(seasonId ? { seasonId } : {}),
        },
        select: { client: { select: { code: true } } },
      });
      const country = new Set(countryOrders.map((o) => o.client.code));
      return NextResponse.json({
        clients: list.map((c) => ({ ...c, country: country.has(c.code) })),
      });
    }

    const rawClients = form.get("clients");
    if (typeof rawClients === "string" && rawClients) {
      let codes: unknown;
      try {
        codes = JSON.parse(rawClients);
      } catch {
        codes = null;
      }
      if (!Array.isArray(codes)) {
        return NextResponse.json({ error: "Liste de boutiques invalide." }, { status: 400 });
      }
      dataRows = filterByClients(dataRows, codes.map(String));
      if (dataRows.length === 0) {
        return NextResponse.json({ error: "Aucune boutique sélectionnée." }, { status: 400 });
      }
    }

    // sizeScale par référence (la plus longue = grille la plus complète) depuis le catalogue
    const refs = [...new Set(dataRows.map((d) => d.reference))];
    const products = await prisma.product.findMany({
      where: { reference: { in: refs } },
      select: { reference: true, sizeScale: true },
    });
    const scaleByRef = new Map<string, string>();
    for (const p of products) {
      const prev = scaleByRef.get(p.reference);
      if (!prev || (p.sizeScale?.length || 0) > prev.length) scaleByRef.set(p.reference, p.sizeScale || "");
    }

    // grille (libellés ordonnés) par référence : grille légende = plus petit sur-ensemble
    // des tailles du catalogue ; à défaut, repli sur la position Q max utilisée.
    const maxQByRef = new Map<string, number>();
    for (const d of dataRows) {
      let m = 0;
      d.q.forEach((v, i) => { if (v > 0) m = Math.max(m, i + 1); });
      maxQByRef.set(d.reference, Math.max(maxQByRef.get(d.reference) || 0, m));
    }
    const legendByLen = (n: number): string[] | null => {
      const cands = Object.values(legend).filter((l) => l.length >= n).sort((a, b) => a.length - b.length);
      return cands[0] || null;
    };
    const gridByRef: Record<string, string[]> = {};
    const missingRefs: string[] = [];
    for (const ref of refs) {
      const scale = scaleByRef.get(ref);
      if (scale) {
        const sizes = scale.split(",").map((s) => normalizeSize(s)).filter(Boolean);
        gridByRef[ref] = pickGrid(sizes, legend) || sizes;
      } else {
        // référence absente du catalogue → repli sur une grille légende par longueur
        missingRefs.push(ref);
        const n = maxQByRef.get(ref) || 1;
        gridByRef[ref] =
          legendByLen(n) || Array.from({ length: n }, (_, i) => `T${i + 1}`);
      }
    }

    const result = buildRepartition(dataRows, gridByRef);

    // écriture du classeur (un onglet par fournisseur)
    const baseName = (file.name || "commande").replace(/\.[^.]+$/, "");

    // format=zip (carte Exports) : UN FICHIER PAR FOURNISSEUR dans un zip, nommé
    // « Aretex repart mag W26.xlsx ». Sinon : un classeur, un onglet par fournisseur.
    const asZip = form.get("format") === "zip";
    const season = String(form.get("season") ?? "").trim();
    let outBuf: Buffer;
    let fileName: string;
    if (asZip) {
      const zip = new JSZip();
      const used = new Set<string>();
      for (const s of result.sheets) {
        const one = new ExcelJS.Workbook();
        fillRepartitionWorkbook(one, [s]);
        let name = repartFileName(s.supplier, season);
        for (let k = 2; used.has(name.toLowerCase()); k++) name = repartFileName(`${s.supplier} ${k}`, season);
        used.add(name.toLowerCase());
        zip.file(name, Buffer.from(await one.xlsx.writeBuffer()));
      }
      outBuf = await zip.generateAsync({ type: "nodebuffer" });
      fileName = `repart mag${season ? " " + season : ""}.zip`;
    } else {
      const outWb = new ExcelJS.Workbook();
      fillRepartitionWorkbook(outWb, result.sheets);
      outBuf = Buffer.from(await outWb.xlsx.writeBuffer());
      fileName = `${baseName} - repartition.xlsx`;
    }

    return NextResponse.json({
      report: result.report,
      totalLines: result.totalLines,
      totalDropped: result.totalDropped,
      suppliers: result.sheets.length,
      legend: Object.fromEntries(Object.entries(legend).map(([k, v]) => [k, v.join("/")])),
      missingRefs,
      fileName,
      fileBase64: outBuf.toString("base64"),
    });
  } catch (e) {
    return handleApiError(e, "api/repartition");
  }
}
