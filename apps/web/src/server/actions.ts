"use server";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { getDb } from "./db";
import { appUrl, clearSessionCookie, clientKey, formObject, mutate, requireUser, sessionToken, setSessionCookie, withParam } from "./session";
import * as auth from "@/core/auth";
import { sendMail } from "@/core/mail";
import { readUtm, recordSignup } from "@/core/distribution";
import { toDomainError } from "@/core/errors";
import * as hh from "@/core/domain/households";
import * as planner from "@/core/domain/planner";
import * as lists from "@/core/domain/lists";
import * as inv from "@/core/domain/inventory";
import * as budget from "@/core/domain/budget";
import * as meals from "@/core/domain/meals";
import * as profile from "@/core/domain/profile";
import * as wk from "@/core/domain/workouts";
import * as notif from "@/core/domain/notifications";
import { decideProposal, undoProposal } from "@/core/life-sync/engine";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const back = (fd: FormData, fallback: string) => {
  const b = s(fd, "back");
  return b.startsWith("/") && !b.startsWith("//") ? b : fallback; // evita redirecciones abiertas
};

// ───────── Auth ─────────
export async function registerAction(fd: FormData) {
  const db = await getDb();
  let err: string | null = null;
  try {
    const userId = await auth.register(db, { email: s(fd, "email"), password: s(fd, "password"), displayName: s(fd, "displayName") });
    // El fallo al enviar el email no impide crear la cuenta: se puede reenviar desde la app.
    await auth.sendVerificationEmail(db, userId, await appUrl(), mailer(db)).catch((e) =>
      console.error(JSON.stringify({ level: "warn", msg: "auth.verification_email_failed", error: String(e) })));
    const { token } = await auth.login(db, { email: s(fd, "email"), password: s(fd, "password") }, await clientKey());
    await setSessionCookie(token);
    const utm = readUtm(Object.fromEntries(["utm_source", "utm_medium", "utm_campaign", "utm_content"].map((k) => [k, s(fd, k)])));
    if (utm) await recordSignup(db, utm).catch(() => undefined);
  } catch (e) {
    err = e instanceof ZodError ? "VALIDATION_FAILED" : toDomainError(e).code;
  }
  const next = s(fd, "next");
  if (err) redirect(withParam("/register", "e", err));
  redirect(next.startsWith("/invite/") ? next : "/onboarding");
}

export async function loginAction(fd: FormData) {
  const db = await getDb();
  let err: string | null = null;
  try {
    const { token } = await auth.login(db, { email: s(fd, "email"), password: s(fd, "password") }, await clientKey());
    await setSessionCookie(token);
  } catch (e) {
    err = e instanceof ZodError ? "VALIDATION_FAILED" : toDomainError(e).code;
  }
  const next = s(fd, "next");
  if (err) redirect(withParam("/login", "e", err));
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/today");
}

export async function logoutAction(fd: FormData) {
  await auth.logout(await getDb(), await sessionToken(), s(fd, "all") === "1");
  await clearSessionCookie();
  redirect("/login");
}

export async function deleteAccountAction(fd: FormData) {
  const userId = await requireUser();
  if (s(fd, "confirm") !== "ELIMINAR") redirect("/profile?e=VALIDATION_FAILED");
  let err: string | null = null;
  try { await auth.deleteAccount(await getDb(), userId); } catch (e) { err = toDomainError(e).code; }
  if (err) redirect(withParam("/profile", "e", err));
  await clearSessionCookie();
  redirect("/login?deleted=1");
}

const mailer = (db: Awaited<ReturnType<typeof getDb>>) => (to: string, subject: string, text: string) => sendMail(db, { to, subject, text });

export async function forgotPasswordAction(fd: FormData) {
  const db = await getDb();
  try { await auth.requestPasswordReset(db, s(fd, "email"), await appUrl(), mailer(db)); }
  catch (e) { if (e instanceof ZodError) redirect("/forgot?e=VALIDATION_FAILED"); console.error(JSON.stringify({ level: "error", msg: "auth.reset_request_failed", error: String(e) })); }
  redirect("/forgot?sent=1"); // misma respuesta exista o no la cuenta
}

