import { Sidebar } from "@/components/layout/sidebar";
import { AccessGuard } from "@/components/layout/access-guard";
import { SeasonProvider } from "@/lib/season-context";
import { MobileNavProvider } from "@/lib/mobile-nav";
import { BulleAide } from "@/components/aide/bulle-aide";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SeasonProvider>
      <MobileNavProvider>
        <div className="flex min-h-screen">
          <Sidebar />
          {/* Marge gauche réservée à la sidebar fixe sur desktop uniquement ; elle suit
              la largeur réglée par l'utilisateur (variable --sidebar-w, voir sidebar.tsx). */}
          <main className="flex-1 min-w-0 lg:ml-[var(--sidebar-w,16rem)]">
            <AccessGuard>{children}</AccessGuard>
          </main>
          {/* Bulle « ? » : montée ici, elle est donc présente sur TOUS les écrans de
              l'application, y compris ceux qui n'existent pas encore. */}
          <BulleAide />
        </div>
      </MobileNavProvider>
    </SeasonProvider>
  );
}
