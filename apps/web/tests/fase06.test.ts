import { beforeAll, afterAll, afterEach, describe, it, expect } from "vitest";
import type { Database, Sql } from "@/core/db/database";
import { testDatabase } from "./db";
import * as auth from "@/core/auth";
import { toDomainError } from "@/core/errors";
import * as hh from "@/core/domain/households";
import * as planner from "@/core/domain/planner";
import { generateReminders, latestChange, listNotifications } from "@/core/domain/notifications";
import { decideProposal, listProposals, listUndoable, undoProposal } from "@/core/life-sync/engine";
import { __setAiClientForTests, type AiClient } from "@/core/ai/gateway";
import { justTell } from "@/core/assistant/just-tell";
import { scanImage, validateImage } from "@/core/assistant/scan";
import { todayISO } from "@/core/domain/common";

// Datos de prueba ficticios (dominio reservado example.test). La IA se sustituye por un doble SOLO en tests.
let db: Database;
let ana: string, beto: string, carla: string, home: string;
const TZ = "Europe/Madrid";
const as = <T,>(u: string, fn: (sql: Sql) => Promise<T>) => db.asUser(u, fn);
const expectCode = async (p: Promise<unknown>, code: string) => {
  try { await p; } catch (e) { expect(toDomainError(e).code).toBe(code); return; }
  throw new Error(`Se esperaba ${code}`);
};
const outbox: { to: string; subject: string; text: string }[] = [];
const send = async (to: string, subject: string, text: string) => { outbox.push({ to, subject, text }); };
const lastToken = (kind: "verify" | "reset") => {
  const m = [...outbox].reverse().find((x) => x.text.includes(`/${kind}/`));
  return m ? m.text.match(new RegExp(`/${kind}/([A-Za-z0-9_-]+)`))![1]! : null;
};
const fakeAi = (output: unknown): AiClient => ({
  messages: {
    create: async () => { throw new Error("not used"); },
    parse: async () => ({ id: "x", type: "message", role: "assistant", model: "test", content: [], stop_reason: "end_turn", stop_sequence: null, usage: {} as never, parsed_output: output }) as never,
  },
});

beforeAll(async () => {
  db = await testDatabase();
  ana = await auth.register(db, { email: "ana6@example.test", password: "contraseña-segura-1", displayName: "Ana" });
  beto = await auth.register(db, { email: "beto6@example.test", password: "contraseña-segura-2", displayName: "Beto" });
  carla = await auth.register(db, { email: "carla6@example.test", password: "contraseña-segura-3", displayName: "Carla" });
  home = await as(ana, (sql) => hh.createHousehold(sql, { userId: ana }, { name: "Casa" }));
  const { token } = await as(ana, (sql) => hh.createInvitation(sql, { userId: ana }, { householdId: home }));
  await as(beto, (sql) => hh.acceptInvitation(sql, { userId: beto }, token));
});
afterAll(async () => db.close());
afterEach(() => __setAiClientForTests(null));

describe("verificación de email", () => {
  it("el enlace confirma el email una sola vez", async () => {
    expect(await auth.isEmailVerified(db, ana)).toBe(false);
    await auth.sendVerificationEmail(db, ana, "http://localhost:3000", send);
    const token = lastToken("verify")!;
    expect(outbox.at(-1)!.to).toBe("ana6@example.test");
    await auth.verifyEmail(db, token);
    expect(await auth.isEmailVerified(db, ana)).toBe(true);
    await expectCode(auth.verifyEmail(db, token), "INVITATION_INVALID");
  });
  it("pedir otro enlace invalida el anterior", async () => {
    await auth.sendVerificationEmail(db, beto, "http://x", send);
    const first = lastToken("verify")!;
    await auth.sendVerificationEmail(db, beto, "http://x", send);
    const second = lastToken("verify")!;
    expect(second).not.toBe(first);
    await expectCode(auth.verifyEmail(db, first), "INVITATION_INVALID");
    await auth.verifyEmail(db, second);
  });
});

