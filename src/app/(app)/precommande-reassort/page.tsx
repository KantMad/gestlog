"use client";

import { Topbar } from "@/components/layout/topbar";
import { PageHeader } from "@/components/layout/page-header";
import { PreorderRestock } from "@/components/precommande-reassort/preorder-restock";
import { SeasonCompare } from "@/components/precommande-reassort/season-compare";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function PrecommandeReassortPage() {
  return (
    <div>
      <Topbar title="Précommande / Réassort" />
      <div className="p-4 sm:p-6 lg:p-8 space-y-6">
        <PageHeader
          title="Précommande / Réassort"
          description="Ce qui s'est vendu en réassort par rapport à la précommande, d'après les commandes TIO"
        />
        <Tabs defaultValue="saison" className="space-y-4">
          <TabsList>
            <TabsTrigger value="saison" className="px-3">Une saison</TabsTrigger>
            <TabsTrigger value="comparaison" className="px-3">Comparer les saisons</TabsTrigger>
          </TabsList>
          <TabsContent value="saison">
            <PreorderRestock />
          </TabsContent>
          <TabsContent value="comparaison">
            <SeasonCompare />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
