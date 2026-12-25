import { beforeAll, afterAll, describe, it, expect } from "vitest";
import type { Database, Sql } from "@/core/db/database";
import { testDatabase } from "./db";
import { register, login, getSessionUserId, logout } from "@/core/auth";
import { toDomainError } from "@/core/errors";
import * as hh from "@/core/domain/households";
import * as planner from "@/core/domain/planner";
import * as lists from "@/core/domain/lists";
import * as inv from "@/core/domain/inventory";
import * as budget from "@/core/domain/budget";
import * as meals from "@/core/domain/meals";
import * as profile from "@/core/domain/profile";
import { dispatchPending, listProposals, decideProposal } from "@/core/life-sync/engine";

// Datos de prueba ficticios (dominio reservado example.test).
let db: Database;
let ana: string, beto: string, carla: string;
let home: string;

const as = <T,>(u: string, fn: (sql: Sql) => Promise<T>) => db.asUser(u, fn);

beforeAll(async () => {
  db = await testDatabase();
  ana = await register(db, { email: "ana@example.test", password: "contraseña-segura-1", displayName: "Ana" });
  beto = await register(db, { email: "beto@example.test", password: "contraseña-segura-2", displayName: "Beto" });
  carla = await register(db, { email: "carla@example.test", password: "contraseña-segura-3", displayName: "Carla" });
  home = await as(ana, (sql) => hh.createHousehold(sql, { userId: ana }, { name: "Casa Ana" }));
});
afterAll(async () => db.close());

const expectCode = async (p: Promise<unknown>, code: string) => {
  try { await p; } catch (e) { expect(toDomainError(e).code).toBe(code); return; }
  throw new Error(`Se esperaba ${code}`);
};

describe("auth", () => {
  it("login correcto crea sesión; logout la invalida", async () => {
    const { token, userId } = await login(db, { email: "ana@example.test", password: "contraseña-segura-1" }, "test");
    expect(userId).toBe(ana);
    expect(await getSessionUserId(db, token)).toBe(ana);
    await logout(db, token);
    expect(await getSessionUserId(db, token)).toBeNull();
  });
  it("credenciales incorrectas → error genérico; email duplicado → CONFLICT", async () => {
    await expectCode(login(db, { email: "ana@example.test", password: "mala" }, "t2"), "UNAUTHENTICATED");
    await expectCode(login(db, { email: "nadie@example.test", password: "mala" }, "t2"), "UNAUTHENTICATED");
    await expectCode(register(db, { email: "ANA@example.test", password: "otra-contraseña-x", displayName: "X" }), "CONFLICT");
  });
  it("limita intentos de login", async () => {
    for (let i = 0; i < 10; i++) await login(db, { email: "beto@example.test", password: "x" }, "rl").catch(() => undefined);
    await expectCode(login(db, { email: "beto@example.test", password: "contraseña-segura-2" }, "rl"), "RATE_LIMITED");
  });
  it("la contraseña no se guarda en claro", async () => {
    const r = await db.asSystem((sql) => sql.query<{ password_hash: string }>("select password_hash from auth.users where id = $1", [ana]));
    expect(r.rows[0]!.password_hash.startsWith("scrypt$")).toBe(true);
    expect(r.rows[0]!.password_hash).not.toContain("contraseña");
  });
});

describe("hogares e invitaciones", () => {
  it("invitación de un solo uso; ajeno no ve el hogar hasta aceptarla", async () => {
    expect(await as(beto, (sql) => hh.listMyHouseholds(sql, { userId: beto }))).toHaveLength(0);
    await expectCode(as(beto, (sql) => hh.getHousehold(sql, { userId: beto }, home)), "NOT_FOUND");
    const { token } = await as(ana, (sql) => hh.createInvitation(sql, { userId: ana }, { householdId: home, role: "member" }));
    await as(beto, (sql) => hh.acceptInvitation(sql, { userId: beto }, token));
    const mine = await as(beto, (sql) => hh.listMyHouseholds(sql, { userId: beto }));
    expect(mine.map((h) => h.id)).toContain(home);
    await expectCode(as(carla, (sql) => hh.acceptInvitation(sql, { userId: carla }, token)), "INVITATION_INVALID");
  });
  it("un member no puede crear invitaciones ni cambiar roles", async () => {
    await expectCode(as(beto, (sql) => hh.createInvitation(sql, { userId: beto }, { householdId: home })), "FORBIDDEN");
    await expectCode(as(beto, (sql) => hh.changeRole(sql, { userId: beto }, home, ana, "member")), "FORBIDDEN");
  });
  it("el token inválido da el mismo error", async () => {
    await expectCode(as(carla, (sql) => hh.acceptInvitation(sql, { userId: carla }, "x".repeat(43))), "INVITATION_INVALID");
  });
});

