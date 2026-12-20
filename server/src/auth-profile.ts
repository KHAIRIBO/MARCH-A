import { randomUUID } from "node:crypto";
import type { AuthUser } from "@supabase/supabase-js";
import { supabase } from "./database.js";
import { HttpError } from "./http.js";

export type AppUser = {
  id: string;
  authUserId: string;
  email: string;
  firstName: string;
  lastName: string;
  isActive: boolean;
};

const userFields = "id,authUserId,email,firstName,lastName,isActive";

export function throwIfAuthMigrationMissing(error: { code?: string; message?: string }): void {
  const message = error.message ?? "";
  const missingIdentityColumn = /authUserId/i.test(message)
    && (error.code === "42703" || error.code === "PGRST204" || /does not exist|schema cache/i.test(message));
  const requiredLegacyHash = /passwordHash/i.test(message)
    && (error.code === "23502" || /not-null constraint|cannot be null/i.test(message));
  if (missingIdentityColumn || requiredLegacyHash) {
    throw new HttpError(
      503,
      "AUTH_SCHEMA_NOT_READY",
      "Apply the Supabase Auth identity migration before using authentication.",
    );
  }
}

export async function findAppUserByAuthId(authUserId: string): Promise<AppUser | null> {
  const { data, error } = await supabase.from("User")
    .select(userFields).eq("authUserId", authUserId).maybeSingle();
  if (error) {
    throwIfAuthMigrationMissing(error);
    throw new Error(`Could not load account profile: ${error.message}`);
  }
  return data;
}

export async function linkLegacyProfile(authUser: AuthUser): Promise<AppUser> {
  if (!authUser.email) {
    throw new HttpError(401, "INVALID_SESSION", "Your account has no email address.");
  }

  const { data: existing, error: lookupError } = await supabase.from("User")
    .select(userFields).eq("email", authUser.email.toLowerCase()).maybeSingle();
  if (lookupError) {
    throwIfAuthMigrationMissing(lookupError);
    throw new Error(`Could not load account profile: ${lookupError.message}`);
  }
  if (!existing) {
    throw new HttpError(403, "ACCOUNT_PROFILE_NOT_FOUND", "This account is not registered with MARCHA.");
  }
  if (existing.authUserId === authUser.id) return existing;
  if (existing.authUserId) {
    throw new HttpError(409, "ACCOUNT_LINK_CONFLICT", "This account is linked to a different authentication identity.");
  }
  if (!authUser.email_confirmed_at) {
    throw new HttpError(403, "EMAIL_NOT_CONFIRMED", "Confirm your email before linking this account.");
  }

  const { data: linked, error: linkError } = await supabase.from("User")
    .update({ authUserId: authUser.id, passwordHash: null, updatedAt: new Date().toISOString() })
    .eq("id", existing.id)
    .is("authUserId", null)
    .select(userFields)
    .maybeSingle();
  if (linkError) {
    throwIfAuthMigrationMissing(linkError);
    throw new Error(`Could not link account to Supabase Auth: ${linkError.message}`);
  }
  if (linked) return linked;

  const { data: concurrentLink, error: concurrentError } = await supabase.from("User")
    .select(userFields).eq("authUserId", authUser.id).maybeSingle();
  if (concurrentError) throw new Error(`Could not validate account link: ${concurrentError.message}`);
  if (concurrentLink) return concurrentLink;
  throw new HttpError(409, "ACCOUNT_LINK_CONFLICT", "This account was linked to another authentication identity.");
}

export async function createCustomerProfile(
  authUser: AuthUser,
  details: { firstName: string; lastName: string; phone?: string },
): Promise<AppUser> {
  if (!authUser.email) {
    throw new HttpError(400, "EMAIL_REQUIRED", "An email address is required to create an account.");
  }

  const { data: customerRole, error: roleLookupError } = await supabase.from("Role")
    .select("id").eq("name", "customer").maybeSingle();
  if (roleLookupError) throw new Error(`Could not find customer role: ${roleLookupError.message}`);
  if (!customerRole) {
    throw new HttpError(503, "ROLES_NOT_CONFIGURED", "Customer registration is not configured.");
  }

  const now = new Date().toISOString();
  const { data: user, error: userError } = await supabase.from("User").insert({
    id: randomUUID(),
    authUserId: authUser.id,
    email: authUser.email.toLowerCase(),
    passwordHash: null,
    firstName: details.firstName,
    lastName: details.lastName,
    phone: details.phone ?? null,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  }).select(userFields).single();
  if (userError) {
    throwIfAuthMigrationMissing(userError);
    if (userError.code === "23505") {
      throw new HttpError(409, "EMAIL_IN_USE", "An account with this email already exists.");
    }
    throw new Error(`Could not create account profile: ${userError.message}`);
  }

  const { error: assignmentError } = await supabase.from("UserRole").insert({
    userId: user.id,
    roleId: customerRole.id,
  });
  if (assignmentError) {
    const { error: cleanupError } = await supabase.from("User").delete().eq("id", user.id);
    if (cleanupError) console.error("Could not remove incomplete account profile:", cleanupError.message);
    throw new Error(`Could not assign customer role: ${assignmentError.message}`);
  }

  // The account still works if the bonus cannot be granted; it is logged for follow-up.
  const { error: bonusError } = await supabase.rpc("grant_signup_bonus", { p_user_id: user.id });
  if (bonusError) console.error("Could not grant the welcome bonus:", bonusError.message);

  return user;
}

export async function loadRoleNames(userId: string): Promise<string[]> {
  const { data: assignments, error: assignmentError } = await supabase.from("UserRole")
    .select("roleId").eq("userId", userId);
  if (assignmentError) throw new Error(`Could not load account roles: ${assignmentError.message}`);
  const roleIds = (assignments ?? []).map((assignment) => assignment.roleId);
  if (!roleIds.length) return [];

  const { data: roles, error: roleError } = await supabase.from("Role")
    .select("name").in("id", roleIds);
  if (roleError) throw new Error(`Could not load roles: ${roleError.message}`);
  return (roles ?? []).map((role) => role.name);
}
