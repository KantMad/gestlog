import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { addQuantities, parseSizeQuantities, parseSizeScale, type SizeQuantities } from "@/lib/utils";
import { buildLeftoverRows, type LeftoverProductInfo } from "@/lib/allocation/leftover";
import { loadForecastQuantities } from "@/lib/allocation/production-db";

// GET — Pièces NON RÉPARTIES d'une répartition ENREGISTRÉE (export « Pièces non réparties »
// depuis l'historique), sur les produits de la répartition :
//  - répartition sur RÉCEPTION (VALIDATED) : disponible = reçu de la saison − échantillons −
//    réparti dans les AUTRES répartitions validées de la saison ; réparti = cette répartition.
//    → « ce qui reste chez le fournisseur aujourd'hui » (une répartition validée après celle-ci
//    est bien déduite) ;
//  - répartition PROD (PREVISIONNEL) : disponible = prévu du fichier de prod (tous ses
//    produits) ; réparti = cette répartition.
// Mêmes règles que l'export de la simulation (src/lib/allocation/leftover.ts).
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;
  try {
    const session = await prisma.allocationSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        seasonId: true,
        status: true,
        productionForecastId: true,
        lines: { select: { productId: true, allocatedBySize: true, status: true } },
      },
    });
    if (!session) return NextResponse.json({ error: "Session non trouvée" }, { status: 404 });

    const isProd = session.status === "PREVISIONNEL";
    const allocatedByProduct: Record<string, SizeQuantities> = {};
    for (const l of session.lines) {
      if (l.status === "ANNULE") continue;
      allocatedByProduct[l.productId] = addQuantities(
        allocatedByProduct[l.productId] || {},
        parseSizeQuantities(l.allocatedBySize)
      );
    }

    const available: Record<string, SizeQuantities> = {};
    const supplierIdsByProduct: Record<string, Set<string>> = {};
    const noteSupplier = (pid: string, sid: string | null | undefined) => {
      if (sid) (supplierIdsByProduct[pid] ||= new Set()).add(sid);
    };

    if (isProd) {
      if (!session.productionForecastId) {
        return NextResponse.json({ error: "Fichier de production introuvable pour cette répartition" }, { status: 404 });
      }
      const prod = await loadForecastQuantities(session.productionForecastId);
      if (!prod) {
        return NextResponse.json({ error: "Fichier de production supprimé" }, { status: 404 });
      }
      for (const [pid, qty] of prod.qty) {
        available[pid] = { ...qty };
        noteSupplier(pid, prod.forecast.supplierId);
      }
    } else {
      const productIds = [...new Set(session.lines.map((l) => l.productId))];
      const received: Record<string, SizeQuantities> = {};
      const receptions = productIds.length
        ? await prisma.receptionLine.findMany({
            where: { productId: { in: productIds }, supplierReception: { supplierOrder: { seasonId: session.seasonId } } },
            select: {
              productId: true,
              quantitiesBySize: true,
              supplierReception: { select: { id: true, supplierId: true } },
            },
          })
        : [];
      const receptionIds = new Set<string>();
      for (const r of receptions) {
        received[r.productId] = addQuantities(received[r.productId] || {}, parseSizeQuantities(r.quantitiesBySize));
        noteSupplier(r.productId, r.supplierReception.supplierId);
        receptionIds.add(r.supplierReception.id);
      }
      const samples = receptionIds.size
        ? await prisma.shipmentSample.findMany({
            where: { supplierReceptionId: { in: [...receptionIds] }, productId: { in: productIds } },
            select: { productId: true, size: true, quantity: true },
          })
        : [];
      const others = productIds.length
        ? await prisma.allocationLine.findMany({
            where: {
              productId: { in: productIds },
              allocationSession: { seasonId: session.seasonId, status: "VALIDATED", id: { not: session.id } },
            },
            select: { productId: true, allocatedBySize: true },
          })
        : [];
      const taken: Record<string, SizeQuantities> = {};
      for (const s of samples) {
        if (s.quantity > 0) taken[s.productId] = addQuantities(taken[s.productId] || {}, { [s.size]: s.quantity });
      }
      for (const o of others) taken[o.productId] = addQuantities(taken[o.productId] || {}, parseSizeQuantities(o.allocatedBySize));
      for (const [pid, qty] of Object.entries(received)) {
        const net: SizeQuantities = {};
        for (const [size, n] of Object.entries(qty)) {
          const left = n - (taken[pid]?.[size] || 0);
          if (left > 0) net[size] = left;
        }
        available[pid] = net;
      }
    }

    // Fournisseur des produits sans réception connue (repli : commandes fournisseur).
    const pids = Object.keys(available);
    const missingSup = pids.filter((pid) => !supplierIdsByProduct[pid]);
    if (missingSup.length) {
      for (const l of await prisma.supplierOrderLine.findMany({
        where: { productId: { in: missingSup }, supplierOrder: { seasonId: session.seasonId } },
        select: { productId: true, supplierOrder: { select: { supplierId: true } } },
      })) {
        noteSupplier(l.productId, l.supplierOrder.supplierId);
      }
    }
    const supIds = [...new Set(Object.values(supplierIdsByProduct).flatMap((s) => [...s]))];
    const supName = new Map(
      (supIds.length
        ? await prisma.supplier.findMany({ where: { id: { in: supIds } }, select: { id: true, name: true } })
        : []
      ).map((s) => [s.id, s.name])
    );

    const products: Record<string, LeftoverProductInfo> = {};
    const eansByProduct: Record<string, Record<string, string>> = {};
    if (pids.length) {
      const prods = await prisma.product.findMany({
        where: { id: { in: pids } },
        select: { id: true, reference: true, color: true, colorLabel: true, sizeScale: true },
      });
      for (const p of prods) products[p.id] = { reference: p.reference, color: p.color, colorLabel: p.colorLabel, sizeScale: p.sizeScale };
      const eans = await prisma.productSizeEan.findMany({
        where: { reference: { in: [...new Set(prods.map((p) => p.reference))] } },
        select: { reference: true, color: true, size: true, ean: true },
      });
      const byKey = new Map(eans.map((e) => [`${e.reference}__${e.color}__${e.size}`, e.ean]));
      for (const p of prods) {
        const m: Record<string, string> = {};
        for (const size of parseSizeScale(p.sizeScale)) {
          const ean = byKey.get(`${p.reference}__${p.color}__${size}`);
          if (ean) m[size] = ean;
        }
        eansByProduct[p.id] = m;
      }
    }

    const supplierIdsOut: Record<string, string[]> = {};
    const supplierNamesByProduct: Record<string, string[]> = {};
    for (const [pid, set] of Object.entries(supplierIdsByProduct)) {
      supplierIdsOut[pid] = [...set];
      supplierNamesByProduct[pid] = [...set].map((id) => supName.get(id) || id);
    }

    const rows = buildLeftoverRows({ available, allocatedByProduct, products, eansByProduct, supplierNamesByProduct });
    return NextResponse.json({
      base: isProd ? "PRODUCTION" : "RECEPTION",
      rows,
      supplierIdsByProduct: supplierIdsOut,
    });
  } catch (e) {
    return handleApiError(e, "api/allocation/sessions/[sessionId]/leftover");
  }
}