describe("aislamiento (RLS)", () => {
  it("tareas personales invisibles para otros; de hogar visibles para miembros", async () => {
    await as(ana, (sql) => planner.createTask(sql, { userId: ana }, { scope: "personal", title: "Privada de Ana" }));
    await as(ana, (sql) => planner.createTask(sql, { userId: ana }, { scope: home, title: "Sacar la basura", assignedTo: beto }));
    const betoTasks = await as(beto, (sql) => planner.listTasks(sql, { userId: beto }));
    expect(betoTasks.map((t) => t.title)).toEqual(["Sacar la basura"]);
    expect(await as(carla, (sql) => planner.listTasks(sql, { userId: carla }))).toHaveLength(0);
  });
  it("no se puede escribir en un hogar ajeno ni asignar a no miembros", async () => {
    await expectCode(as(carla, (sql) => planner.createTask(sql, { userId: carla }, { scope: home, title: "Intrusa" })), "FORBIDDEN");
    await expectCode(as(ana, (sql) => planner.createTask(sql, { userId: ana }, { scope: home, title: "x", assignedTo: carla })), "VALIDATION_FAILED");
  });
  it("SQL directo como usuario no puede saltarse la RLS", async () => {
    const r = await as(carla, (sql) => sql.query("select * from public.tasks"));
    expect(r.rows).toHaveLength(0);
    await expectCode(as(carla, (sql) => sql.query("insert into public.household_memberships(household_id, user_id, role) values ($1,$2,'owner')", [home, carla])), "FORBIDDEN");
    await expectCode(as(carla, (sql) => sql.query("select * from auth.users")), "INTERNAL");
  });
  it("tras expulsar a un miembro pierde el acceso y sus asignaciones", async () => {
    const { token } = await as(ana, (sql) => hh.createInvitation(sql, { userId: ana }, { householdId: home }));
    await as(carla, (sql) => hh.acceptInvitation(sql, { userId: carla }, token));
    const t = await as(ana, (sql) => planner.createTask(sql, { userId: ana }, { scope: home, title: "Para Carla", assignedTo: carla }));
    await as(ana, (sql) => hh.removeMember(sql, { userId: ana }, home, carla));
    expect(await as(carla, (sql) => planner.listTasks(sql, { userId: carla }))).toHaveLength(0);
    const after = await as(ana, (sql) => sql.query<{ assigned_to: string | null }>("select assigned_to from public.tasks where id = $1", [t]));
    expect(after.rows[0]!.assigned_to).toBeNull();
  });
});

describe("listas", () => {
  it("parser determinista de items", () => {
    const items = lists.parseItems("leche, 2 kg de arroz y pan; 3 plátanos");
    expect(items.map((i) => i.name)).toEqual(["Leche", "Arroz", "Pan", "Plátanos"]);
    expect(items[1]).toMatchObject({ quantity: 2000, unit: "g", category: "pantry" });
    expect(items[3]).toMatchObject({ quantity: 3, unit: "ud", category: "produce" });
  });
  it("lista compartida: completar y pasar al inventario", async () => {
    const id = await as(ana, (sql) => lists.createList(sql, { userId: ana }, { scope: home, title: "Súper" }));
    await as(beto, (sql) => lists.addItems(sql, { userId: beto }, id, "huevo, 1 l de leche"));
    const { items } = await as(ana, (sql) => lists.getList(sql, { userId: ana }, id));
    expect(items).toHaveLength(2);
    for (const it of items) await as(beto, (sql) => lists.toggleItem(sql, { userId: beto }, it.id, true));
    const moved = await as(beto, (sql) => lists.moveCompletedToInventory(sql, { userId: beto }, id, items.map((i) => i.id)));
    expect(moved).toBe(2);
    const stock = await as(ana, (sql) => inv.listInventory(sql, { userId: ana }));
    expect(stock.find((s) => s.name === "Leche")).toMatchObject({ quantity_status: "confirmed", unit: "ml" });
  });
});