export async function resetPasswordAction(fd: FormData) {
  const token = s(fd, "token");
  if (s(fd, "password") !== s(fd, "password2")) redirect(`/reset/${encodeURIComponent(token)}?e=MISMATCH`);
  let err: string | null = null;
  try { await auth.resetPassword(await getDb(), token, s(fd, "password")); }
  catch (e) { err = e instanceof ZodError ? "VALIDATION_FAILED" : toDomainError(e).code; }
  if (err) redirect(`/reset/${encodeURIComponent(token)}?e=${err}`);
  await clearSessionCookie();
  redirect("/login?reset=1");
}

export async function verifyEmailAction(fd: FormData) {
  const token = s(fd, "token");
  let err: string | null = null;
  try { await auth.verifyEmail(await getDb(), token); } catch (e) { err = e instanceof ZodError ? "INVITATION_INVALID" : toDomainError(e).code; }
  redirect(err ? `/verify/${encodeURIComponent(token)}?e=${err}` : "/today?verified=1");
}

export async function resendVerificationAction(fd: FormData) {
  const userId = await requireUser();
  const db = await getDb();
  const to = back(fd, "/today");
  let err: string | null = null;
  try { await auth.sendVerificationEmail(db, userId, await appUrl(), mailer(db)); } catch (e) { err = toDomainError(e).code; }
  redirect(withParam(to, err ? "e" : "verifySent", err ?? "1"));
}

// ───────── Onboarding / hogar ─────────
export async function onboardingAction(fd: FormData) {
  const mode = s(fd, "mode");
  await mutate("/onboarding", async (sql, ctx) => {
    if (mode === "household") await hh.createHousehold(sql, ctx, { name: s(fd, "householdName") });
  }, { to: () => "/today" });
}

export async function createHouseholdAction(fd: FormData) {
  await mutate("/home/household", (sql, ctx) => hh.createHousehold(sql, ctx, { name: s(fd, "name") }), { to: (id) => `/home/household?h=${id}` });
}

export async function createInvitationAction(fd: FormData) {
  const householdId = s(fd, "householdId");
  await mutate(`/home/household?h=${householdId}`, (sql, ctx) => hh.createInvitation(sql, ctx, { householdId, role: s(fd, "role") || "member" }),
    { to: (r) => `/home/household?h=${householdId}&invite=${encodeURIComponent((r as { token: string }).token)}` });
}

export async function revokeInvitationAction(fd: FormData) {
  await mutate(back(fd, "/home/household"), (sql, ctx) => hh.revokeInvitation(sql, ctx, s(fd, "id")));
}

export async function acceptInvitationAction(fd: FormData) {
  await mutate(`/invite/${encodeURIComponent(s(fd, "token"))}`, (sql, ctx) => hh.acceptInvitation(sql, ctx, s(fd, "token")),
    { to: (id) => `/home/household?h=${id}&joined=1` });
}

export async function removeMemberAction(fd: FormData) {
  const householdId = s(fd, "householdId");
  const self = s(fd, "self") === "1";
  await mutate(`/home/household?h=${householdId}`, (sql, ctx) => hh.removeMember(sql, ctx, householdId, s(fd, "userId")),
    { to: () => (self ? "/home/household" : `/home/household?h=${householdId}`) });
}

export async function changeRoleAction(fd: FormData) {
  const householdId = s(fd, "householdId");
  await mutate(`/home/household?h=${householdId}`, (sql, ctx) => hh.changeRole(sql, ctx, householdId, s(fd, "userId"), s(fd, "role")));
}

export async function addDependentAction(fd: FormData) {
  const householdId = s(fd, "householdId");
  await mutate(`/home/household?h=${householdId}`, (sql, ctx) => hh.addDependent(sql, ctx, { householdId, alias: s(fd, "alias"), ageBand: s(fd, "ageBand") }));
}

export async function removeDependentAction(fd: FormData) {
  await mutate(back(fd, "/home/household"), (sql, ctx) => hh.removeDependent(sql, ctx, s(fd, "id")));
}

