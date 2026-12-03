/* Root scoped service worker for installed NEXUX PWAs and Trusted Web Activities. */
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data?.text() ?? "" }; }
  const options = {
    body: data.body || "Open NEXUX to see what needs your attention.",
    icon: "/app-icon-192.png",
    badge: "/app-icon-192.png",
    tag: data.notificationId || `${data.category || "nexux"}-${Date.now()}`,
    renotify: true,
    data: { href: data.href || "/continue", category: data.category, notificationId: data.notificationId, replyToId: data.replyToId },
    actions: Array.isArray(data.actions) ? data.actions : [],
  };
  event.waitUntil(self.registration.showNotification(data.title || "INFINUX NEXUX", options));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const href = new URL(event.notification.data?.href || "/continue", self.location.origin);
  if (event.action === "reply" && event.notification.data?.category === "MESSAGE") {
    href.searchParams.set("reply", "1");
    if (event.notification.data?.replyToId) href.searchParams.set("replyTo", event.notification.data.replyToId);
  }
  const destination = href.href;
  event.waitUntil((async () => {
    if (event.notification.data?.notificationId) {
      await fetch("/api/notifications", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: event.notification.data.notificationId }),
      }).catch(() => undefined);
    }
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin && "navigate" in client) {
        await client.navigate(destination);
        return client.focus();
      }
    }
    return self.clients.openWindow(destination);
  })());
});
