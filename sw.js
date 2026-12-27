/* Veltrix — service worker: abre sem internet (última versão salva) e mostra as notificações de alta e baixa. */
const VERSAO = "vx-2026-12-27a";
const BASE = ["./", "index.html", "site.js", "app.js", "fatura-pdf.js", "config.js", "vendor/supabase-2.119.2.js", "logo.png", "logo-light.png", "manifest.webmanifest", "icons/icon-192.png", "icons/badge-96.png", "fonts/fonts.css", "fonts/PlusJakartaSans-latin-fdb05b.woff2", "fonts/Saira-latin-7068a3.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(BASE)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
/* Arquivos do próprio site: abre na hora com a cópia guardada e busca a versão nova em segundo plano
   (vale na próxima abertura). Quando sai uma versão nova deste arquivo, o app recarrega sozinho com ela. */
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const navegar = req.mode === "navigate";
  const rede = fetch(req, { cache: "no-cache" }).then((r) => {
    if (r.ok && r.type === "basic") { const c = r.clone(); caches.open(VERSAO).then((ca) => ca.put(navegar ? "index.html" : req, c)); }
    return r;
  });
  /* dados (índices) sempre da internet primeiro */
  if (url.pathname.includes("/data/")) { e.respondWith(rede.catch(() => caches.match(req))); return; }
  e.respondWith(
    caches.match(navegar ? "index.html" : req, { ignoreSearch: true }).then((cop) => {
      if (cop) { e.waitUntil(rede.catch(() => {})); return cop; }
      return rede.catch(() => (navegar ? caches.match("index.html") : Response.error()));
    })
  );
});

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data && e.data.text() }; }
  const titulo = d.title || "Veltrix";
  e.waitUntil(self.registration.showNotification(titulo, {
    body: d.body || "",
    tag: d.tag || undefined,
    renotify: !!d.tag,
    icon: "icons/icon-192.png",
    badge: "icons/badge-96.png",
    data: { url: d.url || "./#mercado" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  let alvo = new URL("./#mercado", self.registration.scope).href;
  try { const u = new URL((e.notification.data && e.notification.data.url) || "./#mercado", self.registration.scope).href; if (u.startsWith(self.registration.scope)) alvo = u; } catch (_) {}
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ws) => {
    for (const w of ws) { if (w.url.startsWith(self.registration.scope)) { w.focus(); return w.navigate ? w.navigate(alvo) : null; } }
    return self.clients.openWindow(alvo);
  }));
});
