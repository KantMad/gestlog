import { redirect } from "next/navigation";

// Ancienne adresse (1re version, 02/12/2026) : l'analyse couvre désormais toutes les catégories.
export default function AnalyseChemisesPage() {
  redirect("/analyse-offre");
}