// ───────── Perfil y salud ─────────
export async function updateProfileAction(fd: FormData) {
  await mutate("/profile", (sql, ctx) => profile.updateProfile(sql, ctx, {
    displayName: s(fd, "displayName"), timezone: s(fd, "timezone"), shareDiet: s(fd, "shareDiet") === "on",
  }), { to: () => "/profile?ok=1" });
}

export async function healthConsentAction(fd: FormData) {
  await mutate("/profile/diet", (sql, ctx) => profile.setHealthConsent(sql, ctx, s(fd, "granted") === "1"));
}

export async function addRestrictionAction(fd: FormData) {
  await mutate(back(fd, "/profile/diet"), (sql, ctx) => profile.addRestriction(sql, ctx, {
    target: s(fd, "target") || "me", kind: s(fd, "kind"), allergenCode: s(fd, "allergenCode"), label: s(fd, "label"),
  }));
}

export async function removeRestrictionAction(fd: FormData) {
  await mutate(back(fd, "/profile/diet"), (sql, ctx) => profile.removeRestriction(sql, ctx, s(fd, "id")));
}

// ───────── Tareas y calendario ─────────
export async function createTaskAction(fd: FormData) {
  await mutate(back(fd, "/plan"), (sql, ctx) => planner.createTask(sql, ctx, formObject(fd)));
}

export async function toggleTaskAction(fd: FormData) {
  await mutate(back(fd, "/plan"), (sql, ctx) => planner.setTaskDone(sql, ctx, s(fd, "id"), s(fd, "done") === "1"));
}

export async function deleteTaskAction(fd: FormData) {
  await mutate(back(fd, "/plan"), (sql, ctx) => planner.deleteTask(sql, ctx, s(fd, "id")));
}

export async function createEventAction(fd: FormData) {
  await mutate(back(fd, "/plan/calendar"), async (sql, ctx) => {
    const p = await profile.getProfile(sql, ctx);
    return planner.createEvent(sql, ctx, { ...formObject(fd), timezone: p.timezone });
  });
}

export async function deleteEventAction(fd: FormData) {
  await mutate(back(fd, "/plan/calendar"), (sql, ctx) => planner.deleteEvent(sql, ctx, s(fd, "id")));
}

export async function decideProposalAction(fd: FormData) {
  const userId = await requireUser();
  const to = back(fd, "/today");
  let err: string | null = null;
  const sel = fd.getAll("sel").map((v) => Number(v)).filter((n) => Number.isInteger(n) && n >= 0);
  // Propuestas del asistente: solo se aplican las acciones marcadas (ninguna marcada → error, nunca "todas").
  const selected = fd.has("partial") ? sel : undefined;
  try { await decideProposal(await getDb(), userId, s(fd, "id"), s(fd, "accept") === "1", selected); } catch (e) { err = toDomainError(e).code; }
  // Ejecuta reglas derivadas (p. ej. revalidación de conflictos) mediante una mutación vacía.
  await mutate(err ? withParam(to, "e", err) : to, async () => undefined);
}

export async function undoProposalAction(fd: FormData) {
  const userId = await requireUser();
  const to = back(fd, "/today");
  let err: string | null = null;
  try { await undoProposal(await getDb(), userId, s(fd, "id")); } catch (e) { err = toDomainError(e).code; }
  await mutate(err ? withParam(to, "e", err) : withParam(to, "undone", "1"), async () => undefined);
}

export async function transferOwnershipAction(fd: FormData) {
  const householdId = s(fd, "householdId");
  const to = `/home/household?h=${householdId}`;
  if (s(fd, "confirm") !== "TRANSFERIR") redirect(withParam(to, "e", "VALIDATION_FAILED"));
  await mutate(to, (sql, ctx) => hh.transferOwnership(sql, ctx, householdId, s(fd, "userId")), { to: () => withParam(to, "transferred", "1") });
}

// ───────── Listas ─────────
export async function createListAction(fd: FormData) {
  await mutate("/lists", (sql, ctx) => lists.createList(sql, ctx, formObject(fd)), { to: (id) => `/lists/${id}` });
}

