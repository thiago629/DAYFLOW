import { beforeAll, afterAll, describe, it, expect } from "vitest";
import type { Database, Sql } from "@/core/db/database";
import { testDatabase } from "./db";
import { register } from "@/core/auth";
import { toDomainError } from "@/core/errors";
import * as hh from "@/core/domain/households";
import * as planner from "@/core/domain/planner";
import * as inv from "@/core/domain/inventory";
import * as wk from "@/core/domain/workouts";
import { dispatchPending, listProposals, decideProposal, listUndoable, undoProposal } from "@/core/life-sync/engine";

// Datos de prueba ficticios (dominio reservado example.test).
let db: Database;
let ana: string, beto: string;
let home: string;
const as = <T,>(u: string, fn: (sql: Sql) => Promise<T>) => db.asUser(u, fn);
const expectCode = async (p: Promise<unknown>, code: string) => {
  try { await p; } catch (e) { expect(toDomainError(e).code).toBe(code); return; }
  throw new Error(`Se esperaba ${code}`);
};
const TZ = "Europe/Madrid";

beforeAll(async () => {
  db = await testDatabase();
  ana = await register(db, { email: "ana5@example.test", password: "contraseña-segura-1", displayName: "Ana" });
  beto = await register(db, { email: "beto5@example.test", password: "contraseña-segura-2", displayName: "Beto" });
  home = await as(ana, (sql) => hh.createHousehold(sql, { userId: ana }, { name: "Casa" }));
  const { token } = await as(ana, (sql) => hh.createInvitation(sql, { userId: ana }, { householdId: home }));
  await as(beto, (sql) => hh.acceptInvitation(sql, { userId: beto }, token));
});
afterAll(async () => db.close());

describe("entrenamiento", () => {
  let planId: string, sessionId: string, squat: string;

  it("catálogo curado visible; plan con ejercicios", async () => {
    const ex = await as(ana, (sql) => wk.listExercises(sql));
    expect(ex.length).toBeGreaterThanOrEqual(25);
    squat = ex.find((e) => e.name === "Sentadilla")!.id;
    planId = await as(ana, (sql) => wk.createPlan(sql, { userId: ana }, { name: "Pierna" }));
    await as(ana, (sql) => wk.addPlanExercise(sql, { userId: ana }, { planId, exerciseId: squat, sets: "4", reps: "8", targetWeightKg: "60" }));
    const plan = await as(ana, (sql) => wk.getPlan(sql, planId));
    expect(plan.exercises).toHaveLength(1);
    expect(plan.exercises[0]!.sets).toBe(4);
  });

  it("programar crea evento personal de calendario y la sesión", async () => {
    sessionId = await as(ana, (sql) => wk.scheduleSession(sql, { userId: ana }, { planId, start: "2027-03-10T18:00", durationMin: "60", timezone: TZ }));
    const { session } = await as(ana, (sql) => wk.getSession(sql, sessionId));
    expect(session.title).toBe("Pierna");
    expect(new Date(session.starts_at).toISOString()).toBe("2027-03-10T17:00:00.000Z");
    const evs = await as(ana, (sql) => planner.listEvents(sql, { userId: ana }, "2027-03-10T00:00:00Z", "2027-03-11T00:00:00Z"));
    expect(evs.map((e) => e.kind)).toContain("workout");
  });

  it("es estrictamente personal: otro miembro del hogar no ve planes, sesiones, series ni el evento", async () => {
    expect(await as(beto, (sql) => wk.listPlans(sql))).toHaveLength(0);
    expect(await as(beto, (sql) => wk.listSessions(sql))).toHaveLength(0);
    await expectCode(as(beto, (sql) => wk.getPlan(sql, planId)), "NOT_FOUND");
    const evs = await as(beto, (sql) => planner.listEvents(sql, { userId: beto }, "2027-03-10T00:00:00Z", "2027-03-11T00:00:00Z"));
    expect(evs).toHaveLength(0);
    // Escritura directa en el plan ajeno: bloqueada por RLS
    await expectCode(as(beto, (sql) => wk.addPlanExercise(sql, { userId: beto }, { planId, exerciseId: squat })), "FORBIDDEN");
    const raw = await as(beto, (sql) => sql.query(`select count(*)::int as n from public.workout_sets`));
    expect((raw.rows[0] as { n: number }).n).toBe(0);
  });

  it("registrar series, completar y ver la mejor marca", async () => {
    await as(ana, (sql) => wk.logSet(sql, { userId: ana }, { sessionId, exerciseId: squat, reps: "8", weightKg: "60" }));
    await as(ana, (sql) => wk.logSet(sql, { userId: ana }, { sessionId, exerciseId: squat, reps: "6", weightKg: "65" }));
    await as(ana, (sql) => wk.completeSession(sql, { userId: ana }, { sessionId, effort: "8" }));
    const { session, sets } = await as(ana, (sql) => wk.getSession(sql, sessionId));
    expect(session.status).toBe("done");
    expect(sets.map((s) => s.set_no)).toEqual([1, 2]);
    expect(Number(session.volume_kg)).toBe(8 * 60 + 6 * 65);
    const pr = await as(ana, (sql) => wk.progress(sql));
    expect(Number(pr[0]!.best_weight_kg)).toBe(65);
    await expectCode(as(ana, (sql) => wk.completeSession(sql, { userId: ana }, { sessionId })), "BUSINESS_RULE");
  });

  it("saltar una sesión libera el hueco del calendario y no admite series", async () => {
    const id = await as(ana, (sql) => wk.scheduleSession(sql, { userId: ana }, { title: "Cardio", start: "2027-03-12T07:00", durationMin: "30", timezone: TZ }));
    await as(ana, (sql) => wk.skipSession(sql, { userId: ana }, id));
    const evs = await as(ana, (sql) => planner.listEvents(sql, { userId: ana }, "2027-03-12T00:00:00Z", "2027-03-13T00:00:00Z"));
    expect(evs).toHaveLength(0);
    const run = (await as(ana, (sql) => wk.listExercises(sql))).find((e) => e.name === "Carrera continua")!.id;
    await expectCode(as(ana, (sql) => wk.logSet(sql, { userId: ana }, { sessionId: id, exerciseId: run, reps: "1" })), "BUSINESS_RULE");
  });

  it("entradas inválidas se rechazan", async () => {
    await expectCode(as(ana, (sql) => wk.scheduleSession(sql, { userId: ana }, { start: "2027-03-12T07:00", timezone: TZ })), "VALIDATION_FAILED");
    await expect(as(ana, (sql) => wk.addPlanExercise(sql, { userId: ana }, { planId, exerciseId: squat, sets: "50" }))).rejects.toThrow();
  });
});

