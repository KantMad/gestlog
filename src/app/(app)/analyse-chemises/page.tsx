"use client";

import { Topbar } from "@/components/layout/topbar";
import { PageHeader } from "@/components/layout/page-header";
import { AnalyseChemises } from "@/components/analyse-chemises/analyse-chemises";

export default function AnalyseChemisesPage() {
  return (
    <div>
      <Topbar title="Analyse chemises" />
      <div className="p-4 sm:p-6 lg:p-8 space-y-6">
        <PageHeader
          title="Analyse chemises"
          description="Modèles proposés au catalogue TIO face aux modèles produits, par motif : rayures, micro-motif, uni, carreaux, surchemise"
        />
        <AnalyseChemises />
      </div>
    </div>
  );
}
