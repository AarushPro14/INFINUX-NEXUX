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
  root.dataset.emphasis = p.emphasis ?? "none";
  root.dataset.avatarBorder = p.avatarBorder ?? "none";
  const families: Record<string, string> = {
    infixo: "'Infixo Lines', Arial, sans-serif", arial: "Arial, Helvetica, sans-serif", georgia: "Georgia, serif", monospace: "ui-monospace, monospace",
    inter: "Inter, Arial, sans-serif", "open-sans": "'Open Sans', Arial, sans-serif", "dm-sans": "'DM Sans', Arial, sans-serif", "plus-jakarta": "'Plus Jakarta Sans', Arial, sans-serif", "space-grotesk": "'Space Grotesk', Arial, sans-serif",
    "ibm-plex-mono": "'IBM Plex Mono', monospace", "jetbrains-mono": "'JetBrains Mono', monospace", "source-code-pro": "'Source Code Pro', monospace", "roboto-mono": "'Roboto Mono', monospace", "cascadia-code": "'Cascadia Code', monospace", courier: "'Courier New', monospace",
    serif: "Georgia, 'Times New Roman', serif", times: "'Times New Roman', serif", palatino: "Palatino, 'Book Antiqua', serif", baskerville: "Baskerville, serif", garamond: "Garamond, serif", playfair: "'Playfair Display', Georgia, serif", merriweather: "Merriweather, Georgia, serif", lora: "Lora, Georgia, serif", cursive: "cursive", fantasy: "fantasy", comic: "'Comic Sans MS', cursive", verdana: "Verdana, sans-serif", tahoma: "Tahoma, sans-serif", trebuchet: "'Trebuchet MS', sans-serif", optima: "Optima, sans-serif",
  };
  const generic = p.font === "cursive" || p.font === "comic" ? "cursive" : p.font === "fantasy" ? "fantasy" : p.font === "display" ? "Impact, sans-serif" : p.font === "system-rounded" ? "'Arial Rounded MT Bold', 'Trebuchet MS', sans-serif" : p.font === "system-ui" ? "system-ui, sans-serif" : p.font === "monospace" || p.font?.includes("mono") || ["inconsolata", "lucida"].includes(p.font ?? "") ? "monospace" : `"${(p.font ?? "arial").replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase())}", Arial, sans-serif`;
  root.style.fontFamily = families[p.font ?? ""] ?? generic;
  document.body.style.fontFamily = families[p.font ?? ""] ?? generic;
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
