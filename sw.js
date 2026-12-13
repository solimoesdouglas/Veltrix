/* Veltrix — service worker: abre sem internet (última versão salva) e mostra as notificações de alta e baixa. */
const VERSAO = "vx-2026-12-13d";
const BASE = ["./", "index.html", "site.js", "app.js", "config.js", "vendor/supabase-2.119.2.js", "logo.png", "logo-light.png", "manifest.webmanifest", "icons/icon-192.png", "icons/badge-96.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(BASE)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
/* Arquivos do próprio site: tenta a internet primeiro (sempre a versão nova) e usa a cópia se estiver sem conexão. */
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  /* "no-cache" pergunta ao servidor se mudou (sem usar a cópia de 10 minutos do navegador) */
  e.respondWith(
    fetch(req, { cache: "no-cache" }).then((r) => {
      if (r.ok && r.type === "basic") { const c = r.clone(); caches.open(VERSAO).then((ca) => ca.put(req, c)); }
      return r;
    }).catch(() => caches.match(req, { ignoreSearch: req.mode === "navigate" }).then((r) => r || (req.mode === "navigate" ? caches.match("index.html") : Response.error())))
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
  const alvo = new URL((e.notification.data && e.notification.data.url) || "./#mercado", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ws) => {
    for (const w of ws) { if (w.url.startsWith(self.registration.scope)) { w.focus(); return w.navigate ? w.navigate(alvo) : null; } }
    return self.clients.openWindow(alvo);
  }));
});
