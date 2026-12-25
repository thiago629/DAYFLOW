import type { Metadata, Viewport } from "next";
import "./globals.css";
import { RegisterSW } from "@/components/RegisterSW";
import { OfflineBanner } from "@/components/OfflineBanner";

export const metadata: Metadata = {
  title: { default: "DAYFLOW", template: "%s · DAYFLOW" },
  description: "Tu día, tu casa y tu familia, organizados en un solo lugar.",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" }, { url: "/icons/favicon-16.png", sizes: "16x16", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: { capable: true, title: "DAYFLOW", statusBarStyle: "default" },
  applicationName: "DAYFLOW",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#2f6f5e" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body className="min-h-dvh antialiased"><OfflineBanner />{children}<RegisterSW /></body>
    </html>
  );
}
