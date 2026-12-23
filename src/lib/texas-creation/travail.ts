// Travail en cours de l'écran « Création produits Texas », gardé dans le NAVIGATEUR
// (IndexedDB) : fichier de la collection, corrections, exports Texas déposés au contrôle.
// On peut changer d'écran ou recharger la page sans tout redéposer. Rien ne part au serveur.
//
// Une copie en mémoire passe devant : elle est immédiate (l'écriture sur disque ne l'est
// pas) et prend le relais si le navigateur refuse IndexedDB (navigation privée…).

const DB = "gestlog-texas-creation";
const STORE = "travail";

/** `fichier` = la sheet déposée ; `saisie` = réglages et corrections ; `controle` = exports Texas. */
export type TravailPart = "fichier" | "saisie" | "controle";

const memory = new Map<string, unknown>();
// Clé par utilisateur : sur un poste partagé, chacun retrouve son travail à lui.
const keyOf = (user: string, part: TravailPart) => `${user}:${part}`;

function run<T>(mode: IDBTransactionMode, action: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(STORE, mode);
      const req = action(tx.objectStore(STORE));
      tx.oncomplete = () => {
        db.close();
        resolve(req.result);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}

export async function saveTravail(user: string, part: TravailPart, value: unknown): Promise<void> {
  const key = keyOf(user, part);
  memory.set(key, value);
  try {
    await run("readwrite", (s) => s.put(value, key));
  } catch {
    // Disque plein ou IndexedDB refusé : la copie en mémoire suffit pour changer d'écran.
  }
}

export async function loadTravail<T>(user: string, part: TravailPart): Promise<T | null> {
  const key = keyOf(user, part);
  if (memory.has(key)) return memory.get(key) as T;
  try {
    return ((await run("readonly", (s) => s.get(key))) as T | undefined) ?? null;
  } catch {
    return null;
  }
}

/** Oublie tout le travail en cours de l'utilisateur (bouton « Réinitialiser »). */
export async function clearTravail(user: string): Promise<void> {
  await Promise.all((["fichier", "saisie", "controle"] as const).map((p) => saveTravail(user, p, null)));
}
