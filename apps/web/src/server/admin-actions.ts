"use server";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { getDb } from "./db";
import { requireUser } from "./session";
import { toDomainError } from "@/core/errors";
import { createCampaign, deleteCampaign, ensurePresets } from "@/core/distribution";

const BACK = "/admin/qr-codes";
const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function createCampaignAction(fd: FormData) {
  const userId = await requireUser();
  let err: string | null = null;
  try {
    await createCampaign(await getDb(), userId, {
      slug: s(fd, "slug"), name: s(fd, "name"), destination: s(fd, "destination"),
      source: s(fd, "source"), medium: s(fd, "medium"), campaign: s(fd, "campaign"), content: s(fd, "content"),
    });
  } catch (e) { err = e instanceof ZodError ? "VALIDATION_FAILED" : toDomainError(e).code; }
  redirect(err ? `${BACK}?e=${err}` : `${BACK}?ok=1`);
}

export async function presetCampaignsAction() {
  const userId = await requireUser();
  await ensurePresets(await getDb(), userId).catch(() => undefined);
  redirect(BACK);
}

export async function deleteCampaignAction(fd: FormData) {
  const userId = await requireUser();
  if (s(fd, "confirm") !== "BORRAR") redirect(`${BACK}?e=VALIDATION_FAILED`);
  await deleteCampaign(await getDb(), userId, s(fd, "slug")).catch(() => undefined);
  redirect(BACK);
}
