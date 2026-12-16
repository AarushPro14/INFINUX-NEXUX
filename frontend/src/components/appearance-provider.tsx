"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

type Preferences = Record<string, string>;
const hostedFonts: Record<string, string> = {
  infixo:"Orbitron", "open-sans":"Open Sans", "dm-sans":"DM Sans", "plus-jakarta":"Plus Jakarta Sans", "inter-tight":"Inter Tight", "source-sans":"Source Sans 3", "pt-sans":"PT Sans", "fira-sans":"Fira Sans", "work-sans":"Work Sans", "space-grotesk":"Space Grotesk", "ibm-plex-sans":"IBM Plex Sans", "ibm-plex-mono":"IBM Plex Mono", "jetbrains-mono":"JetBrains Mono", "source-code-pro":"Source Code Pro", "roboto-mono":"Roboto Mono", "cascadia-code":"Azeret Mono", "playfair":"Playfair Display", "libre-baskerville":"Literata", "dm-serif":"DM Serif Display", "crimson-pro":"Crimson Pro", "barlow-condensed":"Barlow Condensed", "archivo-black":"Archivo Black", "system-rounded":"Comfortaa", "lucida":"Noto Sans", comic:"Comic Neue", cursive:"Caveat", fantasy:"Righteous", display:"Bungee", avenir:"Nunito Sans", "garamond":"EB Garamond", "baskerville":"Libre Baskerville", "palatino":"Alegreya", "optima":"GFS Didot", "trebuchet":"Cabin", "serif":"Noto Serif",
  roboto:"Roboto", lato:"Lato", poppins:"Poppins", montserrat:"Montserrat", nunito:"Nunito", raleway:"Raleway", ubuntu:"Ubuntu", rubik:"Rubik", manrope:"Manrope", outfit:"Outfit", inter:"Inter", quicksand:"Quicksand", mulish:"Mulish", karla:"Karla", archivo:"Archivo", barlow:"Barlow", lexend:"Lexend", urbanist:"Urbanist", figtree:"Figtree", inconsolata:"Inconsolata", merriweather:"Merriweather", lora:"Lora", cormorant:"Cormorant Garamond", spectral:"Spectral", bitter:"Bitter", oswald:"Oswald", anton:"Anton", bebas:"Bebas Neue", teko:"Teko",
};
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
    times: "'Times New Roman', serif", verdana: "Verdana, sans-serif", tahoma: "Tahoma, sans-serif", "system-ui": "system-ui, sans-serif",
  };
  const hostedFamily = hostedFonts[p.font ?? ""];
  if (hostedFamily) {
    let fontLink = document.getElementById("nexux-selected-font") as HTMLLinkElement | null;
    if (!fontLink) { fontLink = document.createElement("link"); fontLink.id = "nexux-selected-font"; fontLink.rel = "stylesheet"; document.head.append(fontLink); }
    fontLink.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(hostedFamily).replace(/%20/g, "+")}&display=swap`;
  } else document.getElementById("nexux-selected-font")?.remove();
  const generic = p.font === "cursive" || p.font === "comic" ? "cursive" : p.font === "fantasy" ? "fantasy" : p.font === "display" ? "Impact, sans-serif" : p.font === "system-rounded" ? "'Arial Rounded MT Bold', 'Trebuchet MS', sans-serif" : p.font === "system-ui" ? "system-ui, sans-serif" : p.font === "monospace" || p.font?.includes("mono") || ["inconsolata", "lucida"].includes(p.font ?? "") ? "monospace" : `"${(p.font ?? "arial").replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase())}", Arial, sans-serif`;
  const family = hostedFamily ? `"${hostedFamily}", Arial, sans-serif` : families[p.font ?? ""] ?? generic;
  root.style.fontFamily = family;
  document.body.style.fontFamily = family;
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
