import { supabase } from "./database.js";

export type NotificationInput = {
  type: string;
  title: string;
  body?: string;
  link?: string;
  /** Same key for the same user is stored once (used for the daily summary). */
  dedupeKey?: string;
};

/** In-app notification. Never blocks the action that triggered it. */
export async function notify(userId: string | null | undefined, input: NotificationInput): Promise<void> {
  if (!userId) return;
  const { error } = await supabase.from("Notification").insert({
    userId,
    type: input.type,
    title: input.title,
    body: input.body ?? null,
    link: input.link ?? null,
    dedupeKey: input.dedupeKey ?? null,
  });
  if (error && error.code !== "23505") console.error("Could not create notification:", input.type, error.message);
}

let adminRoleId: string | null = null;

export async function notifyAdmins(input: NotificationInput, exceptUserId?: string): Promise<void> {
  if (!adminRoleId) {
    const { data } = await supabase.from("Role").select("id").eq("name", "admin").maybeSingle();
    adminRoleId = data?.id ?? null;
  }
  if (!adminRoleId) return;
  const { data: admins, error } = await supabase.from("UserRole").select("userId").eq("roleId", adminRoleId);
  if (error) {
    console.error("Could not load admins for notification:", error.message);
    return;
  }
  await Promise.all((admins ?? [])
    .filter((admin) => admin.userId !== exceptUserId)
    .map((admin) => notify(admin.userId, input)));
}
