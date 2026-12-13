"use client";

import { Bell, BriefcaseBusiness, CalendarDays, CheckCheck, CheckSquare, FileClock, LayoutDashboard, UserRound, Users, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { initializeOneSignalWeb } from "@/lib/onesignal-web";

type Notice = { id: string; title: string; message: string; href: string | null; readAt: string | null; createdAt: string };
type PushPrefs = { messagesEnabled: boolean; approvalsEnabled: boolean; updatesEnabled: boolean; showPreview: boolean };

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [popoverPosition, setPopoverPosition] = useState<{ top: number; right: number; maxHeight: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [items, setItems] = useState<Notice[]>([]);
  const [unread, setUnread] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [pushReady, setPushReady] = useState(false);
  const [oneSignalWebReady, setOneSignalWebReady] = useState(false);
  const [oneSignalAppId, setOneSignalAppId] = useState<string | null>(null);
  const [oneSignalEnabled, setOneSignalEnabled] = useState(false);
  const [nativePushReady, setNativePushReady] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushPublicKey, setPushPublicKey] = useState<string | null>(null);
  const [pushPrefs, setPushPrefs] = useState<PushPrefs>({ messagesEnabled: true, approvalsEnabled: true, updatesEnabled: true, showPreview: true });
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState("");
  const refresh = async () => {
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      setItems(data.notifications);
      setUnread(data.unreadCount);
      setLoaded(true);
    } catch { /* The next refresh will retry. */ }
  };
  useEffect(() => {
    void refresh();
    void (async () => {
      try {
        if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
        await navigator.serviceWorker.register("/sw.js");
        const response = await fetch("/api/push", { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json();
        setPushReady(Boolean(data.configured));
        setOneSignalWebReady(Boolean(data.webConfigured));
        setOneSignalAppId(data.oneSignalAppId ?? null);
        setNativePushReady(Boolean(data.nativeConfigured));
        setPushPublicKey(data.publicKey);
        setPushPrefs(data.preferences);
        const subscription = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
        setPushEnabled(Boolean(subscription));
        if (data.oneSignalAppId && !window.WebToApk?.setOneSignalUser) {
          const oneSignal = await initializeOneSignalWeb(data.oneSignalAppId);
          setOneSignalEnabled(oneSignal.User.PushSubscription.optedIn);
        }
      } catch { setPushReady(false); }
    })();
    const timer = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  async function enablePush() {
    setPushBusy(true); setPushError("");
    try {
      if (!pushPublicKey) throw new Error("Phone alerts are not configured on the server yet.");
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Allow notifications in your browser settings to continue.");
      const registration = await navigator.serviceWorker.ready;
      const key = Uint8Array.from(atob(pushPublicKey.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key.buffer as ArrayBuffer });
      const response = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: subscription.toJSON() }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not enable phone notifications.");
      setPushEnabled(true);
    } catch (error) { setPushError(error instanceof Error ? error.message : "Could not enable phone notifications."); }
    finally { setPushBusy(false); }
  }
  async function disablePush() {
    setPushBusy(true); setPushError("");
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await fetch(`/api/push?endpoint=${encodeURIComponent(subscription.endpoint)}`, { method: "DELETE" });
        await subscription.unsubscribe();
      }
      setPushEnabled(false);
    } catch { setPushError("Could not disable notifications on this device."); }
    finally { setPushBusy(false); }
  }
  async function enableOneSignalWeb() {
    if (!oneSignalAppId) return;
    setPushBusy(true); setPushError("");
    try {
      const oneSignal = await initializeOneSignalWeb(oneSignalAppId);
      await oneSignal.Notifications.requestPermission();
      setOneSignalEnabled(oneSignal.User.PushSubscription.optedIn);
      if (!oneSignal.User.PushSubscription.optedIn) setPushError("Allow notifications in your browser settings to receive alerts.");
    } catch (error) { setPushError(error instanceof Error ? error.message : "Could not enable browser notifications."); }
    finally { setPushBusy(false); }
  }
  async function updatePushPreference(field: keyof PushPrefs, value: boolean) {
    const updated = { ...pushPrefs, [field]: value };
    setPushPrefs(updated);
    const response = await fetch("/api/push", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [field]: value }) });
    if (!response.ok) setPushError("Could not save notification preferences.");
  }
  const markRead = async (id?: string) => {
    await fetch("/api/notifications", { method: "PATCH", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(id ? { id } : { all: true }) });
    await refresh();
  };
  useEffect(() => {
    if (!open) return;
    const positionPopover = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const margin = 12;
      const top = Math.min(rect.bottom + 10, Math.max(margin, window.innerHeight - 180));
      const panelWidth = Math.min(380, window.innerWidth - margin * 2);
      const right = Math.min(Math.max(margin, window.innerWidth - rect.right), window.innerWidth - panelWidth - margin);
      setPopoverPosition({ top, right, maxHeight: Math.max(0, window.innerHeight - top - margin) });
    };
    positionPopover();
    window.addEventListener("resize", positionPopover);
    window.addEventListener("scroll", positionPopover, true);
    return () => {
      window.removeEventListener("resize", positionPopover);
      window.removeEventListener("scroll", positionPopover, true);
    };
  }, [open]);
  return <div className="notification-wrap">
    <button ref={triggerRef} className="notification-trigger" type="button" onClick={() => setOpen(value => !value)} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open}>
      <Bell size={17}/>{unread > 0 && <span className="notification-badge">{unread > 99 ? "99+" : unread}</span>}
    </button>
    {open && <section className="notification-popover" style={popoverPosition ? { top: popoverPosition.top, right: popoverPosition.right, maxHeight: popoverPosition.maxHeight } : undefined} aria-label="Notifications">
      <header><div><strong>Notifications</strong><span>{unread ? `${unread} unread` : "You’re all caught up"}</span></div><div className="notification-actions">{unread > 0 && <button type="button" onClick={() => void markRead()} aria-label="Mark all as read" title="Mark all as read"><CheckCheck size={15}/></button>}<button type="button" onClick={() => setOpen(false)} aria-label="Close notifications"><X size={15}/></button></div></header>
      <div className="push-settings"><div className="push-settings-top"><strong>Phone notifications</strong>{oneSignalWebReady ? <button type="button" disabled={pushBusy || oneSignalEnabled} onClick={() => void enableOneSignalWeb()}>{pushBusy ? "Working..." : oneSignalEnabled ? "Browser alerts enabled" : "Enable browser alerts"}</button> : pushReady ? <button type="button" disabled={pushBusy} onClick={() => void (pushEnabled ? disablePush() : enablePush())}>{pushBusy ? "Working..." : pushEnabled ? "Turn off web alerts" : "Enable web alerts"}</button> : <small>{nativePushReady ? "Android APK ready" : "Browser setup required"}</small>}</div>{pushError && <p role="status">{pushError}</p>}{pushReady && pushEnabled && <div className="push-pref-grid">{([["messagesEnabled", "Messages"], ["approvalsEnabled", "Approvals"], ["updatesEnabled", "Workspace updates"], ["showPreview", "Show message previews"]] as const).map(([field, label]) => <label key={field}><input type="checkbox" checked={pushPrefs[field]} onChange={event => void updatePushPreference(field, event.target.checked)}/>{label}</label>)}</div>}{oneSignalWebReady && <p>Browser alerts use OneSignal Web Push. On iPhone or iPad, add this site to the Home Screen before enabling notifications.</p>}{!oneSignalWebReady && !pushReady && nativePushReady && <p>Android alerts are configured. Browser alerts need OneSignal Web Push or VAPID setup too.</p>}{!oneSignalWebReady && !pushReady && !nativePushReady && <p>Enable OneSignal Web Push for this site, or configure VAPID for direct browser push.</p>}</div>
      <div className="notification-list">{items.length ? items.map(item => <a key={item.id} href={item.href ?? undefined} className={`notification-item ${item.readAt ? "" : "unread"}`} onClick={() => { if (!item.readAt) void markRead(item.id); setOpen(false); }}>
        <span className="notification-dot"/><span><strong>{item.title}</strong><small>{item.message}</small><time>{new Date(item.createdAt).toLocaleString()}</time></span>
      </a>) : <p className="notification-empty">{loaded ? "No notifications yet." : "Loading notifications…"}</p>}</div>
    </section>}
  </div>;
}