describe("recuperación de contraseña", () => {
  it("un email desconocido no envía nada ni revela nada", async () => {
    const n = outbox.length;
    await auth.requestPasswordReset(db, "nadie@example.test", "http://x", send);
    expect(outbox.length).toBe(n);
  });
  it("restablecer cambia la contraseña, cierra sesiones y el enlace es de un solo uso", async () => {
    const { token: session } = await auth.login(db, { email: "carla6@example.test", password: "contraseña-segura-3" }, "t");
    await auth.requestPasswordReset(db, "Carla6@Example.test", "http://x", send);
    const token = lastToken("reset")!;
    expect(await auth.resetTokenValid(db, token)).toBe(true);
    await expect(auth.resetPassword(db, token, "corta")).rejects.toThrow();
    await auth.resetPassword(db, token, "nueva-contraseña-larga");
    expect(await auth.getSessionUserId(db, session)).toBeNull();
    await expectCode(auth.login(db, { email: "carla6@example.test", password: "contraseña-segura-3" }, "t"), "UNAUTHENTICATED");
    const ok = await auth.login(db, { email: "carla6@example.test", password: "nueva-contraseña-larga" }, "t");
    expect(ok.userId).toBe(carla);
    await expectCode(auth.resetPassword(db, token, "otra-contraseña-larga"), "INVITATION_INVALID");
    expect(await auth.isEmailVerified(db, carla)).toBe(true); // demostró controlar el email
  });
  it("máximo 3 solicitudes por hora y email", async () => {
    const n = outbox.length;
    for (let i = 0; i < 5; i++) await auth.requestPasswordReset(db, "beto6@example.test", "http://x", send);
    expect(outbox.length - n).toBe(3);
  });
});

describe("tiempo real: marcas de cambio", () => {
  it("un cambio en el hogar lo ven los miembros; uno personal, solo su dueño; los ajenos nada", async () => {
    const before = await as(beto, (sql) => latestChange(sql));
    await as(ana, (sql) => planner.createTask(sql, { userId: ana }, { scope: home, title: "Bajar la basura" }));
    const afterHome = await as(beto, (sql) => latestChange(sql));
    expect(afterHome).not.toBe(before);
    await as(ana, (sql) => planner.createTask(sql, { userId: ana }, { scope: "personal", title: "Algo mío" }));
    expect(await as(beto, (sql) => latestChange(sql))).toBe(afterHome);
    expect(await as(carla, (sql) => latestChange(sql))).toBeNull();
  });
});

describe("avisos", () => {
  it("genera avisos reales, sin duplicados y solo para su usuario", async () => {
    const today = todayISO(TZ);
    await as(beto, (sql) => planner.createTask(sql, { userId: beto }, { scope: "personal", title: "Pagar recibo", dueDate: today }));
    await as(beto, (sql) => generateReminders(sql, { userId: beto }, TZ));
    await as(beto, (sql) => generateReminders(sql, { userId: beto }, TZ));
    const mine = await as(beto, (sql) => listNotifications(sql));
    expect(mine.filter((n) => n.title === "Vence hoy: Pagar recibo")).toHaveLength(1);
    const others = await as(carla, (sql) => listNotifications(sql));
    expect(others.some((n) => n.title.includes("Pagar recibo"))).toBe(false);
  });
});

describe("JUST TELL DAYFLOW", () => {
  const today = todayISO(TZ);
  const output = {
    reply: "Te propongo una tarea, un evento, la compra y un gasto.",
    tasks: [{ title: "Llamar al fontanero", due_date: today, priority: 2 }],
    events: [{ title: "Dentista", start: "2027-05-10T10:00", end: "2027-05-10T11:00" }, { title: "Mal", start: "2027-05-10T12:00", end: "2027-05-10T11:00" }],
    shopping_items: ["leche", "pan"],
    expenses: [{ amount_eur: 23.4, merchant: "Súper", category: "food", date: today }],
    workouts: [],
  };

  it("sin clave de IA no hay respuesta simulada", async () => {
    await expectCode(as(ana, (sql) => justTell(sql, { userId: ana }, { text: "mañana dentista", scope: "personal", tz: TZ })), "AI_UNAVAILABLE");
  });

  it("crea una propuesta; nada se guarda hasta aceptarla; el ámbito lo fija el servidor", async () => {
    __setAiClientForTests(fakeAi(output));
    const r = await as(ana, (sql) => justTell(sql, { userId: ana }, { text: "cosas", scope: home, tz: TZ }));
    expect(r.proposalId).toBeTruthy();
    const p = (await as(ana, (sql) => listProposals(sql))).find((x) => x.id === r.proposalId)!;
    const ops = (p.changes as { op: string; scope?: string }[]).map((c) => c.op);
    expect(ops).toEqual(["task.create", "event.create", "list.add_items", "expense.create"]); // el evento con fin < inicio se descarta
    expect((p.changes as { scope?: string }[]).filter((c) => c.scope).every((c) => c.scope === home)).toBe(true);
    const tasks = await as(ana, (sql) => planner.listTasks(sql, { userId: ana }));
    expect(tasks.some((t) => t.title === "Llamar al fontanero")).toBe(false);
  });

  it("aceptar solo una parte aplica solo lo marcado y se puede deshacer", async () => {
    __setAiClientForTests(fakeAi(output));
    const r = await as(ana, (sql) => justTell(sql, { userId: ana }, { text: "cosas", scope: home, tz: TZ }));
    await expectCode(decideProposal(db, ana, r.proposalId!, true, []), "VALIDATION_FAILED");
    await decideProposal(db, ana, r.proposalId!, true, [0, 2]); // tarea + compra
    const st = await as(ana, (sql) => sql.query<{ status: string }>(`select status from public.action_proposals where id = $1`, [r.proposalId]));
    expect(st.rows[0]!.status).toBe("partially_accepted");
    // Beto (mismo hogar) ve la tarea del hogar y los artículos
    const t = await as(beto, (sql) => planner.listTasks(sql, { userId: beto }));
    expect(t.filter((x) => x.title === "Llamar al fontanero")).toHaveLength(1);
    const items = await as(beto, (sql) => sql.query<{ name: string }>(`select name from public.list_items where name in ('Leche','Pan')`));
    expect(items.rows.length).toBe(2);
    const exp = await as(ana, (sql) => sql.query(`select 1 from public.expenses where merchant = 'Súper'`));
    expect(exp.rows.length).toBe(0); // el gasto no se marcó
    expect((await as(ana, (sql) => listUndoable(sql))).map((u) => u.id)).toContain(r.proposalId);
    await undoProposal(db, ana, r.proposalId!);
    expect((await as(beto, (sql) => planner.listTasks(sql, { userId: beto }))).filter((x) => x.title === "Llamar al fontanero")).toHaveLength(0);
  });

  it("una salida de IA que no cumple el esquema no se usa", async () => {
    __setAiClientForTests(fakeAi({ ...output, tasks: [{ title: "x", due_date: "mañana", priority: 9 }] }));
    await expectCode(as(ana, (sql) => justTell(sql, { userId: ana }, { text: "cosas", scope: "personal", tz: TZ })), "AI_UNAVAILABLE");
  });

  it("otro usuario no puede aceptar ni deshacer la propuesta", async () => {
    __setAiClientForTests(fakeAi(output));
    const r = await as(ana, (sql) => justTell(sql, { userId: ana }, { text: "cosas", scope: "personal", tz: TZ }));
    await decideProposal(db, carla, r.proposalId!, true); // sin acceso: no hace nada
    const st = await as(ana, (sql) => sql.query<{ status: string }>(`select status from public.action_proposals where id = $1`, [r.proposalId]));
    expect(st.rows[0]!.status).toBe("pending");
  });
});