describe("presupuesto", () => {
  it("importes en céntimos exactos", () => {
    expect(budget.parseMoneyToMinor("43,10")).toBe(4310);
    expect(budget.parseMoneyToMinor("0.05")).toBe(5);
    expect(budget.parseMoneyToMinor("12")).toBe(1200);
    expect(() => budget.parseMoneyToMinor("1,234")).toThrow();
  });
  it("gasto real sumado al presupuesto del periodo", async () => {
    const today = new Date().toISOString().slice(0, 10);
    await as(ana, (sql) => budget.createBudget(sql, { userId: ana }, { scope: home, name: "Comida", period: "monthly", amount: "400" }));
    await as(beto, (sql) => budget.addExpense(sql, { userId: beto }, { scope: home, amount: "43,10", occurredOn: today, category: "food" }));
    const s = await as(ana, (sql) => budget.budgetSummaries(sql, { userId: ana }, "UTC"));
    expect(s[0]).toMatchObject({ amount_minor: 40000, spent_minor: 4310 });
  });
});

describe("alérgenos (seguridad alimentaria)", () => {
  it("guardar alergias exige consentimiento explícito", async () => {
    await expectCode(as(ana, (sql) => profile.addRestriction(sql, { userId: ana }, { target: "me", kind: "allergy", allergenCode: "milk" })), "CONSENT_REQUIRED");
    await as(ana, (sql) => profile.setHealthConsent(sql, { userId: ana }, true));
    await as(ana, (sql) => profile.addRestriction(sql, { userId: ana }, { target: "me", kind: "allergy", allergenCode: "milk" }));
  });
  it("el plan nunca incluye recetas con alérgenos declarados (contains o may_contain)", async () => {
    await as(ana, (sql) => profile.addRestriction(sql, { userId: ana }, { target: "me", kind: "allergy", allergenCode: "gluten" }));
    for (let seed = 1; seed <= 5; seed++) {
      const { planId, excluded } = await as(ana, (sql) => meals.createMealPlan(sql, { userId: ana },
        { scope: "personal", startDate: "2027-01-04", days: 7, slots: ["breakfast", "lunch", "dinner"], seed }));
      expect(excluded.sort()).toEqual(["gluten", "milk"]);
      const { items } = await as(ana, (sql) => meals.getMealPlan(sql, { userId: ana }, planId));
      expect(items.length).toBeGreaterThan(0);
      for (const it of items) {
        expect(it.allergens).not.toContain("gluten");
        expect(it.allergens).not.toContain("milk");
      }
    }
  });
  it("cambiar a una receta insegura se rechaza en servidor", async () => {
    const { planId } = await as(ana, (sql) => meals.createMealPlan(sql, { userId: ana }, { scope: "personal", startDate: "2027-01-04", days: 1, seed: 9 }));
    const { items } = await as(ana, (sql) => meals.getMealPlan(sql, { userId: ana }, planId));
    const pasta = (await as(ana, (sql) => meals.recipeCatalog(sql))).find((r) => r.title === "Pasta con tomate y atún")!;
    await expectCode(as(ana, (sql) => meals.swapPlanItem(sql, { userId: ana }, items[0]!.id, pasta.id)), "BUSINESS_RULE");
  });
  it("los alérgenos de un miembro solo cuentan para el hogar si comparte su dieta", async () => {
    const before = await as(beto, (sql) => meals.excludedAllergens(sql, { userId: beto }, home));
    expect(before).toEqual([]);
    await as(ana, (sql) => profile.updateProfile(sql, { userId: ana }, { displayName: "Ana", timezone: "Europe/Madrid", shareDiet: true }));
    const after = await as(beto, (sql) => meals.excludedAllergens(sql, { userId: beto }, home));
    expect(after.sort()).toEqual(["gluten", "milk"]);
  });
});