describe("LIFE SYNC: entreno solapado → propuesta → la sesión sigue al evento → deshacer", () => {
  let sessionId: string, proposalId: string, eventId: string;

  it("un entreno que choca con un evento previo genera propuesta y aceptar mueve la sesión", async () => {
    await as(ana, (sql) => planner.createEvent(sql, { userId: ana }, { scope: "personal", title: "Dentista", start: "2027-04-01T18:00", end: "2027-04-01T19:00", timezone: TZ }));
    await dispatchPending(db, ana);
    sessionId = await as(ana, (sql) => wk.scheduleSession(sql, { userId: ana }, { title: "Torso", start: "2027-04-01T18:30", durationMin: "60", timezone: TZ }));
    await dispatchPending(db, ana);
    const props = await as(ana, (sql) => listProposals(sql));
    const p = props.find((x) => x.summary.includes("Torso"));
    expect(p).toBeDefined();
    proposalId = p!.id;
    eventId = (p!.changes[0] as { eventId: string }).eventId;
    await decideProposal(db, ana, proposalId, true);
    await dispatchPending(db, ana);
    const { session } = await as(ana, (sql) => wk.getSession(sql, sessionId));
    expect(new Date(session.starts_at).toISOString()).toBe("2027-04-01T17:00:00.000Z"); // 19:00 Madrid
    expect((await as(ana, (sql) => listUndoable(sql))).map((u) => u.id)).toContain(proposalId);
  });

  it("deshacer devuelve el evento a su hora original y no se puede deshacer dos veces", async () => {
    await undoProposal(db, ana, proposalId);
    const { session } = await as(ana, (sql) => wk.getSession(sql, sessionId));
    expect(new Date(session.starts_at).toISOString()).toBe("2027-04-01T16:30:00.000Z");
    const st = await as(ana, (sql) => sql.query<{ status: string }>(`select status from public.action_proposals where id = $1`, [proposalId]));
    expect(st.rows[0]!.status).toBe("undone");
    await expectCode(undoProposal(db, ana, proposalId), "BUSINESS_RULE");
    // Deshacer no vuelve a crear la misma propuesta
    await dispatchPending(db, ana);
    expect((await as(ana, (sql) => listProposals(sql))).filter((x) => x.summary.includes("Torso"))).toHaveLength(0);
  });

  it("si el evento se movió a mano después, deshacer no lo pisa (CONFLICT)", async () => {
    await as(ana, (sql) => planner.createEvent(sql, { userId: ana }, { scope: "personal", title: "Clase", start: "2027-04-02T10:00", end: "2027-04-02T11:00", timezone: TZ }));
    await dispatchPending(db, ana);
    const evId = await as(ana, (sql) => planner.createEvent(sql, { userId: ana }, { scope: "personal", title: "Llamada", start: "2027-04-02T10:30", end: "2027-04-02T11:00", timezone: TZ }));
    await dispatchPending(db, ana);
    const p = (await as(ana, (sql) => listProposals(sql))).find((x) => x.summary.includes("Llamada"))!;
    await decideProposal(db, ana, p.id, true);
    await as(ana, (sql) => planner.moveEvent(sql, { userId: ana }, evId, "2027-04-02T15:00:00.000Z", "2027-04-02T15:30:00.000Z"));
    await expectCode(undoProposal(db, ana, p.id), "CONFLICT");
  });

  it("deshacer «añadir a la lista» retira el artículo añadido", async () => {
    const item = await as(ana, (sql) => inv.addInventoryItem(sql, { userId: ana }, { scope: home, name: "Leche", quantity: "1", unit: "ud" }));
    await as(ana, (sql) => inv.setInventoryState(sql, { userId: ana }, item, "finished"));
    await dispatchPending(db, ana);
    const p = (await as(ana, (sql) => listProposals(sql))).find((x) => x.summary.startsWith("Leche"))!;
    await decideProposal(db, ana, p.id, true);
    const count = async () => (await as(ana, (sql) => sql.query<{ n: number }>(
      `select count(*)::int as n from public.list_items where origin = 'rule' and origin_ref = $1`, [p.id]))).rows[0]!.n;
    expect(await count()).toBe(1);
    await undoProposal(db, ana, p.id);
    expect(await count()).toBe(0);
  });

  it("otro usuario no puede deshacer propuestas personales ajenas", async () => {
    const p = await as(ana, (sql) => sql.query<{ id: string }>(`select id from public.action_proposals where owner_user_id = $1 limit 1`, [ana]));
    await expectCode(undoProposal(db, beto, p.rows[0]!.id), "NOT_FOUND");
  });
});

