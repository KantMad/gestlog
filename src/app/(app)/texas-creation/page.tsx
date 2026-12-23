"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Topbar } from "@/components/layout/topbar";
import { PageHeader } from "@/components/layout/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CreationTab } from "@/components/texas-creation/creation-tab";
import { ReferentielsTab } from "@/components/texas-creation/referentiels-tab";
import { useAuth } from "@/lib/auth-context";
import { fetchTexasContext, TexasDatalists, type TexasContextResponse } from "@/components/texas-creation/shared";

// Création produits Texas (GESTLOG-22) : génère les trames d'import produits et
// descriptions de Texas Win depuis l'export de la Google Sheet collection.
// Toute la déduction tourne dans le navigateur (lib/texas-creation) ; le serveur ne fait
// que stocker les référentiels Texas, l'apprentissage et les corrections mémorisées.
export default function TexasCreationPage() {
  const [ctx, setCtx] = useState<TexasContextResponse | null>(null);
  const { user, loading } = useAuth();

  const reload = useCallback(async () => {
    try {
      setCtx(await fetchTexasContext());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur de chargement");
    }
  }, []);

  useEffect(() => {
    fetchTexasContext()
      .then(setCtx)
      .catch((e) => toast.error(e instanceof Error ? e.message : "Erreur de chargement"));
  }, []);

  return (
    <div>
      <Topbar title="Création produits Texas" />
      <div className="space-y-6 p-4 sm:p-6 lg:p-8">
        <PageHeader
          title="Création produits Texas"
          description="Génère les deux fichiers d'import de Texas Win (produits et descriptions) depuis la Google Sheet collection. Les codes Texas sont déduits des produits déjà créés ; tes corrections sont mémorisées."
        />
        {!ctx || loading ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : (
          <>
            <TexasDatalists ctx={ctx} />
            <Tabs defaultValue="creation">
              <TabsList className="w-full justify-start bg-muted/50 p-1">
                <TabsTrigger value="creation">Créer des produits</TabsTrigger>
                <TabsTrigger value="referentiels">Référentiels Texas</TabsTrigger>
              </TabsList>
              <TabsContent value="creation" className="pt-4">
                <CreationTab ctx={ctx} reload={reload} userId={user?.id ?? "anonyme"} />
              </TabsContent>
              <TabsContent value="referentiels" className="pt-4">
                <ReferentielsTab ctx={ctx} onChanged={reload} />
              </TabsContent>
            </Tabs>
          </>
        )}
      </div>
    </div>
  );
}
