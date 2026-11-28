"use client";

import { SessionProvider } from "next-auth/react";
import OneSignalIdentity from "@/components/onesignal-identity";

export default function AuthSessionProvider({ children }: { children: React.ReactNode }) {
  return <SessionProvider><OneSignalIdentity/>{children}</SessionProvider>;
}
