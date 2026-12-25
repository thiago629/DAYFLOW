import Link from "next/link";
import { ERROR_MESSAGES, type ErrorCode } from "@/core/errors";
import { Badge, EmptyArt, type IconName, type Tone } from "./art";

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

export function PageHeader({ title, subtitle, action, icon, tone }: { title: string; subtitle?: string; action?: React.ReactNode; icon?: IconName; tone?: Tone }) {
  return (
    <header className="mb-5 flex items-start justify-between gap-3">
      {icon && <Badge icon={icon} tone={tone} size="lg" />}
      <div className="min-w-0 flex-1">
        <h1 className="h1">{title}</h1>
        {subtitle && <p className="muted mt-1">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

export function SubNav({ items, active }: { items: { href: string; label: string }[]; active: string }) {
  return (
    <nav aria-label="Secciones" className="mb-5 flex gap-1 overflow-x-auto rounded-2xl border border-line/70 bg-white/80 p-1 shadow-sm backdrop-blur">
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={i.href === active ? "page" : undefined}
          className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${i.href === active ? "bg-gradient-to-b from-[#3a8670] to-brand text-white shadow-sm" : "text-muted hover:bg-paper hover:text-ink"}`}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

export function Empty({ children, icon, tone }: { children: React.ReactNode; icon?: IconName; tone?: Tone }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-paper/50 px-4 py-6 text-center text-sm text-muted">
      {icon && <EmptyArt icon={icon} tone={tone} />}
      <p>{children}</p>
    </div>
  );
}

/** Cabecera de tarjeta con insignia de color, título y enlace opcional. */
export function SectionHead({ id, title, icon, tone, href, linkLabel }: { id?: string; title: string; icon: IconName; tone?: Tone; href?: string; linkLabel?: string }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      <Badge icon={icon} tone={tone} />
      <h2 id={id} className="h2 flex-1">{title}</h2>
      {href && <Link href={href} className="link text-sm">{linkLabel}</Link>}
    </div>
  );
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
