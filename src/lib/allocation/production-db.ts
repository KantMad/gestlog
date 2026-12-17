import { prisma } from "@/lib/prisma";
import { parseSizeQuantities, type SizeQuantities } from "@/lib/utils";

/** Quantités prévues d'un fichier de production, par produit (null si introuvable). */
export async function loadForecastQuantities(forecastId: string) {
  const forecast = await prisma.productionForecast.findUnique({
    where: { id: forecastId },
    include: { lines: { select: { productId: true, quantitiesBySize: true } } },
  });
  if (!forecast) return null;
  const qty = new Map<string, SizeQuantities>();
  for (const l of forecast.lines) qty.set(l.productId, parseSizeQuantities(l.quantitiesBySize));
  return { forecast, qty };
}
