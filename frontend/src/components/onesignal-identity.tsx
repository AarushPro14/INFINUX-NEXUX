"use client";

import { useSession } from "next-auth/react";
import { useEffect } from "react";

export default function OneSignalIdentity() {
  const { data: session, status } = useSession();
  const userId = session?.user?.id;

  useEffect(() => {
    if (status !== "authenticated" || !userId) return;
    if (window.WebToApk?.setOneSignalUser) window.WebToApk.setOneSignalUser(userId);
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