type Role = "OWNER" | "STAFF";

export default function PanelNavigation({ role }: { role: Role }) {
  const pathname = usePathname();
  const [adminSection, setAdminSection] = useState("overview");
  const [taskSection, setTaskSection] = useState(false);
  useEffect(() => {
    const sync = () => setAdminSection(window.location.hash.slice(1) || "overview");
    const syncTasks = () => setTaskSection(window.location.hash === "#tasks");
    sync();
    syncTasks();
    window.addEventListener("hashchange", sync);
    window.addEventListener("hashchange", syncTasks);
    return () => { window.removeEventListener("hashchange", sync); window.removeEventListener("hashchange", syncTasks); };
  }, [pathname]);
  const items = role === "OWNER" ? [
    { href: "/admin#overview", label: "Overview", icon: LayoutDashboard, active: pathname === "/admin" && adminSection === "overview" },
    { href: "/work", label: "Work Page", icon: BriefcaseBusiness, active: pathname === "/work" },
    { href: "/admin#staff", label: "Staff", icon: Users, active: pathname === "/admin" && adminSection === "staff" },
    { href: "/admin#tasks", label: "Tasks", icon: CheckSquare, active: pathname === "/admin" && adminSection === "tasks" },
    { href: "/admin#attendance", label: "Attendance", icon: CalendarDays, active: pathname === "/admin" && adminSection === "attendance" },
    { href: "/admin#requests", label: "Requests", icon: FileClock, active: pathname === "/admin" && adminSection === "requests" },
    { href: "/profile", label: "Profile", icon: UserRound, active: pathname === "/profile" },
  ] : [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, active: pathname === "/dashboard" },
    { href: "/dashboard#tasks", label: "Tasks", icon: CheckSquare, active: pathname === "/dashboard" && taskSection },
    { href: "/work", label: "Work Page", icon: BriefcaseBusiness, active: pathname === "/work" },
    { href: "/profile", label: "My Profile", icon: UserRound, active: pathname === "/profile" },
    { href: "/release-notes", label: "Updates", icon: FileClock, active: pathname === "/release-notes" },
  ];

  return <><nav className="panel-navigation" aria-label={`${role === "OWNER" ? "Boss" : "Staff"} navigation`}>
    {items.map(({ href, label, icon: Icon, active }) => <a key={label} className={`panel-nav-link ${active ? "active" : ""}`} href={href} title={label} aria-label={label} aria-current={active ? "page" : undefined}>
      <Icon size={15}/><span>{label}</span>
    </a>)}
  </nav><NotificationBell/></>;
}
