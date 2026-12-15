"use client";

import { useSession } from "next-auth/react";
import { useEffect } from "react";

export default function OneSignalIdentity() {
  const { data: session, status } = useSession();
  const userId = session?.user?.id;

  useEffect(() => {
    if (status === "unauthenticated") {
      window.NexuxNative?.setOneSignalUser?.("");
      window.WebToApk?.setOneSignalUser?.("");
      return;
    }
    if (status !== "authenticated" || !userId) return;
    const syncIdentity = () =>
      window.NexuxNative?.setOneSignalUser?.(userId) ?? window.WebToApk?.setOneSignalUser?.(userId) ?? false;
    if (syncIdentity()) return;
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts++;
      if (syncIdentity()) {
        window.clearInterval(timer);
      } else if (attempts >= 120) window.clearInterval(timer);
    }, 500);
    const retryWhenActive = () => { if (document.visibilityState === "visible") syncIdentity(); };
    window.addEventListener("focus", retryWhenActive);
    window.addEventListener("pageshow", retryWhenActive);
    document.addEventListener("visibilitychange", retryWhenActive);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", retryWhenActive); window.removeEventListener("pageshow", retryWhenActive); document.removeEventListener("visibilitychange", retryWhenActive); };
  }, [status, userId]);

  return null;
}