export async function addItemsAction(fd: FormData) {
  const id = s(fd, "listId");
  await mutate(`/lists/${id}`, (sql, ctx) => lists.addItems(sql, ctx, id, s(fd, "text")));
}

export async function toggleItemAction(fd: FormData) {
  await mutate(`/lists/${s(fd, "listId")}`, (sql, ctx) => lists.toggleItem(sql, ctx, s(fd, "id"), s(fd, "done") === "1"));
}

export async function updateItemAction(fd: FormData) {
  await mutate(`/lists/${s(fd, "listId")}`, (sql, ctx) => lists.updateItem(sql, ctx, { itemId: s(fd, "id"), note: s(fd, "note"), assignedTo: s(fd, "assignedTo") }));
}

export async function deleteItemAction(fd: FormData) {
  await mutate(`/lists/${s(fd, "listId")}`, (sql, ctx) => lists.deleteItem(sql, ctx, s(fd, "id")));
}

export async function clearCompletedAction(fd: FormData) {
  await mutate(`/lists/${s(fd, "listId")}`, (sql, ctx) => lists.clearCompleted(sql, ctx, s(fd, "listId")));
}

export async function moveToInventoryAction(fd: FormData) {
  const id = s(fd, "listId");
  const ids = fd.getAll("itemIds").map(String);
  await mutate(`/lists/${id}`, (sql, ctx) => lists.moveCompletedToInventory(sql, ctx, id, ids), { to: (n) => `/lists/${id}?moved=${n}` });
}

export async function archiveListAction(fd: FormData) {
  const id = s(fd, "listId");
  await mutate(`/lists/${id}`, (sql, ctx) => lists.setListStatus(sql, ctx, id, s(fd, "status") === "active" ? "active" : "archived"), { to: () => "/lists" });
}

export async function deleteListAction(fd: FormData) {
  const id = s(fd, "listId");
  await mutate(`/lists/${id}`, (sql, ctx) => lists.deleteList(sql, ctx, id), { to: () => "/lists" });
}

// ───────── Inventario ─────────
export async function addInventoryAction(fd: FormData) {
  await mutate(back(fd, "/home"), (sql, ctx) => inv.addInventoryItem(sql, ctx, formObject(fd)));
}

export async function adjustInventoryAction(fd: FormData) {
  await mutate(back(fd, "/home"), (sql, ctx) => inv.adjustInventory(sql, ctx, { itemId: s(fd, "id"), quantity: s(fd, "quantity"), unit: s(fd, "unit") }));
}

export async function inventoryStateAction(fd: FormData) {
  const state = s(fd, "state") as "available" | "low" | "finished" | "discarded";
  await mutate(back(fd, "/home"), (sql, ctx) => inv.setInventoryState(sql, ctx, s(fd, "id"), state));
}

export async function deleteInventoryAction(fd: FormData) {
  await mutate(back(fd, "/home"), (sql, ctx) => inv.deleteInventoryItem(sql, ctx, s(fd, "id")));
}

// ───────── Presupuesto ─────────
export async function createBudgetAction(fd: FormData) {
  await mutate("/home/budget", (sql, ctx) => budget.createBudget(sql, ctx, formObject(fd)));
}

export async function deleteBudgetAction(fd: FormData) {
  await mutate("/home/budget", (sql, ctx) => budget.deleteBudget(sql, ctx, s(fd, "id")));
}

export async function addExpenseAction(fd: FormData) {
  await mutate(back(fd, "/home/budget"), (sql, ctx) => budget.addExpense(sql, ctx, formObject(fd)));
}

export async function deleteExpenseAction(fd: FormData) {
  await mutate("/home/budget", (sql, ctx) => budget.deleteExpense(sql, ctx, s(fd, "id")));
}

// ───────── Comidas ─────────
export async function createMealPlanAction(fd: FormData) {
  const o = formObject(fd);
  const slots = ([] as unknown[]).concat(o.slots ?? []);
  await mutate("/plan/meals/new", (sql, ctx) => meals.createMealPlan(sql, ctx, { ...o, slots: slots.length ? slots : undefined }),
    { to: (r) => `/plan/meals/${(r as { planId: string }).planId}` });
}