describe("escaneo de despensa y tickets", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

  it("valida tipo, tamaño y firma de la imagen", () => {
    expect(() => validateImage("image/jpeg", png)).toThrow();
    expect(() => validateImage("application/pdf", png)).toThrow();
    expect(() => validateImage("image/png", new Uint8Array())).toThrow();
    expect(validateImage("image/png", png).mediaType).toBe("image/png");
  });

  it("despensa → propuesta de inventario; lo de confianza baja se marca", async () => {
    __setAiClientForTests(fakeAi({ items: [
      { name: "leche", quantity: 1000, unit: "ml", expiry_date: "2027-01-05", confidence: "alta" },
      { name: "algo verde", quantity: null, unit: null, expiry_date: null, confidence: "baja" },
    ], note: "" }));
    const r = await as(ana, (sql) => scanImage(sql, { userId: ana }, { mode: "pantry", image: validateImage("image/png", png), scope: home, tz: TZ }));
    const p = (await as(ana, (sql) => listProposals(sql))).find((x) => x.id === r.proposalId)!;
    expect((p.changes as { confidence?: string }[])[1]!.confidence).toBe("baja");
    await decideProposal(db, ana, p.id, true, [0]);
    const inv = await as(beto, (sql) => sql.query<{ name: string; source: string; expiry_date: string }>(`select name, source, expiry_date::text from public.inventory_items where name = 'leche'`));
    expect(inv.rows[0]).toMatchObject({ source: "scan", expiry_date: "2027-01-05" });
  });

  it("ticket → gasto + alimentos; los no alimentarios no van al inventario", async () => {
    __setAiClientForTests(fakeAi({ merchant: "Mercado", date: "2026-12-20", total_eur: 12.35, note: "",
      items: [{ name: "manzanas", quantity: 1000, unit: "g", is_food: true }, { name: "lejía", quantity: 1, unit: "ud", is_food: false }] }));
    const r = await as(ana, (sql) => scanImage(sql, { userId: ana }, { mode: "receipt", image: validateImage("image/png", png), scope: "personal", tz: TZ }));
    const p = (await as(ana, (sql) => listProposals(sql))).find((x) => x.id === r.proposalId)!;
    expect((p.changes as { op: string }[]).map((c) => c.op)).toEqual(["expense.create", "inventory.add"]);
    await decideProposal(db, ana, p.id, true);
    const e = await as(ana, (sql) => sql.query<{ amount_minor: number; occurred_on: string }>(`select amount_minor, occurred_on::text from public.expenses where merchant = 'Mercado'`));
    expect(Number(e.rows[0]!.amount_minor)).toBe(1235);
    expect(e.rows[0]!.occurred_on).toBe("2026-12-20");
  });
});
