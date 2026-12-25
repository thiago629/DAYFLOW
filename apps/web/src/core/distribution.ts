import QRCode from "qrcode";
import { z } from "zod";
import type { Database, Sql } from "./db/database";
import { DomainError } from "./errors";

/**
 * Distribución de DAYFLOW: origen público, campañas UTM (agregadas, sin datos personales) y QR.
 * El destino de un QR SIEMPRE es el origen configurado + una ruta de la lista aprobada:
 * no hay redirecciones abiertas ni URLs arbitrarias.
 */
export const APPROVED_DESTINATIONS = ["/download", "/register", "/login"] as const;
export type Destination = (typeof APPROVED_DESTINATIONS)[number];

export interface PublicOrigin { origin: string; production: boolean; reason?: string }

/** Origen público a partir de APP_URL. Sin dominio HTTPS configurado → «staging», nunca se inventa uno. */
export function publicOrigin(env: Record<string, string | undefined> = process.env): PublicOrigin {
  const raw = env.APP_URL?.trim();
  if (!raw) return { origin: "http://localhost:3000", production: false, reason: "APP_URL no está configurada" };
  let u: URL;
  try { u = new URL(raw); } catch { return { origin: "http://localhost:3000", production: false, reason: "APP_URL no es una URL válida" }; }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) || u.hostname.endsWith(".localhost");
  if (u.protocol !== "https:" || local) return { origin: u.origin, production: false, reason: local ? "APP_URL apunta a este ordenador" : "APP_URL no usa HTTPS" };
  return { origin: u.origin, production: true };
}

const utmPart = z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{1,40}$/);
export const utmSchema = z.object({
  source: utmPart, medium: utmPart, campaign: utmPart, content: utmPart.optional(),
});
export type Utm = z.infer<typeof utmSchema>;

/** Lee UTM de una query; valores inválidos se ignoran (nunca se guardan textos libres). */
export function readUtm(q: Record<string, string | string[] | undefined>): Utm | null {
  const one = (k: string) => { const v = q[k]; return Array.isArray(v) ? v[0] : v; };
  const r = utmSchema.safeParse({ source: one("utm_source"), medium: one("utm_medium"), campaign: one("utm_campaign"), content: one("utm_content") || undefined });
  return r.success ? r.data : null;
}

export function utmQuery(u: Utm | null): string {
  if (!u) return "";
  const p = new URLSearchParams({ utm_source: u.source, utm_medium: u.medium, utm_campaign: u.campaign });
  if (u.content) p.set("utm_content", u.content);
  return `?${p}`;
}

async function bump(db: Database, u: Utm | null, col: "visits" | "signups") {
  const k = u ?? { source: "", medium: "", campaign: "direct", content: undefined };
  await db.asSystem((sql) => sql.query(
    `insert into public.campaign_stats(source, medium, campaign, content, ${col}) values ($1,$2,$3,$4,1)
     on conflict (day, source, medium, campaign, content) do update set ${col} = public.campaign_stats.${col} + 1`,
    [k.source, k.medium, k.campaign, k.content ?? ""]));
}
export const recordVisit = (db: Database, u: Utm | null) => bump(db, u, "visits");
export const recordSignup = (db: Database, u: Utm | null) => bump(db, u, "signups");

// ───────── Administración ─────────
/** Administradores: lista de emails en DAYFLOW_ADMIN_EMAILS (servidor). Sin lista, nadie es admin. */
export async function isAdmin(db: Database, userId: string, env: Record<string, string | undefined> = process.env): Promise<boolean> {
  const list = (env.DAYFLOW_ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!list.length) return false;
  const r = await db.asSystem((sql) => sql.query<{ email: string }>(`select lower(email) as email from auth.users where id = $1`, [userId]));
  return Boolean(r.rows[0] && list.includes(r.rows[0].email));
}
export async function requireAdmin(db: Database, userId: string) {
  if (!(await isAdmin(db, userId))) throw new DomainError("FORBIDDEN");
}

export const campaignInput = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_-]{1,39}$/),
  name: z.string().trim().min(1).max(80),
  destination: z.enum(APPROVED_DESTINATIONS),
  source: utmPart, medium: utmPart, campaign: utmPart,
  content: z.string().trim().toLowerCase().optional().transform((v) => v || undefined).pipe(utmPart.optional()),
});

export interface Campaign { id: string; slug: string; name: string; destination: Destination; utm_source: string; utm_medium: string; utm_campaign: string; utm_content: string | null; created_at: string }

