import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import sharp from "sharp";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import type { Database } from "@/core/db/database";
import { testDatabase } from "./db";
import * as auth from "@/core/auth";
import { toDomainError } from "@/core/errors";
import * as planner from "@/core/domain/planner";
import { todayISO } from "@/core/domain/common";
import {
  campaignUrl, createCampaign, getCampaign, isAdmin, listCampaigns, publicOrigin, qrPng, qrSvg, readUtm, recordSignup, recordVisit,
} from "@/core/distribution";
import { runPushCycle, saveSubscription, type Sender } from "@/core/push";
import manifest from "@/app/manifest";

// Datos ficticios de prueba (dominio reservado example.test).
let db: Database;
let admin: string, ana: string, beto: string;
const expectCode = async (p: Promise<unknown>, code: string) => {
  try { await p; } catch (e) { expect(toDomainError(e).code).toBe(code); return; }
  throw new Error(`Se esperaba ${code}`);
};

/** Decodifica un PNG (opcionalmente con transparencia) con un lector de QR independiente. */
async function decodePng(buf: Buffer): Promise<string | null> {
  const flat = await sharp(buf).flatten({ background: "#ffffff" }).png().toBuffer();
  const png = PNG.sync.read(flat);
  return jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data ?? null;
}

beforeAll(async () => {
  db = await testDatabase();
  admin = await auth.register(db, { email: "admin7@example.test", password: "contraseña-segura-1", displayName: "Admin" });
  ana = await auth.register(db, { email: "ana7@example.test", password: "contraseña-segura-2", displayName: "Ana" });
  beto = await auth.register(db, { email: "beto7@example.test", password: "contraseña-segura-3", displayName: "Beto" });
  process.env.DAYFLOW_ADMIN_EMAILS = "Admin7@example.test";
});
afterAll(async () => { delete process.env.DAYFLOW_ADMIN_EMAILS; await db.close(); });

describe("origen público", () => {
  it("sin APP_URL o sin HTTPS es staging; con HTTPS y dominio es producción", () => {
    expect(publicOrigin({}).production).toBe(false);
    expect(publicOrigin({ APP_URL: "http://dayflow.example" }).production).toBe(false);
    expect(publicOrigin({ APP_URL: "https://localhost:3000" }).production).toBe(false);
    expect(publicOrigin({ APP_URL: "no es url" }).production).toBe(false);
    expect(publicOrigin({ APP_URL: "https://dayflow.example/algo" })).toEqual({ origin: "https://dayflow.example", production: true });
  });
});

describe("campañas", () => {
  it("UTM: solo valores seguros; el resto se ignora", () => {
    expect(readUtm({ utm_source: "Flyer", utm_medium: "print", utm_campaign: "launch" })).toEqual({ source: "flyer", medium: "print", campaign: "launch" });
    expect(readUtm({ utm_source: "<script>", utm_medium: "print", utm_campaign: "x" })).toBeNull();
    expect(readUtm({ utm_source: "a@b.com", utm_medium: "print", utm_campaign: "x" })).toBeNull();
    expect(readUtm({})).toBeNull();
  });

  it("solo los administradores crean campañas; el resto recibe FORBIDDEN", async () => {
    expect(await isAdmin(db, admin)).toBe(true);
    expect(await isAdmin(db, ana)).toBe(false);
    expect(await isAdmin(db, ana, {})).toBe(false);
    await expectCode(createCampaign(db, ana, { slug: "x_x", name: "X", destination: "/download", source: "a", medium: "b", campaign: "c" }), "FORBIDDEN");
    await createCampaign(db, admin, { slug: "dayflow_flyer", name: "Folleto", destination: "/download", source: "flyer", medium: "print", campaign: "dayflow_launch" });
    await expectCode(createCampaign(db, admin, { slug: "dayflow_flyer", name: "Otra", destination: "/download", source: "a", medium: "b", campaign: "c" }), "CONFLICT");
  });

  it("no se aceptan destinos fuera de la lista aprobada (sin redirecciones abiertas)", async () => {
    await expect(createCampaign(db, admin, { slug: "malo", name: "M", destination: "https://evil.example", source: "a", medium: "b", campaign: "c" })).rejects.toThrow();
    await expect(createCampaign(db, admin, { slug: "malo2", name: "M", destination: "//evil.example", source: "a", medium: "b", campaign: "c" })).rejects.toThrow();
    expect(() => campaignUrl({ destination: "//evil.example" as "/download", utm_source: "a", utm_medium: "b", utm_campaign: "c", utm_content: null }, "https://dayflow.example")).toThrow();
  });

  it("estadísticas agregadas: visitas y altas por campaña, sin acceso para usuarios", async () => {
    const u = { source: "flyer", medium: "print", campaign: "dayflow_launch" };
    await recordVisit(db, u); await recordVisit(db, u); await recordSignup(db, u); await recordVisit(db, null);
    const { stats } = await listCampaigns(db, admin);
    const row = stats.find((s) => s.source === "flyer")!;
    expect(row).toMatchObject({ visits: 2, signups: 1 });
    expect(stats.find((s) => s.campaign === "direct")!.visits).toBe(1);
    await expect(db.asUser(ana, (sql) => sql.query("select * from public.campaign_stats"))).rejects.toThrow();
    await expect(db.asUser(ana, (sql) => sql.query("select * from public.qr_campaigns"))).rejects.toThrow();
  });
});

