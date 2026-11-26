import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "INFINUX NEXUX",
    short_name: "NEXUX",
    description: "A private business workspace by Aarushi Infotech.",
    start_url: "/continue",
    scope: "/",
    display: "standalone",
    background_color: "#06090d",
    theme_color: "#06090d",
    categories: ["business", "productivity"],
    icons: [
      {
        src: "/app-icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/app-icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
