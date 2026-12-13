"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

type Preferences = Record<string, string>;
export function applyAppearance(p: Preferences) {
  const root = document.documentElement;
  root.dataset.theme = p.theme ?? "system";
  root.dataset.layout = p.layout ?? "comfortable";
  root.dataset.font = p.font ?? "infixo";
  root.dataset.weight = p.weight ?? "normal";
  root.dataset.italic = p.italic ?? "normal";
  root.dataset.avatarBorder = p.avatarBorder ?? "none";
}
export default function AppearanceProvider() {
  const pathname = usePathname();
  useEffect(() => {
    let active = true;
    void fetch("/api/profile", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(d => { if (active && d?.profile?.preferences) applyAppearance(d.profile.preferences); }).catch(() => undefined);
    const update = (event: Event) => applyAppearance((event as CustomEvent<Preferences>).detail);
    window.addEventListener("nexux-appearance", update);
    return () => { active = false; window.removeEventListener("nexux-appearance", update); };
  }, [pathname]);
  return null;
}
