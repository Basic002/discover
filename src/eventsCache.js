import api from "./api";

// ─── Chargement rapide des concerts ───────────────────────────────────────────
// 1. Les concerts de la dernière visite sont gardés dans IndexedDB (plusieurs Mo,
//    trop pour localStorage / sessionStorage) et s'affichent immédiatement.
// 2. La liste à jour est demandée au serveur en parallèle, puis remplace la copie.
// 3. Une seule requête est partagée entre les pages (accueil, favoris).

const DB_NAME = "discover";
const STORE = "cache";
const EVENTS_KEY = "events";
const FETCH_REUSE_MS = 60 * 1000;

let memoryEvents = null; // dernière liste connue, pour les changements de page
let cachedRead = null;
let inflight = null;
let inflightAt = 0;

const openDb = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const upcomingOnly = (events) => {
  const todayStr = new Date().toISOString().split("T")[0];
  return events.filter((e) => {
    if (!e.date || e.date === "Date TBD" || e.date === "À venir") return true;
    return e.date >= todayStr;
  });
};

const writeCachedEvents = async (events) => {
  try {
    const db = await openDb();
    db.transaction(STORE, "readwrite").objectStore(STORE).put({ savedAt: Date.now(), events }, EVENTS_KEY);
  } catch {
    // IndexedDB indisponible (navigation privée stricte) : on se passe du cache
  }
};

/** Liste déjà chargée pendant cette visite (synchrone), ou null. */
export const getMemoryEvents = () => memoryEvents;

/** Concerts de la dernière visite (sans les dates passées), ou null. */
export const readCachedEvents = () => {
  if (!cachedRead) {
    cachedRead = (async () => {
      try {
        const db = await openDb();
        const entry = await new Promise((resolve) => {
          const request = db.transaction(STORE).objectStore(STORE).get(EVENTS_KEY);
          request.onsuccess = () => resolve(request.result || null);
          request.onerror = () => resolve(null);
        });
        const events = Array.isArray(entry?.events) ? upcomingOnly(entry.events) : null;
        if (events?.length && !memoryEvents) memoryEvents = events;
        return events?.length ? events : null;
      } catch {
        return null;
      }
    })();
  }
  return cachedRead;
};

/** Liste à jour depuis le serveur (requête partagée pendant 1 minute). */
export const fetchEvents = () => {
  if (!inflight || Date.now() - inflightAt > FETCH_REUSE_MS) {
    inflightAt = Date.now();
    inflight = api.get("/events").then((response) => {
      if (!response.data?.success) throw new Error("Réponse invalide du serveur");
      const events = upcomingOnly(response.data.events || []);
      memoryEvents = events;
      writeCachedEvents(events);
      return events;
    });
    // En cas d'échec, la prochaine page pourra réessayer
    inflight.catch(() => { inflight = null; });
  }
  return inflight;
};

/** Lance la lecture du cache et la requête dès le démarrage, avant le rendu. */
export const prefetchEvents = () => {
  try { sessionStorage.removeItem("musical_events_cache"); } catch { /* ancien cache */ }
  readCachedEvents();
  fetchEvents().catch(() => {});
};
