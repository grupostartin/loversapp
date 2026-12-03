// O que a portaria guarda no aparelho (só no navegador). Nomes e nascimentos não ficam depois que a
// pessoa sai da conta; as leituras ainda não enviadas ficam, senão as entradas se perdem.
export const DOOR_PREFIX = { manifest: "la_door_manifest_", queue: "la_door_queue_", problems: "la_door_problems_" };

export const doorKeys = (eventId: string) => ({
  manifest: `${DOOR_PREFIX.manifest}${eventId}`,
  queue: `${DOOR_PREFIX.queue}${eventId}`,
  problems: `${DOOR_PREFIX.problems}${eventId}`,
});

const stored = (prefix: string) => Object.keys(localStorage).filter((key) => key.startsWith(prefix));

function parse<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "") as T) ?? fallback;
  } catch {
    return fallback;
  }
}

const queueOf = (key: string) => parse<{ label?: string }[]>(key, []);

/** Leituras feitas sem internet que ainda não chegaram ao servidor, em todos os eventos. */
export const pendingReads = () => stored(DOOR_PREFIX.queue).reduce((total, key) => total + queueOf(key).length, 0);

/** Apaga os dados baixados de um evento. A fila de leituras fica como está. */
export function forgetEvent(eventId: string) {
  localStorage.removeItem(doorKeys(eventId).manifest);
  localStorage.removeItem(doorKeys(eventId).problems);
}

/** Ao sair da conta: apaga os dados baixados, os avisos, os nomes na fila e as páginas guardadas. */
export function wipeDoorData() {
  [...stored(DOOR_PREFIX.manifest), ...stored(DOOR_PREFIX.problems)].forEach((key) => localStorage.removeItem(key));
  for (const key of stored(DOOR_PREFIX.queue)) {
    const queue = queueOf(key);
    if (queue.length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(queue.map((read) => ({ ...read, label: "Leitura guardada" }))));
  }
  void window.caches?.keys().then((names) =>
    Promise.all(names.filter((name) => name.startsWith("loversapp-portaria")).map((name) => window.caches.delete(name))),
  );
}

const STALE = 48 * 3600_000;

/** Eventos que saíram da lista da portaria: depois de 2 dias, os dados deles saem do aparelho. */
export function purgeOldEvents(current: string[], now = Date.now()) {
  for (const key of stored(DOOR_PREFIX.manifest)) {
    const eventId = key.slice(DOOR_PREFIX.manifest.length);
    const generatedAt = parse<{ generatedAt?: string }>(key, {}).generatedAt;
    const old = !generatedAt || now - new Date(generatedAt).getTime() > STALE;
    if (old && !current.includes(eventId) && queueOf(doorKeys(eventId).queue).length === 0) forgetEvent(eventId);
  }
}
