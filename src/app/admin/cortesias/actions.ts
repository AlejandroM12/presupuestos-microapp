"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminUser } from "@/server/auth/admin";
import { BenefitError, grantBenefit, revokeBenefit } from "@/services/benefits";

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

/** Vacío = permanente; si no, número entero de días (la validación final es del servicio). */
function parseDays(raw: string): number | null {
  const v = raw.trim();
  if (v === "") return null;
  return /^\d+$/.test(v) ? Number(v) : Number.NaN;
}

async function run(fn: (actorId: string) => Promise<string>) {
  // Cada acción revalida el rol ADMIN en la base antes de operar.
  const admin = await requireAdminUser();
  let target: string;
  try {
    target = await fn(admin.id);
    revalidatePath("/admin", "layout");
  } catch (error) {
    if (error instanceof BenefitError) {
      redirect(`/admin/cortesias?error=${encodeURIComponent(error.message)}`);
    }
    throw error;
  }
  redirect(target);
}

export async function grantBenefitAction(form: FormData) {
  await run(async (actorId) => {
    const days = form.get("permanent") === "on" ? null : parseDays(text(form, "days"));
    const benefit = await grantBenefit({
      email: text(form, "email"),
      kind: text(form, "kind"),
      days: Number.isNaN(days) ? "invalid" : days,
      reason: text(form, "reason"),
      actorId,
    });
    return `/admin/cortesias?ok=${benefit.kind === "PRO" ? "pro" : "pack"}`;
  });
}

export async function revokeBenefitAction(form: FormData) {
  await run(async (actorId) => {
    await revokeBenefit({
      benefitId: text(form, "benefitId"),
      reason: text(form, "reason"),
      actorId,
    });
    return "/admin/cortesias?ok=revoked";
  });
}
