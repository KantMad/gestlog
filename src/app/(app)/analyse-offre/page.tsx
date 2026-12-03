"use client";

import { Topbar } from "@/components/layout/topbar";
import { PageHeader } from "@/components/layout/page-header";
import { AnalyseOffre } from "@/components/analyse-offre/analyse-offre";

export default function AnalyseOffrePage() {
  return (
    <div>
      <Topbar title="Analyse de l'offre" />
      <div className="p-4 sm:p-6 lg:p-8 space-y-6">
        <PageHeader
          title="Analyse de l'offre"
          description="Ce qu'on a montré aux boutiques dans les catalogues TIO, face à ce qu'on a fait fabriquer — par catégorie et par regroupement"
        />
        <AnalyseOffre />
      </div>
    </div>
  );
}
