import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DAYFLOW",
    short_name: "DAYFLOW",
    description: "Tu día, tu casa y tu familia, organizados.",
    start_url: "/today",
    display: "standalone",
    background_color: "#f7f7f4",
    theme_color: "#2f6f5e",
    lang: "es-ES",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