export const PRESET_CAMPAIGNS: z.input<typeof campaignInput>[] = [
  { slug: "dayflow_flyer", name: "Folleto A5", destination: "/download", source: "flyer", medium: "print", campaign: "dayflow_launch" },
  { slug: "dayflow_poster", name: "Póster A4", destination: "/download", source: "poster", medium: "print", campaign: "dayflow_launch" },
  { slug: "dayflow_instagram", name: "Instagram", destination: "/download", source: "instagram", medium: "social", campaign: "dayflow_launch" },
  { slug: "dayflow_tiktok", name: "TikTok", destination: "/download", source: "tiktok", medium: "social", campaign: "dayflow_launch" },
  { slug: "dayflow_partners", name: "Colaboradores", destination: "/download", source: "partners", medium: "referral", campaign: "dayflow_launch" },
];

export async function createCampaign(db: Database, userId: string, input: unknown): Promise<string> {
  await requireAdmin(db, userId);
  const c = campaignInput.parse(input);
  const r = await db.asSystem((sql) => sql.query<{ id: string }>(
    `insert into public.qr_campaigns(slug, name, destination, utm_source, utm_medium, utm_campaign, utm_content, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (slug) do nothing returning id`,
    [c.slug, c.name, c.destination, c.source, c.medium, c.campaign, c.content ?? null, userId]));
  if (!r.rows[0]) throw new DomainError("CONFLICT");
  return r.rows[0].id;
}

export async function ensurePresets(db: Database, userId: string) {
  await requireAdmin(db, userId);
  for (const p of PRESET_CAMPAIGNS) await createCampaign(db, userId, p).catch(() => undefined);
}

export async function listCampaigns(db: Database, userId: string) {
  await requireAdmin(db, userId);
  return db.asSystem(async (sql: Sql) => {
    const c = await sql.query<Campaign>(`select id, slug, name, destination, utm_source, utm_medium, utm_campaign, utm_content, created_at::text from public.qr_campaigns order by created_at`);
    const s = await sql.query<{ source: string; medium: string; campaign: string; content: string; visits: number; signups: number }>(
      `select source, medium, campaign, content, sum(visits)::int as visits, sum(signups)::int as signups from public.campaign_stats group by 1,2,3,4`);
    return { campaigns: c.rows, stats: s.rows };
  });
}

export async function getCampaign(db: Database, userId: string, slug: string): Promise<Campaign> {
  await requireAdmin(db, userId);
  const r = await db.asSystem((sql) => sql.query<Campaign>(
    `select id, slug, name, destination, utm_source, utm_medium, utm_campaign, utm_content, created_at::text from public.qr_campaigns where slug = $1`, [slug]));
  if (!r.rows[0]) throw new DomainError("NOT_FOUND");
  return r.rows[0];
}

export async function deleteCampaign(db: Database, userId: string, slug: string) {
  await requireAdmin(db, userId);
  await db.asSystem((sql) => sql.query(`delete from public.qr_campaigns where slug = $1`, [slug]));
}

// ───────── QR ─────────
/** URL final del QR: origen configurado + destino aprobado + UTM validados. */
export function campaignUrl(c: Pick<Campaign, "destination" | "utm_source" | "utm_medium" | "utm_campaign" | "utm_content">, origin = publicOrigin().origin): string {
  if (!APPROVED_DESTINATIONS.includes(c.destination)) throw new DomainError("VALIDATION_FAILED");
  const u = new URL(c.destination, origin);
  u.search = utmQuery({ source: c.utm_source, medium: c.utm_medium, campaign: c.utm_campaign, content: c.utm_content ?? undefined });
  if (u.origin !== new URL(origin).origin) throw new DomainError("VALIDATION_FAILED");
  return u.toString();
}

const QR_OPTS = { errorCorrectionLevel: "Q" as const, margin: 4 }; // corrección 25 % + zona tranquila de 4 módulos

export function qrSvg(url: string, opts: { transparent?: boolean } = {}): Promise<string> {
  return QRCode.toString(url, { ...QR_OPTS, type: "svg", color: { dark: "#111827", light: opts.transparent ? "#0000" : "#ffffff" } });
}
export function qrPng(url: string, opts: { size?: number; transparent?: boolean } = {}): Promise<Buffer> {
  return QRCode.toBuffer(url, { ...QR_OPTS, type: "png", width: opts.size ?? 2048, color: { dark: "#111827", light: opts.transparent ? "#0000" : "#ffffff" } });
}
