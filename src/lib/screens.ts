// Canonical list of app screens that can be granted per-user.
// Keys match the route href. The "/users" screen is admin-only and is NOT
// part of this list (admins always see it, non-admins never do).
export const APP_SCREENS: { key: string; label: string }[] = [
  { key: "/dashboard", label: "Tableau de bord" },
  { key: "/import", label: "Import" },
  { key: "/product-info", label: "Infos produits" },
  { key: "/recherche-ean", label: "Recherche EAN" },
  { key: "/photos-etiquettes", label: "Renommage photos" },
  { key: "/comparison", label: "Comparaison" },
  { key: "/reassort", label: "Commandes client" },
  { key: "/allocation", label: "Répartition" },
  { key: "/samples", label: "Échantillons" },
  { key: "/deliveries", label: "Préparation" },
  { key: "/depot", label: "Vue dépôt" },
  { key: "/shipments", label: "Livraisons" },
  { key: "/recap", label: "Récap clients" },
  { key: "/configuration", label: "Configuration" },
  { key: "/statistics", label: "Statistiques" },
  { key: "/season-comparison", label: "Comparaison saisons / catalogues" },
  { key: "/client-comparison", label: "Comparaison clients" },
  { key: "/historique-ventes", label: "Historique des ventes" },
  { key: "/ruptures", label: "Ruptures de stock" },
  { key: "/tendances", label: "Tendances" },
  { key: "/precommande-reassort", label: "Précommande / Réassort" },
  { key: "/suivi-collections", label: "Suivi des collections" },
  { key: "/analyse-offre", label: "Analyse de l'offre" },
  { key: "/repartition", label: "Répartition magasin" },
  { key: "/integration-cc", label: "Fichier d'intégration CC" },
  { key: "/texas-creation", label: "Création produits Texas" },
  { key: "/lancement-commande", label: "Lancement de commande" },
  { key: "/a-vendre", label: "À vendre" },
  { key: "/placement-depot", label: "Placement dépôt" },
  { key: "/conditionnelle", label: "Vente en conditionnelle" },
  { key: "/controle-commandes", label: "Contrôle commandes" },
  { key: "/controle-tio-texas", label: "Contrôle TIO ↔ Texas" },
  { key: "/verification-imports", label: "Vérification imports Texas" },
  { key: "/export", label: "Exports" },
  { key: "/btoc", label: "BtoC" },
];

export const APP_SCREEN_KEYS = APP_SCREENS.map((s) => s.key);

// Parse the stored screenAccess value (JSON string) into a list of keys.
// Returns null when the user has access to ALL screens (no restriction).
export function parseScreenAccess(raw: unknown): string[] | null {
  if (raw == null || raw === "") return null;
  if (Array.isArray(raw)) return renameRetiredScreens(raw as string[]);
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? renameRetiredScreens(parsed) : null;
    } catch {
      return null;
    }
  }
  return null;
}

// Écrans retirés → écran qui les remplace. Un droit enregistré sur un ancien écran donne
// accès au nouveau (sinon le compte perdrait l'écran sans que personne ne le voie).
// « Emplacement stock » (feuilles photographiées → EmpStk.csv) a été remplacé par
// « Placement dépôt », qui produit aussi EmpStk.csv.
const RETIRED_SCREENS: Record<string, string> = {
  "/emplacement-stock": "/placement-depot",
};

function renameRetiredScreens(keys: string[]): string[] {
  return [...new Set(keys.map((k) => RETIRED_SCREENS[k] ?? k))];
}

