import type { Request } from "express";
import { supabase } from "./database.js";
import { notifyAdmins } from "./notifications.js";
import { isSuspicious, suspiciousFailureCodes } from "./payments-core.js";

type ActivityInput = {
  action: string;
  summary: string;
  entityType?: string;
  entityId?: string;
  details?: Record<string, unknown>;
};

type ActivityRecord = ActivityInput & { actorUserId: string; actorRole: string };

function roleOf(roles: string[]): string {
  return roles.includes("admin") ? "admin" : roles.includes("employee") ? "employee" : "customer";
}

/** Writes one activity row. Never blocks the action itself: failures go to the server log. */
export async function recordActivity(record: ActivityRecord): Promise<void> {
  const { error } = await supabase.from("ActivityLog").insert({
    actorUserId: record.actorUserId,
    actorRole: record.actorRole,
    action: record.action,
    entityType: record.entityType ?? null,
    entityId: record.entityId ?? null,
    summary: record.summary,
    details: record.details ?? {},
  });
  if (error) console.error("Could not record activity:", record.action, error.message);
}

/** Records what the signed-in user did (actor and role come from the session, not the browser). */
export async function logActivity(request: Request, input: ActivityInput): Promise<void> {
  if (!request.userId) return;
  await recordActivity({ ...input, actorUserId: request.userId, actorRole: roleOf(request.roleNames ?? []) });
}

export async function logLogin(userId: string, roles: string[]): Promise<void> {
  const role = roleOf(roles);
  if (role === "customer") return; // Only staff logins are monitored.
  await recordActivity({ actorUserId: userId, actorRole: role, action: "staff_login", summary: "Connexion" });
}

const failureWindowMs = 15 * 60 * 1000;

/**
 * Logs a failed payment or recharge attempt. After repeated failures in 15 minutes,
 * admins get a "suspicious activity" alert (at most one per account per window).
 */
const failureLabels = {
  payment: { action: "payment_failed", label: "Paiement refusé" },
  recharge: { action: "recharge_failed", label: "Recharge refusée" },
  transfer: { action: "transfer_failed", label: "Envoi de crédit refusé" },
} as const;

export async function logFailure(request: Request, kind: keyof typeof failureLabels, code: string, details: Record<string, unknown> = {}): Promise<void> {
  if (!request.userId) return;
  await logActivity(request, {
    action: failureLabels[kind].action,
    entityType: "user",
    entityId: request.userId,
    summary: `${failureLabels[kind].label} : ${code}`,
    details: { code, ...details },
  });
  if (!suspiciousFailureCodes.has(code) && code !== "INSUFFICIENT_BALANCE") return;

  const since = new Date(Date.now() - failureWindowMs).toISOString();
  const [{ count: failures }, { count: alreadyFlagged }] = await Promise.all([
    supabase.from("ActivityLog").select("id", { count: "exact", head: true })
      .eq("actorUserId", request.userId).in("action", ["payment_failed", "recharge_failed", "transfer_failed"]).gte("createdAt", since),
    supabase.from("ActivityLog").select("id", { count: "exact", head: true })
      .eq("action", "suspicious_activity").eq("entityId", request.userId).gte("createdAt", since),
  ]);
  if (!isSuspicious(failures ?? 0) || (alreadyFlagged ?? 0) > 0) return;

  await logActivity(request, {
    action: "suspicious_activity",
    entityType: "user",
    entityId: request.userId,
    summary: `Activité suspecte : ${failures} échecs en 15 minutes (dernier : ${code})`,
    details: { failures, lastCode: code },
  });
  await notifyAdmins({
    type: "suspicious_activity",
    title: "Activité suspecte détectée",
    body: `Un compte a enchaîné ${failures} paiements ou recharges refusés en 15 minutes. Voir le Journal.`,
    link: "/admin",
  });
}
