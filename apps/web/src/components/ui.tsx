import Link from "next/link";
import { ERROR_MESSAGES, type ErrorCode } from "@/core/errors";

export function ErrorBanner({ code }: { code?: string | string[] }) {
  const c = Array.isArray(code) ? code[0] : code;
  if (!c) return null;
  const msg = ERROR_MESSAGES[c as ErrorCode] ?? ERROR_MESSAGES.INTERNAL;
  return <p role="alert" className="mb-4 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{msg}</p>;
}

export function Notice({ children, tone = "ok" }: { children: React.ReactNode; tone?: "ok" | "warn" }) {
  return (
    <p role="status" className={`mb-4 rounded-xl px-3 py-2 text-sm ${tone === "ok" ? "bg-brand-soft text-brand" : "bg-warn-soft text-warn"}`}>
      {children}
    </p>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <header className="mb-5 flex items-start justify-between gap-3">
      <div>
        <h1 className="h1">{title}</h1>
        {subtitle && <p className="muted mt-1">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

export function SubNav({ items, active }: { items: { href: string; label: string }[]; active: string }) {
  return (
    <nav aria-label="Secciones" className="mb-5 flex gap-1 overflow-x-auto rounded-xl bg-white p-1 border border-line">
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={i.href === active ? "page" : undefined}
          className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${i.href === active ? "bg-brand text-white" : "text-muted hover:text-ink"}`}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">{children}</p>;
}

export function ScopeSelect({ households, name = "scope", defaultValue }: { households: { id: string; name: string }[]; name?: string; defaultValue?: string }) {
  if (!households.length) return <input type="hidden" name={name} value="personal" />;
  return (
    <select name={name} defaultValue={defaultValue ?? households[0]!.id} className="input" aria-label="Para quién">
      <option value="personal">Solo para mí</option>
      {households.map((h) => <option key={h.id} value={h.id}>Hogar · {h.name}</option>)}
    </select>
  );
}

export function ScopeTag({ householdId, households }: { householdId: string | null; households: { id: string; name: string }[] }) {
  if (!householdId) return <span className="chip">Personal</span>;
  const h = households.find((x) => x.id === householdId);
  return <span className="chip bg-brand-soft text-brand">{h ? h.name : "Hogar"}</span>;
}

export const fmtDate = (iso: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
  new Intl.DateTimeFormat("es-ES", { ...opts, timeZone: "UTC" }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));

export const fmtTime = (isoUtc: string, tz: string) =>
  new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(isoUtc));
