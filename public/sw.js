/* Service worker do sistema da equipe: só recebe as notificações (não guarda páginas em cache,
   para cada atualização do sistema chegar na hora). */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { titulo: e.data ? e.data.text() : "Soft Laser" }; }
  e.waitUntil(self.registration.showNotification(d.titulo || "Soft Laser", {
    body: d.corpo || "",
    icon: "/marca/app-192.png",
    badge: "/marca/favicon.png",
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { url: d.url || "/sistema" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/sistema", self.location.origin).href;
  e.waitUntil((async () => {
    const lista = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of lista) {
      if (c.url.includes("/sistema")) { await c.focus(); try { await c.navigate(url); } catch (err) { c.postMessage({ sl: "abrir", url }); } return; }
    }
    await self.clients.openWindow(url);
  })());
});
