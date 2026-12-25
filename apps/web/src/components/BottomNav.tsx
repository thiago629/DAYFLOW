"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/today", label: "Hoy", icon: "M12 3v2m0 14v2m9-9h-2M5 12H3m15.4-6.4-1.4 1.4M7 17l-1.4 1.4m12.8 0L17 17M7 7 5.6 5.6M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" },
  { href: "/plan", label: "Plan", icon: "M8 3v3m8-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" },
  { href: "/lists", label: "Listas", icon: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" },
  { href: "/home", label: "Casa", icon: "M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1v-9.5Z" },
  { href: "/profile", label: "Perfil", icon: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 20a8 8 0 0 1 16 0" },
];

export function BottomNav() {
  const path = usePathname();
  return (
    <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)] md:static md:border-0 md:bg-transparent md:pb-0">
      <ul className="mx-auto flex max-w-2xl justify-around md:flex-col md:gap-1">
        {ITEMS.map((it) => {
          const active = path === it.href || path.startsWith(`${it.href}/`);
          return (
            <li key={it.href} className="flex-1 md:flex-none">
              <Link href={it.href} aria-current={active ? "page" : undefined}
                className={`group flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition md:flex-row md:gap-3 md:rounded-xl md:px-3 md:py-2.5 md:text-sm ${active ? "text-brand md:bg-white md:shadow-sm" : "text-muted hover:text-ink md:hover:bg-white/60"}`}>
                <svg aria-hidden viewBox="0 0 24 24" className={`size-6 rounded-lg p-0.5 transition md:size-7 md:p-1 ${active ? "bg-brand-soft" : ""}`} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={it.icon} /></svg>
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
