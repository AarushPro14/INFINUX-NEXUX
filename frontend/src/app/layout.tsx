import type { Metadata, Viewport } from "next";
import "./globals.css";
import AuthSessionProvider from "@/components/auth-session-provider";
import AppearanceProvider from "@/components/appearance-provider";

export const metadata: Metadata = {
  title: "INFINUX NEXUX",
  description: "A private business workspace by Aarushi Infotech.",
  applicationName: "INFINUX NEXUX",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "INFINUX NEXUX",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#06090d",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body><AuthSessionProvider><AppearanceProvider/>{children}</AuthSessionProvider></body>
    </html>
  );
}