// Correspondance préfixe de route API → écran requis. Les préfixes ABSENTS de
// cette table sont des endpoints TRANSVERSES (référentiel : saisons, clients,
// catalogues, fournisseurs…) accessibles à tout utilisateur authentifié.
// Une API peut servir PLUSIEURS écrans → liste : l'accès est accordé dès que
// l'utilisateur a l'UN d'eux. ⚠️ Une API consommée par un écran A mais rattachée au
// seul écran B casse A pour qui n'a pas B — cas réel : le Dashboard se nourrit de
// `/api/statistics/{season,charts}` ; une utilisatrice ayant « Tableau de bord » sans
// « Statistiques » recevait 403 sur ses propres données et la page plantait.
const API_SCREEN_MAP: [string, string[]][] = [
  ["/api/a-vendre", ["/a-vendre"]],
  ["/api/conditional", ["/conditionnelle"]],
  ["/api/allocation", ["/allocation"]],
  // Les échantillons retirent du disponible à la répartition → accessibles aussi à qui
  // gère la répartition, sans devoir cocher deux écrans.
  ["/api/samples", ["/samples", "/allocation"]],
  ["/api/btoc", ["/btoc"]],
  ["/api/historique-ventes", ["/historique-ventes"]],
  ["/api/ruptures", ["/ruptures"]],
  ["/api/tendances", ["/tendances"]],
  ["/api/precommande-reassort", ["/precommande-reassort"]],
  ["/api/suivi-collections", ["/suivi-collections"]],
  ["/api/analyse-offre", ["/analyse-offre"]],
  ["/api/controle-commandes", ["/controle-commandes"]],
  ["/api/controle-tio-texas", ["/controle-tio-texas"]],
  ["/api/verification-imports", ["/verification-imports"]],
  ["/api/comparison", ["/comparison"]],
  ["/api/deliveries", ["/deliveries"]],
  ["/api/depot", ["/depot"]],
  ["/api/export", ["/export"]],
  ["/api/texas-creation", ["/texas-creation"]],
  ["/api/lancement-commande", ["/lancement-commande"]],
  ["/api/import", ["/import"]],
  ["/api/product-info", ["/product-info"]],
  ["/api/recherche-ean", ["/recherche-ean"]],
  ["/api/photos-etiquettes", ["/photos-etiquettes"]],
  ["/api/placement-depot", ["/placement-depot"]],
  ["/api/reassort", ["/reassort"]],
  ["/api/recap", ["/recap"]],
  ["/api/repartition", ["/repartition", "/export"]], // aussi la carte « Récap fournisseurs » des Exports
  ["/api/shipments", ["/shipments"]],
  // plus spécifiques AVANT /api/statistics (premier préfixe gagnant)
  ["/api/statistics/season-comparison", ["/season-comparison"]],
  ["/api/statistics/client-comparison", ["/client-comparison"]],
  // Alimente l'écran Statistiques ET le Dashboard.
  ["/api/statistics", ["/statistics", "/dashboard"]],
];

// Écrans acceptés pour un chemin (page OU API) : l'un d'eux suffit. null = chemin non
// rattaché à un écran restreignable (→ pas d'enforcement par écran).
// /users et /api/users ne sont PAS ici : ils sont gardés en ADMIN séparément.
export function screensForPath(pathname: string): string[] | null {
  if (pathname.startsWith("/api/")) {
    for (const [prefix, screens] of API_SCREEN_MAP) {
      if (pathname === prefix || pathname.startsWith(prefix + "/")) return screens;
    }
    return null;
  }
  for (const key of APP_SCREEN_KEYS) {
    if (pathname === key || pathname.startsWith(key + "/")) return [key];
  }
  return null;
}

// Premier écran accepté (compat / affichage). Préférer `screensForPath` pour décider
// d'un accès : une API peut être servie par plusieurs écrans.
export function screenForPath(pathname: string): string | null {
  return screensForPath(pathname)?.[0] ?? null;
}

// Whether a user (role + screenAccess) may access a given pathname.
export function canAccessScreen(
  role: string | undefined,
  screenAccess: string[] | null | undefined,
  pathname: string
): boolean {
  // The users screen is reserved for admins.
  const isUsersScreen =
    pathname === "/users" || pathname.startsWith("/users/");
  if (role === "ADMIN") return true;
  if (isUsersScreen) return false;
  // Le compte personnel (/account) et le centre d'aide (/aide) sont accessibles à TOUT
  // utilisateur connecté, quelles que soient ses permissions d'écran.
  if (pathname === "/account" || pathname.startsWith("/account/")) return true;
  if (pathname === "/aide" || pathname.startsWith("/aide/")) return true;
  // null/undefined access = all screens allowed
  if (!screenAccess) return true;
  // Jeton émis avant le retrait d'un écran : il peut encore porter l'ancienne clé.
  return renameRetiredScreens(screenAccess).some(
    (key) => pathname === key || pathname.startsWith(key + "/")
  );
}

// Comptes « entrepôt » : connexion longue (30 jours, sans déconnexion sur inactivité),
// pour ne pas retaper le code chaque jour sur le téléphone. Réservé aux comptes NON admin
// dont TOUS les écrans autorisés sont dans cette liste (écrans sans données sensibles).
const LONG_SESSION_SCREENS = new Set(["/placement-depot"]);
export const LONG_SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 jours

export function isLongSessionAccount(role: string, screenAccess: string[] | null): boolean {
  return (
    role !== "ADMIN" &&
    !!screenAccess &&
    screenAccess.length > 0 &&
    screenAccess.every((s) => LONG_SESSION_SCREENS.has(s))
  );
}