export async function swapMealAction(fd: FormData) {
  const planId = s(fd, "planId");
  await mutate(`/plan/meals/${planId}`, (sql, ctx) => meals.swapPlanItem(sql, ctx, s(fd, "itemId"), s(fd, "recipeId")));
}

export async function confirmMealPlanAction(fd: FormData) {
  const planId = s(fd, "planId");
  await mutate(`/plan/meals/${planId}`, (sql, ctx) => meals.confirmMealPlan(sql, ctx, planId), { to: () => `/plan/meals/${planId}?confirmed=1` });
}

export async function archiveMealPlanAction(fd: FormData) {
  const planId = s(fd, "planId");
  await mutate(`/plan/meals/${planId}`, (sql, ctx) => meals.archiveMealPlan(sql, ctx, planId), { to: () => "/plan/meals" });
}

// ───────── Entrenamiento ─────────
export async function createWorkoutPlanAction(fd: FormData) {
  await mutate("/plan/workouts", (sql, ctx) => wk.createPlan(sql, ctx, formObject(fd)), { to: (id) => `/plan/workouts/${id}` });
}

export async function archiveWorkoutPlanAction(fd: FormData) {
  const planId = s(fd, "planId");
  await mutate(`/plan/workouts/${planId}`, (sql, ctx) => wk.setPlanArchived(sql, ctx, planId, s(fd, "archived") === "1"), { to: () => "/plan/workouts" });
}

export async function addPlanExerciseAction(fd: FormData) {
  const planId = s(fd, "planId");
  await mutate(`/plan/workouts/${planId}`, (sql, ctx) => wk.addPlanExercise(sql, ctx, formObject(fd)));
}

export async function removePlanExerciseAction(fd: FormData) {
  await mutate(`/plan/workouts/${s(fd, "planId")}`, (sql, ctx) => wk.removePlanExercise(sql, ctx, s(fd, "id")));
}

export async function createExerciseAction(fd: FormData) {
  await mutate(back(fd, "/plan/workouts"), (sql, ctx) => wk.createExercise(sql, ctx, formObject(fd)));
}

export async function scheduleWorkoutAction(fd: FormData) {
  await mutate(back(fd, "/plan/workouts"), async (sql, ctx) => {
    const p = await profile.getProfile(sql, ctx);
    return wk.scheduleSession(sql, ctx, { ...formObject(fd), timezone: p.timezone });
  }, { to: (id) => `/plan/workouts/session/${id}` });
}

export async function logSetAction(fd: FormData) {
  const sessionId = s(fd, "sessionId");
  await mutate(`/plan/workouts/session/${sessionId}`, (sql, ctx) => wk.logSet(sql, ctx, formObject(fd)));
}

export async function deleteSetAction(fd: FormData) {
  await mutate(`/plan/workouts/session/${s(fd, "sessionId")}`, (sql, ctx) => wk.deleteSet(sql, ctx, s(fd, "id")));
}

export async function completeWorkoutAction(fd: FormData) {
  const sessionId = s(fd, "sessionId");
  await mutate(`/plan/workouts/session/${sessionId}`, (sql, ctx) => wk.completeSession(sql, ctx, formObject(fd)), { to: () => `/plan/workouts/session/${sessionId}?done=1` });
}

export async function skipWorkoutAction(fd: FormData) {
  const sessionId = s(fd, "sessionId");
  await mutate(`/plan/workouts/session/${sessionId}`, (sql, ctx) => wk.skipSession(sql, ctx, sessionId), { to: () => "/plan/workouts" });
}

export async function deleteWorkoutAction(fd: FormData) {
  const sessionId = s(fd, "sessionId");
  await mutate(`/plan/workouts/session/${sessionId}`, (sql, ctx) => wk.deleteSession(sql, ctx, sessionId), { to: () => "/plan/workouts" });
}

// ───────── Avisos ─────────
export async function markNotificationsReadAction(fd: FormData) {
  const id = s(fd, "id");
  await mutate("/notifications", (sql) => notif.markRead(sql, id || undefined));
}
