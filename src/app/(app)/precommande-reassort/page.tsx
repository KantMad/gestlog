"use client";

import { Topbar } from "@/components/layout/topbar";
import { PageHeader } from "@/components/layout/page-header";
import { PreorderRestock } from "@/components/precommande-reassort/preorder-restock";

export default function PrecommandeReassortPage() {
  return (
    <div>
      <Topbar title="Précommande / Réassort" />
      <div className="p-4 sm:p-6 lg:p-8 space-y-6">
        <PageHeader
          title="Précommande / Réassort"
          description="Ce qui s'est vendu en réassort par rapport à la précommande, d'après les commandes TIO"
        />
        <PreorderRestock />
      </div>
    </div>
  );
}
