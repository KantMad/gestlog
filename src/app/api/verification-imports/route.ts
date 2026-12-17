import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { parseSizeQuantities } from "@/lib/utils";
import { parseTexasClientOrders, parseMcsStatgen, detectMcsFormat } from "@/lib/import/mcs-format";
import { loadColorEquivalences } from "@/lib/import/color-equivalence";
import { compareImport, type FileLine, type DbLine } from "@/lib/verification-imports/compare";

// Écran « Vérification imports Texas » : montre ce que GestLog contient après un import
// de commandes clients Texas (source=TEXAS) ou de commandes fournisseurs, et compare
// un fichier Texas à ce contenu. 100 % LECTURE : rien n'est écrit en base (pas même la
// bascule de code couleur que fait l'import — on la simule).

type Kind = "client" | "supplier";
const kindOf = (v: string | null): Kind => (v === "supplier" ? "supplier" : "client");
const LOG_TYPE: Record<Kind, string> = { client: "CLIENT_ORDER_TEXAS", supplier: "SUPPLIER_ORDER" };

// GET ?seasonId=&kind=client|supplier            → imports + commandes (résumé)
// GET ?seasonId=&kind=…&orderId=                 → lignes d'une commande
export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const seasonId = sp.get("seasonId");
    const kind = kindOf(sp.get("kind"));
    const orderId = sp.get("orderId");
    if (!seasonId) return NextResponse.json({ error: "seasonId requis" }, { status: 400 });

    if (orderId) return NextResponse.json({ data: await orderLines(kind, orderId) });

    const logs = await prisma.importLog.findMany({
      where: { seasonId, importType: LOG_TYPE[kind] },
      orderBy: { importedAt: "desc" },
      take: 60,
    });
    const imports = logs.map((l) => ({
      id: l.id,
      fileName: l.fileName,
      importedAt: l.importedAt,
      rowCount: l.rowCount,
      errors: l.errors ? (JSON.parse(l.errors) as string[]) : [],
    }));
    const fileByLog = new Map(logs.map((l) => [l.id, { fileName: l.fileName, importedAt: l.importedAt }]));

    if (kind === "client") {
      const orders = await prisma.clientOrder.findMany({
        where: { seasonId, source: "TEXAS" },
        select: {
          id: true, orderNumber: true, tioOrderNumber: true, status: true, totalAmount: true,
          importLogId: true, updatedAt: true,
          client: { select: { code: true, name: true } },
        },
        orderBy: { orderNumber: "asc" },
      });
      const sums = await prisma.clientOrderLine.groupBy({
        by: ["clientOrderId"],
        where: { clientOrderId: { in: orders.map((o) => o.id) } },
        _sum: { totalQuantity: true, cancelledTotal: true },
        _count: true,
      });
      const sumBy = new Map(sums.map((s) => [s.clientOrderId, s]));
      return NextResponse.json({
        data: {
          imports,
          orders: orders.map((o) => {
            const s = sumBy.get(o.id);
            return {
              id: o.id,
              orderNumber: o.orderNumber,
              partyCode: o.client.code,
              partyName: o.client.name !== o.client.code ? o.client.name : "",
              tioOrderNumber: o.tioOrderNumber,
              status: o.status,
              amount: o.totalAmount,
              lines: s?._count ?? 0,
              pieces: s?._sum.totalQuantity ?? 0,
              cancelled: s?._sum.cancelledTotal ?? 0,
              importLogId: o.importLogId,
              importFile: o.importLogId ? fileByLog.get(o.importLogId)?.fileName ?? null : null,
              updatedAt: o.updatedAt,
            };
          }),
        },
      });
    }

    const orders = await prisma.supplierOrder.findMany({
      where: { seasonId },
      select: {
        id: true, orderNumber: true, status: true, tioSeason: true, importLogId: true, updatedAt: true,
        supplier: { select: { code: true, name: true } },
      },
      orderBy: { orderNumber: "asc" },
    });
    const sums = await prisma.supplierOrderLine.groupBy({
      by: ["supplierOrderId"],
      where: { supplierOrderId: { in: orders.map((o) => o.id) } },
      _sum: { totalQuantity: true },
      _count: true,
    });
    const sumBy = new Map(sums.map((s) => [s.supplierOrderId, s]));
    return NextResponse.json({
      data: {
        imports,
        orders: orders.map((o) => {
          const s = sumBy.get(o.id);
          return {
            id: o.id,
            orderNumber: o.orderNumber,
            partyCode: o.supplier.code,
            partyName: o.supplier.name !== o.supplier.code ? o.supplier.name : "",
            tioOrderNumber: o.tioSeason, // affiché comme « saison fichier »
            status: o.status,
            amount: null,
            lines: s?._count ?? 0,
            pieces: s?._sum.totalQuantity ?? 0,
            cancelled: 0,
            importLogId: o.importLogId,
            importFile: o.importLogId ? fileByLog.get(o.importLogId)?.fileName ?? null : null,
            updatedAt: o.updatedAt,
          };
        }),
      },
    });
  } catch (e) {
    return handleApiError(e, "api/verification-imports");
  }
}

