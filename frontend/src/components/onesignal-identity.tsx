"use client";

import { useSession } from "next-auth/react";
import { useEffect } from "react";
import { initializeOneSignalWeb } from "@/lib/onesignal-web";

export default function OneSignalIdentity() {
  const { data: session, status } = useSession();
  const userId = session?.user?.id;

  useEffect(() => {
    if (status !== "authenticated" || !userId) return;
    void (async () => {
      try {
        if (window.WebToApk?.setOneSignalUser) return;
        const response = await fetch("/api/push", { cache: "no-store" });
        if (!response.ok) return;
        const { oneSignalAppId } = await response.json();
        if (!oneSignalAppId) return;
        const oneSignal = await initializeOneSignalWeb(oneSignalAppId);
        await oneSignal.login(userId);
      } catch { /* Push setup can be retried from notification settings. */ }
    })();
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts++;
      if (window.WebToApk?.setOneSignalUser) {
        window.WebToApk.setOneSignalUser(userId);
        window.clearInterval(timer);
      } else if (attempts >= 30) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [status, userId]);

  return null;
}
