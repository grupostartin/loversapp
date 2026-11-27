// Service worker da portaria: permite abrir e recarregar a tela sem internet.
const CACHE = "loversapp-portaria-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

async function fetchAndStore(request) {
  const response = await fetch(request);
  // Não guarda erros nem redirecionamento para o login.
  if (response.ok && !response.redirected) {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener("message", (event) => {
  if (event.data?.type !== "cache") return;
  event.waitUntil(Promise.all(event.data.urls.map((url) => fetchAndStore(new Request(url)).catch(() => {}))));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(caches.match(request).then((hit) => hit || fetchAndStore(request)));
  } else if (request.mode === "navigate" && url.pathname.startsWith("/portaria")) {
    event.respondWith(
      fetchAndStore(request).catch(async () => (await caches.match(request.url)) || Response.error()),
    );
  }
});
