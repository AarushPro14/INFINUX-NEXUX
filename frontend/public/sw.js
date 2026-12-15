/* Root scoped service worker for installed NEXUX PWAs and Trusted Web Activities. */
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data?.text() ?? "" }; }
  const quickReplies = Array.isArray(data.quickReplies)
    ? data.quickReplies.filter(reply => typeof reply === "string" && reply.trim()).slice(0, 2)
    : [];
  const options = {
    body: data.body || "Open NEXUX to see what needs your attention.",
    icon: "/app-icon-192.png",
    badge: "/app-icon-192.png",
    tag: data.notificationId || `${data.category || "nexux"}-${Date.now()}`,
    renotify: true,
    data: { href: data.href || "/continue", category: data.category, notificationId: data.notificationId, replyToId: data.replyToId, quickReplies },
    actions: quickReplies.map((reply, index) => ({ action: `quick-reply-${index}`, title: reply.length > 20 ? `${reply.slice(0, 17)}…` : reply })),
  };
  event.waitUntil(self.registration.showNotification(data.title || "INFINUX NEXUX", options));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const quickReplyIndex = event.action.startsWith("quick-reply-")
    ? Number(event.action.slice("quick-reply-".length))
    : -1;
  if (quickReplyIndex >= 0 && event.notification.data?.category === "MESSAGE") {
    const reply = event.notification.data.quickReplies?.[quickReplyIndex];
    event.waitUntil((async () => {
      if (!reply || !event.notification.data?.replyToId) return;
      const response = await fetch("/api/work/notification-reply", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ replyToId: event.notification.data.replyToId, body: reply }),
      }).catch(() => null);
      if (!response?.ok) {
        await self.registration.showNotification("Reply not sent", {
          body: "Open INFINUX NEXUX and try sending your reply again.",
          icon: "/app-icon-192.png",
          data: { href: event.notification.data.href || "/continue" },
        });
      }
    })());
    return;
  }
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