describe("LIFE SYNC", () => {
  it("confirmar plan genera lista de compra, descuenta inventario confirmado y es idempotente", async () => {
    const { planId } = await as(ana, (sql) => meals.createMealPlan(sql, { userId: ana }, { scope: home, startDate: "2027-01-11", days: 3, seed: 3 }));
    await as(ana, (sql) => meals.confirmMealPlan(sql, { userId: ana }, planId));
    await dispatchPending(db, ana);
    const listRow = await as(ana, (sql) => sql.query<{ id: string }>("select id from public.lists where linked_plan_id = $1", [planId]));
    expect(listRow.rows).toHaveLength(1);
    const { items } = await as(beto, (sql) => lists.getList(sql, { userId: beto }, listRow.rows[0]!.id));
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.origin === "meal_plan")).toBe(true);
    // Un item manual en la misma lista no se toca nunca
    await as(beto, (sql) => lists.addItems(sql, { userId: beto }, listRow.rows[0]!.id, "chocolate"));
    // Volver a despachar no duplica nada
    await dispatchPending(db, ana);
    const again = await as(ana, (sql) => lists.getList(sql, { userId: ana }, listRow.rows[0]!.id));
    expect(again.items.length).toBe(items.length + 1);
    // Añadir inventario confirmado reduce lo que hay que comprar
    const target = items.find((i) => i.unit === "ud")!;
    await as(ana, (sql) => inv.addInventoryItem(sql, { userId: ana }, { scope: home, name: target.name, quantity: "100", unit: "ud" }));
    await dispatchPending(db, ana);
    const after = await as(ana, (sql) => lists.getList(sql, { userId: ana }, listRow.rows[0]!.id));
    expect(after.items.find((i) => i.name === target.name)).toBeUndefined();
    expect(after.items.find((i) => i.name === "Chocolate")).toBeDefined();
  });
  it("conflicto de calendario → propuesta; aceptar mueve el evento sin bucles", async () => {
    await as(ana, (sql) => planner.createEvent(sql, { userId: ana }, { scope: "personal", title: "Dentista", start: "2027-02-01T10:00", end: "2027-02-01T11:00" }));
    await as(ana, (sql) => planner.createEvent(sql, { userId: ana }, { scope: "personal", title: "Reunión", start: "2027-02-01T10:30", end: "2027-02-01T11:30" }));
    await dispatchPending(db, ana);
    const props = await as(ana, (sql) => listProposals(sql));
    const conflict = props.find((p) => p.rule_code === "calendar.detect_conflicts")!;
    expect(conflict).toBeDefined();
    await decideProposal(db, ana, conflict.id, true);
    await dispatchPending(db, ana);
    const evs = await as(ana, (sql) => planner.listEvents(sql, { userId: ana }, "2027-02-01T00:00:00Z", "2027-02-02T00:00:00Z"));
    const reunion = evs.find((e) => e.title === "Reunión")!;
    expect(new Date(reunion.starts_at).toISOString()).toBe(new Date(evs.find((e) => e.title === "Dentista")!.ends_at).toISOString());
    const pending = (await as(ana, (sql) => listProposals(sql))).filter((p) => p.rule_code === "calendar.detect_conflicts");
    expect(pending).toHaveLength(0);
  });
  it("las propuestas de un hogar no son visibles para no miembros", async () => {
    const r = await as(carla, (sql) => sql.query("select * from public.action_proposals"));
    expect(r.rows).toHaveLength(0);
  });
});

describe("zonas horarias", () => {
  it("convierte hora local a UTC respetando el horario de verano", () => {
    expect(planner.localToUtc("2027-01-15T10:00", "Europe/Madrid")).toBe("2027-01-15T09:00:00.000Z");
    expect(planner.localToUtc("2027-07-15T10:00", "Europe/Madrid")).toBe("2027-07-15T08:00:00.000Z");
  });
});