describe("transferir propiedad del hogar", () => {
  it("solo el owner puede transferir, y solo a un miembro activo", async () => {
    await expectCode(as(beto, (sql) => hh.transferOwnership(sql, { userId: beto }, home, beto)), "VALIDATION_FAILED");
    await expectCode(as(beto, (sql) => hh.transferOwnership(sql, { userId: beto }, home, ana)), "FORBIDDEN");
    const outsider = await register(db, { email: "dani5@example.test", password: "contraseña-segura-4", displayName: "Dani" });
    await expectCode(as(ana, (sql) => hh.transferOwnership(sql, { userId: ana }, home, outsider)), "NOT_FOUND");
  });

  it("tras transferir, el antiguo owner es admin y ya puede salir del hogar", async () => {
    await expectCode(as(ana, (sql) => hh.removeMember(sql, { userId: ana }, home, ana)), "FORBIDDEN");
    await as(ana, (sql) => hh.transferOwnership(sql, { userId: ana }, home, beto));
    const h = await as(beto, (sql) => hh.getHousehold(sql, { userId: beto }, home));
    expect(h.myRole).toBe("owner");
    expect(h.members.find((m) => m.user_id === ana)!.role).toBe("admin");
    await as(ana, (sql) => hh.removeMember(sql, { userId: ana }, home, ana));
    expect(await as(ana, (sql) => hh.listMyHouseholds(sql, { userId: ana }))).toHaveLength(0);
  });
});
