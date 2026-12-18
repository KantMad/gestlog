import { NextRequest, NextResponse } from "next/server";
import { handleApiError, parseBody } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { verifySession } from "@/lib/session";
import { productionForecastImportSchema } from "@/lib/validators";
import { matchSizeToScale } from "@/lib/allocation/production";
import { parseSizeScale, stringifySizeQuantities, sumQuantities, type SizeQuantities } from "@/lib/utils";

// ─── PRODUCTION PRÉVUE (fichiers « QUANTITES PROD … ») ──────────────────────────────────
// GET    ?seasonId=  → fichiers importés de la saison (+ répartitions qui s'en servent)
// POST              → import d'un fichier (lu côté écran)
// DELETE ?id=       → suppression, refusée si une répartition prod s'en sert

export async function GET(request: NextRequest) {
  const seasonId = request.nextUrl.searchParams.get("seasonId");
  if (!seasonId) return NextResponse.json({ error: "seasonId requis" }, { status: 400 });
  try {
    const forecasts = await prisma.productionForecast.findMany({
      where: { seasonId },
      orderBy: { createdAt: "desc" },
      include: {
        supplier: { select: { name: true } },
        lines: { select: { totalQuantity: true } },
        _count: { select: { sessions: true } },
      },
    });
    return NextResponse.json({
      data: forecasts.map((f) => ({
        id: f.id,
        name: f.name,
        supplierName: f.supplier?.name ?? null,
        createdBy: f.createdBy,
        createdAt: f.createdAt,
        productCount: f.lines.length,
        totalPieces: f.lines.reduce((s, l) => s + l.totalQuantity, 0),
        sessionCount: f._count.sessions,
      })),
    });
  } catch (e) {
    return handleApiError(e, "api/allocation/production GET");
  }
}

export async function POST(request: NextRequest) {
  const parsed = await parseBody(request, productionForecastImportSchema);
  if ("error" in parsed) return parsed.error;
  const { seasonId, name, lines } = parsed.data;
  try {
    const season = await prisma.season.findUnique({ where: { id: seasonId }, select: { id: true } });
    if (!season) return NextResponse.json({ error: "Saison introuvable" }, { status: 400 });

    const refs = [...new Set(lines.map((l) => l.reference.trim().toUpperCase()))];
    const products = await prisma.product.findMany({
      where: { reference: { in: refs } },
      select: { id: true, reference: true, color: true, sizeScale: true },
    });
    const byKey = new Map(products.map((p) => [`${p.reference.toUpperCase()}__${p.color}`, p]));

    const warnings: string[] = [];
    const unknown: string[] = [];
    const droppedSizes = new Map<string, number>(); // taille hors grille → pièces ignorées
    const qtyByProduct = new Map<string, SizeQuantities>();
    for (const l of lines) {
      const ref = l.reference.trim().toUpperCase();
      const color = l.color.trim();
      const product = byKey.get(`${ref}__${color}`) ?? byKey.get(`${ref}__${color.padStart(3, "0")}`);
      if (!product) {
        unknown.push(`${ref} / ${color}`);
        continue;
      }
      const scale = parseSizeScale(product.sizeScale);
      const cur = qtyByProduct.get(product.id) || {};
      for (const [size, n] of Object.entries(l.quantities)) {
        if (n <= 0) continue;
        const s = matchSizeToScale(size, scale);
        if (!s) {
          droppedSizes.set(size, (droppedSizes.get(size) || 0) + n);
          continue;
        }
        cur[s] = (cur[s] || 0) + n;
      }
      qtyByProduct.set(product.id, cur);
    }
    if (unknown.length > 0)
      warnings.push(
        `${unknown.length} produit(s) inconnu(s) de GestLog, ignoré(s) : ${unknown.slice(0, 5).join(", ")}${unknown.length > 5 ? "…" : ""}`
      );
    for (const [size, n] of droppedSizes)
      warnings.push(`Taille « ${size} » absente de la grille des produits : ${n} pièce(s) ignorée(s)`);

    const entries = [...qtyByProduct.entries()].filter(([, q]) => sumQuantities(q) > 0);
    if (entries.length === 0)
      return NextResponse.json({ error: "Aucun produit du fichier n'a été reconnu", warnings }, { status: 400 });

    // Fournisseur : celui des commandes fournisseur de la saison pour ces produits (le
    // fichier ne le porte pas — seul son nom le cite, et sous le nom de l'usine).
    const sol = await prisma.supplierOrderLine.findMany({
      where: { productId: { in: entries.map(([id]) => id) }, supplierOrder: { seasonId } },
      select: { supplierOrder: { select: { supplierId: true } } },
    });
    const freq = new Map<string, number>();
    for (const r of sol) freq.set(r.supplierOrder.supplierId, (freq.get(r.supplierOrder.supplierId) || 0) + 1);
    const supplierId = [...freq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

    const session = await verifySession(request.cookies.get("gestlog_session")?.value);
    const user = session
      ? await prisma.user.findUnique({ where: { id: session.uid }, select: { name: true } })
      : null;

    // Même fichier réimporté (même nom, même saison) : on REMPLACE la version précédente si
    // aucune répartition prod ne s'en sert — sinon la liste se remplit de doublons. Une
    // version utilisée est conservée (la répartition prod pointe dessus).
    await prisma.productionForecast.deleteMany({
      where: { seasonId, name, sessions: { none: {} } },
    });

    const forecast = await prisma.productionForecast.create({
      data: {
        seasonId,
        supplierId,
        name,
        createdBy: user?.name ?? null,
        lines: {
          create: entries.map(([productId, q]) => ({
            productId,
            quantitiesBySize: stringifySizeQuantities(q),
            totalQuantity: sumQuantities(q),
          })),
        },
      },
      include: { supplier: { select: { name: true } } },
    });

    return NextResponse.json({
      id: forecast.id,
      supplierName: forecast.supplier?.name ?? null,
      productCount: entries.length,
      totalPieces: entries.reduce((s, [, q]) => s + sumQuantities(q), 0),
      warnings,
    });
  } catch (e) {
    return handleApiError(e, "api/allocation/production POST");
  }
}

export async function DELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id requis" }, { status: 400 });
  try {
    const used = await prisma.allocationSession.count({ where: { productionForecastId: id } });
    if (used > 0)
      return NextResponse.json(
        { error: "Ce fichier sert de base à une répartition prod enregistrée : il ne peut pas être supprimé." },
        { status: 409 }
      );
    await prisma.productionForecast.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e, "api/allocation/production DELETE");
  }
}
