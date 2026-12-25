import type { MetadataRoute } from "next";

/** Manifest de la PWA. Rutas relativas al origen: sirve igual en local, staging o el dominio definitivo. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/today",
    name: "DAYFLOW",
    short_name: "DAYFLOW",
    description: "Tu día, tu casa y tu familia, organizados: tareas, calendario, comidas, listas, inventario, presupuesto y entrenos.",
    start_url: "/today?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#f7f7f4",
    theme_color: "#2f6f5e",
    lang: "es-ES",
    dir: "ltr",
    categories: ["productivity", "lifestyle", "food", "health", "finance"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
    shortcuts: [
      { name: "Hoy", url: "/today?source=shortcut", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Listas", url: "/lists?source=shortcut", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Asistente", url: "/assistant?source=shortcut", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