async function orderLines(kind: Kind, orderId: string) {
  const product = {
    select: { reference: true, color: true, colorLabel: true, label: true, sizeScale: true },
  };
  const rows =
    kind === "client"
      ? await prisma.clientOrderLine.findMany({
          where: { clientOrderId: orderId },
          select: {
            quantitiesBySize: true, totalQuantity: true, amount: true, cancelledTotal: true,
            product,
          },
        })
      : (
          await prisma.supplierOrderLine.findMany({
            where: { supplierOrderId: orderId },
            select: { quantitiesBySize: true, totalQuantity: true, product },
          })
        ).map((r) => ({ ...r, amount: null as number | null, cancelledTotal: 0 }));

  return rows
    .map((r) => ({
      reference: r.product.reference,
      label: r.product.label,
      color: r.product.color,
      colorLabel: r.product.colorLabel,
      sizeScale: (r.product.sizeScale || "").split(",").map((s) => s.trim()).filter(Boolean),
      sizes: parseSizeQuantities(r.quantitiesBySize),
      total: r.totalQuantity,
      amount: r.amount,
      cancelled: r.cancelledTotal,
    }))
    .sort((a, b) => a.reference.localeCompare(b.reference) || a.color.localeCompare(b.color));
}

// POST (fichier, seasonId, kind) → comparaison fichier Texas ↔ GestLog. Lecture seule.
export async function POST(request: NextRequest) {
  try {
    const form = await request.formData();
    const file = form.get("file") as File | null;
    const seasonId = form.get("seasonId") as string | null;
    const kind = kindOf(form.get("kind") as string | null);
    if (!file || !seasonId) {
      return NextResponse.json({ error: "Fichier et saison requis" }, { status: 400 });
    }
    const buffer = await file.arrayBuffer();

    // Lecture du fichier avec les MÊMES parseurs que l'import.
    type Raw = {
      orderNumber: string; partyCode: string; reference: string; colorCode: string;
      colorName: string; sizes?: Record<string, number>; quantities: number[];
    };
    let raw: Raw[];
    if (kind === "client") {
      raw = parseTexasClientOrders(buffer).map((l) => ({ ...l, partyCode: l.clientCode }));
    } else {
      if (detectMcsFormat(buffer) !== "statgen") {
        return NextResponse.json(
          { error: "Ce fichier n'est pas un export Texas « commande fournisseur » (générateur de statistiques)." },
          { status: 400 }
        );
      }
      raw = parseMcsStatgen(buffer)
        .filter((l) => l.orderNumber)
        .map((l) => ({ ...l, partyCode: l.supplierCode }));
    }
    if (raw.length === 0) {
      return NextResponse.json(
        {
          error:
            kind === "client"
              ? "Aucune ligne reconnue : ce fichier n'est pas un export Texas « commande client »."
              : "Aucune ligne avec un n° de commande dans ce fichier.",
        },
        { status: 400 }
      );
    }

    // Rattachement produit en LECTURE SEULE : code exact (± zéros initiaux), sinon
    // équivalence couleur (le produit vit sous le code du référentiel).
    const refs = [...new Set(raw.map((l) => l.reference))];
    const products = await prisma.product.findMany({
      where: { reference: { in: refs } },
      select: { id: true, reference: true, color: true, sizeScale: true },
    });
    const pmap = new Map(products.map((p) => [`${p.reference}__${p.color}`, p]));
    const equivs = await loadColorEquivalences();
    const variants = (c: string) =>
      /^\d+$/.test(c) ? [c, c.padStart(3, "0"), String(parseInt(c, 10))] : [c];
    const findProduct = (ref: string, code: string) => {
      for (const c of variants(code)) {
        const p = pmap.get(`${ref}__${c}`);
        if (p) return p;
      }
      for (const eq of equivs.get(code.trim().toUpperCase()) || []) {
        for (const c of variants(eq.targetCode)) {
          const p = pmap.get(`${ref}__${c}`);
          if (p) return p;
        }
      }
      return null;
    };

    const fileLines: FileLine[] = raw.map((l) => {
      const p = findProduct(l.reference, l.colorCode);
      let sizes = l.sizes;
      if (!sizes) {
        // Même repli que l'import fournisseur : positions Q.N lues sur la grille du produit.
        sizes = {};
        const scale = (p?.sizeScale || "").split(",").map((s) => s.trim()).filter(Boolean);
        for (let i = 0; i < scale.length && i < l.quantities.length; i++) {
          if (l.quantities[i] > 0) sizes[scale[i]] = l.quantities[i];
        }
        // Produit inconnu sans grille : on garde au moins le total pour le rapport.
        if (!p) {
          const t = l.quantities.reduce((s, n) => s + (n > 0 ? n : 0), 0);
          if (t > 0) sizes = { "?": t };
        }
      }
      return {
        orderNumber: l.orderNumber,
        partyCode: l.partyCode,
        reference: l.reference,
        colorCode: l.colorCode,
        colorName: l.colorName,
        productId: p?.id ?? null,
        sizes,
      };
    });

    const orderNumbers = [...new Set(fileLines.map((l) => l.orderNumber))];
    const productSel = { select: { reference: true, color: true, colorLabel: true } };
    let dbLines: DbLine[];
    let elsewhere: { orderNumber: string; season: { name: string } }[];
    if (kind === "client") {
      const orders = await prisma.clientOrder.findMany({
        where: { seasonId, source: "TEXAS", orderNumber: { in: orderNumbers } },
        select: {
          orderNumber: true,
          lines: { select: { productId: true, quantitiesBySize: true, product: productSel } },
        },
      });
      dbLines = orders.flatMap((o) =>
        o.lines.map((l) => ({
          orderNumber: o.orderNumber,
          productId: l.productId,
          reference: l.product.reference,
          color: l.product.color,
          colorLabel: l.product.colorLabel,
          sizes: parseSizeQuantities(l.quantitiesBySize),
        }))
      );
      elsewhere = await prisma.clientOrder.findMany({
        where: { orderNumber: { in: orderNumbers }, seasonId: { not: seasonId }, source: "TEXAS" },
        select: { orderNumber: true, season: { select: { name: true } } },
      });
    } else {
      const orders = await prisma.supplierOrder.findMany({
        where: { seasonId, orderNumber: { in: orderNumbers } },
        select: {
          orderNumber: true,
          lines: { select: { productId: true, quantitiesBySize: true, product: productSel } },
        },
      });
      dbLines = orders.flatMap((o) =>
        o.lines.map((l) => ({
          orderNumber: o.orderNumber,
          productId: l.productId,
          reference: l.product.reference,
          color: l.product.color,
          colorLabel: l.product.colorLabel,
          sizes: parseSizeQuantities(l.quantitiesBySize),
        }))
      );
      elsewhere = await prisma.supplierOrder.findMany({
        where: { orderNumber: { in: orderNumbers }, seasonId: { not: seasonId } },
        select: { orderNumber: true, season: { select: { name: true } } },
      });
    }

    const result = compareImport(
      fileLines,
      dbLines,
      new Map(elsewhere.map((e) => [e.orderNumber, e.season.name]))
    );
    return NextResponse.json({ data: { fileName: file.name, ...result } });
  } catch (e) {
    return handleApiError(e, "api/verification-imports");
  }
}