describe("QR", () => {
  const ORIGIN = "https://dayflow.example";

  it("el PNG decodifica exactamente la URL de la campaña con sus UTM", async () => {
    const c = await getCampaign(db, admin, "dayflow_flyer");
    const url = campaignUrl(c, ORIGIN);
    expect(url).toBe("https://dayflow.example/download?utm_source=flyer&utm_medium=print&utm_campaign=dayflow_launch");
    expect(await decodePng(await qrPng(url))).toBe(url);
  });

  it("el PNG transparente y el SVG (rasterizado) también se leen", async () => {
    const url = "https://dayflow.example/download?utm_source=poster&utm_medium=print&utm_campaign=dayflow_launch&utm_content=a4";
    expect(await decodePng(await qrPng(url, { transparent: true, size: 800 }))).toBe(url);
    const svg = await qrSvg(url);
    expect(svg.startsWith("<svg")).toBe(true);
    const raster = await sharp(Buffer.from(svg), { density: 300 }).resize(900).png().toBuffer();
    expect(await decodePng(raster)).toBe(url);
  });

  it("la URL decodificada resuelve a una ruta aprobada del mismo origen", async () => {
    const decoded = await decodePng(await qrPng(campaignUrl(await getCampaign(db, admin, "dayflow_flyer"), ORIGIN)));
    const u = new URL(decoded!);
    expect(u.origin).toBe(ORIGIN);
    expect(u.pathname).toBe("/download");
    expect(readUtm(Object.fromEntries(u.searchParams))).toEqual({ source: "flyer", medium: "print", campaign: "dayflow_launch" });
  });
});

describe("Web Push", () => {
  const sub = (n: string) => ({ endpoint: `https://push.example.test/${n}`, keys: { p256dh: "BNcR1d2a3b4c5d6e7f8g9h0", auth: "abcdefghij" } });

  it("cada usuario solo ve sus suscripciones; un endpoint reutilizado pasa al nuevo usuario", async () => {
    await db.asUser(ana, (sql) => saveSubscription(sql, { userId: ana }, sub("ana")));
    await db.asUser(beto, (sql) => saveSubscription(sql, { userId: beto }, sub("compartido")));
    const visto = await db.asUser(beto, (sql) => sql.query<{ endpoint: string }>("select endpoint from public.push_subscriptions"));
    expect(visto.rows.map((r) => r.endpoint)).toEqual(["https://push.example.test/compartido"]);
    await expect(db.asUser(beto, (sql) => saveSubscription(sql, { userId: beto }, { endpoint: "http://inseguro", keys: sub("x").keys }))).rejects.toThrow();
  });

  it("el ciclo envía cada aviso una vez y borra suscripciones caducadas (410)", async () => {
    await db.asUser(ana, (sql) => planner.createTask(sql, { userId: ana }, { scope: "personal", title: "Llamar al banco", dueDate: todayISO("Europe/Madrid") }));
    await db.asUser(ana, (sql) => saveSubscription(sql, { userId: ana }, sub("ana-caducada")));
    const sent: string[] = [];
    const send: Sender = async (s, payload) => {
      if (s.endpoint.endsWith("caducada")) throw Object.assign(new Error("gone"), { statusCode: 410 });
      sent.push(`${s.endpoint}|${JSON.parse(payload).body}`);
    };
    const r1 = await runPushCycle(db, send);
    expect(sent).toContain("https://push.example.test/ana|Vence hoy: Llamar al banco");
    expect(sent.some((x) => x.includes("compartido") && x.includes("banco"))).toBe(false); // nunca a otra cuenta
    expect(r1.removed).toBe(1);
    const before = sent.length;
    await runPushCycle(db, send);
    expect(sent.length).toBe(before); // sin duplicados
  });
});

describe("manifest e iconos", () => {
  it("campos obligatorios y los iconos existen con su tamaño real", async () => {
    const m = manifest();
    expect(m).toMatchObject({ name: "DAYFLOW", short_name: "DAYFLOW", display: "standalone", start_url: expect.stringMatching(/^\//), scope: "/", id: expect.any(String) });
    const pngs = m.icons!.filter((i) => i.type === "image/png");
    expect(pngs.some((i) => i.purpose === "maskable" && i.sizes === "512x512")).toBe(true);
    expect(pngs.some((i) => i.purpose === "any" && i.sizes === "192x192")).toBe(true);
    for (const i of [...pngs, { src: "/icons/apple-touch-icon.png", sizes: "180x180" }]) {
      const file = `public${i.src}`;
      expect(existsSync(file)).toBe(true);
      const meta = await sharp(file).metadata();
      expect(`${meta.width}x${meta.height}`).toBe(i.sizes);
    }
  });
});
