/* Service worker: permite abrir la biblioteca y sus PDF sin internet. */
const SHELL = "bsso-shell-v1", DOCS = "bsso-docs-v1", DATA = "bsso-data-v1";
const SHELL_FILES = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-180.png"];
const scoped = p => new URL(p, self.registration.scope).href;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => ![SHELL, DOCS, DATA].includes(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== "GET" || u.origin !== location.origin) return;

  // Índice de documentos: siempre intenta la versión más nueva; sin red usa la guardada.
  if (u.pathname.endsWith("/data/biblioteca.json")) {
    const key = scoped("data/biblioteca.json");
    e.respondWith(fetch(req, { cache: "no-store" }).then(r => {
      if (r.ok) { const cp = r.clone(); caches.open(DATA).then(c => c.put(key, cp)); }
      return r;
    }).catch(async () => {
      const c = await caches.match(key);
      if (!c) return new Response('{"folders":[],"docs":[]}', { status: 503, headers: { "Content-Type": "application/json" } });
      return new Response(await c.blob(), { headers: { "Content-Type": "application/json", "X-From-Cache": "1" } });
    }));
    return;
  }

  // PDF: primero desde el teléfono, si no está se descarga y se guarda.
  if (u.pathname.includes("/docs/") && u.pathname.endsWith(".pdf")) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(r => {
      if (r.ok && r.status === 200) { const cp = r.clone(); caches.open(DOCS).then(c => c.put(req.url.split("?")[0], cp)); }
      return r;
    })));
    return;
  }

  // Página y archivos de la app: red primero (para recibir mejoras), sin red desde el teléfono.
  e.respondWith(fetch(req).then(r => {
    if (r.ok && r.type === "basic") { const cp = r.clone(); caches.open(SHELL).then(c => c.put(req, cp)); }
    return r;
  }).catch(async () => (await caches.match(req, { ignoreSearch: true })) ||
    (req.mode === "navigate" ? caches.match(scoped("index.html")) : Response.error())));
});
