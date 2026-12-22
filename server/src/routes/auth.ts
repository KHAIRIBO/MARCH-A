import { Router } from "express";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { AuthSession, AuthUser } from "@supabase/supabase-js";
import { readBearerToken } from "../bearer.js";
import { logLogin } from "../activity.js";
import {
  createCustomerProfile,
  findAppUserByAuthId,
  linkLegacyProfile,
  loadRoleNames,
  throwIfAuthMigrationMissing,
} from "../auth-profile.js";
import { createSupabaseAuthClient } from "../supabase-auth.js";
import { supabase } from "../database.js";
import { HttpError } from "../http.js";
import { clearSessionCookies, requireUser, setSessionCookies } from "../middleware/auth.js";

const router = Router();

const credentialsSchema = z.object({
  email: z.string().email().max(254).transform((value) => value.trim().toLowerCase()),
  password: z.string().min(12).max(128),
});

const loginSchema = credentialsSchema.extend({
  password: z.string().min(1).max(128),
});

const registerSchema = credentialsSchema.extend({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  phone: z.string().trim().regex(/^(?:\+216)?[24579]\d{7}$/).optional(),
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

async function findAuthUserByEmail(email: string): Promise<AuthUser | null> {
  for (let page = 1; ; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new HttpError(503, "AUTHENTICATION_UNAVAILABLE", "Supabase authentication is temporarily unavailable.");
    const user = data.users.find((candidate) => candidate.email?.toLowerCase() === email);
    if (user) return user;
    if (data.users.length < 1000) return null;
  }
}

async function migrateLegacyAccount(email: string, password: string): Promise<AuthUser> {
  const { data: legacyUser, error: lookupError } = await supabase.from("User")
    .select("id,email,firstName,lastName,passwordHash,authUserId,isActive")
    .eq("email", email).maybeSingle();
  if (lookupError) {
    throwIfAuthMigrationMissing(lookupError);
    throw new Error(`Could not load legacy account: ${lookupError.message}`);
  }
  if (!legacyUser || !legacyUser.isActive || !legacyUser.passwordHash || legacyUser.authUserId
    || !(await bcrypt.compare(password, legacyUser.passwordHash))) {
    throw new HttpError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }

  const userMetadata = { firstName: legacyUser.firstName, lastName: legacyUser.lastName };
  const { data: created, error: createError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: userMetadata,
  });
  let authUser: AuthUser;
  let createdDuringMigration = false;

  if (createError) {
    const existingAuthUser = await findAuthUserByEmail(email);
    if (!existingAuthUser) {
      throw new HttpError(503, "ACCOUNT_MIGRATION_FAILED", "Could not migrate this account to Supabase Auth.");
    }
    const { data: updated, error: updateError } = await supabase.auth.admin.updateUserById(existingAuthUser.id, {
      password,
      email_confirm: true,
      user_metadata: userMetadata,
    });
    if (updateError) {
      throw new HttpError(503, "ACCOUNT_MIGRATION_FAILED", "Could not migrate this account to Supabase Auth.");
    }
    authUser = updated.user;
  } else {
    if (!created.user) {
      throw new HttpError(503, "ACCOUNT_MIGRATION_FAILED", "Could not migrate this account to Supabase Auth.");
    }
    authUser = created.user;
    createdDuringMigration = true;
  }

  const { data: linked, error: linkError } = await supabase.from("User")
    .update({ authUserId: authUser.id, passwordHash: null, updatedAt: new Date().toISOString() })
    .eq("id", legacyUser.id)
    .is("authUserId", null)
    .select("id")
    .maybeSingle();
  if (linkError || !linked) {
    if (createdDuringMigration) {
      const { error: cleanupError } = await supabase.auth.admin.deleteUser(authUser.id);
      if (cleanupError) console.error("Could not remove incomplete Supabase Auth account:", cleanupError.code);
    }
    if (linkError) {
      throwIfAuthMigrationMissing(linkError);
      throw new Error(`Could not link migrated account: ${linkError.message}`);
    }
    throw new HttpError(409, "ACCOUNT_LINK_CONFLICT", "This account was linked to another authentication identity.");
  }

  return authUser;
}

/** Signs in with email and password (migrating a legacy account if needed). Shared by the web and the app. */
async function signIn(body: unknown) {
  const credentials = loginSchema.parse(body);
  const auth = createSupabaseAuthClient();
  let { data, error } = await auth.auth.signInWithPassword(credentials);

  if (error) {
    if (error.code === "email_not_confirmed") {
      throw new HttpError(403, "EMAIL_NOT_CONFIRMED", "Confirm your email before signing in.");
    }
    if (error.status === 429) {
      throw new HttpError(429, "AUTH_RATE_LIMITED", "Too many sign-in attempts. Try again later.");
    }
    if (error.code !== "invalid_credentials") {
      throw new HttpError(503, "AUTHENTICATION_UNAVAILABLE", "Supabase authentication is temporarily unavailable.");
    }
    const migratedUser = await migrateLegacyAccount(credentials.email, credentials.password);
    const retry = await auth.auth.signInWithPassword(credentials);
    if (retry.error || !retry.data.session) {
      throw new HttpError(503, "ACCOUNT_MIGRATION_FAILED", "The account was migrated but could not start a session. Try signing in again.");
    }
    data = retry.data;
    if (data.user.id !== migratedUser.id) {
      throw new HttpError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
    }
  }

  if (!data.session || !data.user) {
    throw new HttpError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }

  const user = await findAppUserByAuthId(data.user.id) ?? await linkLegacyProfile(data.user);
  if (!user.isActive) {
    throw new HttpError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }
  const roles = await loadRoleNames(user.id);
  await logLogin(user.id, roles);
  return {
    session: data.session,
    user: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, roles },
  };
}

router.post("/login", loginLimiter, async (request, response) => {
  const { session, user } = await signIn(request.body);
  setSessionCookies(response, session);
  response.json({ user });
});

// ---------------------------------------------------------------------------
// Mobile app: same sign-in, but the tokens come back in the body (no cookies).
// ---------------------------------------------------------------------------
function mobileTokens(session: AuthSession) {
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: new Date((session.expires_at ?? Math.floor(Date.now() / 1000) + session.expires_in) * 1000).toISOString(),
  };
}

router.post("/mobile/login", loginLimiter, async (request, response) => {
  const { session, user } = await signIn(request.body);
  response.set("Cache-Control", "no-store");
  response.json({ user, ...mobileTokens(session) });
});

// Refreshing is routine (every app start, every hour): a wider limit than sign-in, since many phones share one carrier IP.
const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

router.post("/mobile/refresh", refreshLimiter, async (request, response) => {
  const { refreshToken } = z.object({ refreshToken: z.string().min(10).max(4096) }).parse(request.body);
  const { data, error } = await createSupabaseAuthClient().auth.refreshSession({ refresh_token: refreshToken });
  if (error && (error.status === undefined || error.status === 429 || error.status >= 500)) {
    throw new HttpError(503, "SESSION_REFRESH_UNAVAILABLE", "Supabase authentication is temporarily unavailable.");
  }
  if (error || !data.session || !data.user) {
    throw new HttpError(401, "INVALID_SESSION", "Your session is invalid or has expired.");
  }
  const user = await findAppUserByAuthId(data.user.id);
  if (!user?.isActive) throw new HttpError(401, "INVALID_SESSION", "Your account is inactive or your session has expired.");
  response.set("Cache-Control", "no-store");
  response.json(mobileTokens(data.session));
});

router.post("/mobile/logout", requireUser, async (request, response) => {
  const accessToken = readBearerToken(request.get("authorization"));
  if (accessToken) {
    const { error } = await supabase.auth.admin.signOut(accessToken, "local");
    if (error && error.status !== 401 && error.status !== 404) {
      throw new HttpError(503, "LOGOUT_UNAVAILABLE", "Could not revoke the Supabase session. Please try again.");
    }
  }
  response.json({ ok: true });
});

router.post("/register", loginLimiter, async (request, response) => {
  const input = registerSchema.parse(request.body);
  const { data: existingProfile, error: profileLookupError } = await supabase.from("User")
    .select("id").eq("email", input.email).maybeSingle();
  if (profileLookupError) throw new Error(`Could not check existing account: ${profileLookupError.message}`);
  if (existingProfile) {
    throw new HttpError(409, "EMAIL_IN_USE", "An account with this email already exists. Sign in to migrate it.");
  }

  const auth = createSupabaseAuthClient();
  const { data, error } = await auth.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      data: { firstName: input.firstName, lastName: input.lastName, phone: input.phone ?? null },
    },
  });
  if (error || !data.user || data.user.identities?.length === 0) {
    if (error?.status === 422 || data.user?.identities?.length === 0) {
      throw new HttpError(409, "EMAIL_IN_USE", "An account with this email already exists.");
    }
    if (error?.status === 429) {
      throw new HttpError(429, "AUTH_RATE_LIMITED", "Too many registration attempts. Try again later.");
    }
    throw new HttpError(503, "REGISTRATION_UNAVAILABLE", "Could not create an account with Supabase Auth.");
  }

  let user;
  try {
    user = await createCustomerProfile(data.user, input);
  } catch (profileError) {
    const { error: cleanupError } = await supabase.auth.admin.deleteUser(data.user.id);
    if (cleanupError) console.error("Could not remove incomplete Supabase Auth account:", cleanupError.code);
    throw profileError;
  }

  const roles = ["customer"];
  if (data.session) setSessionCookies(response, data.session);
  response.status(201).json({
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles,
    },
    confirmationRequired: !data.session,
  });
});

router.post("/logout", async (request, response) => {
  const refreshToken = request.cookies?.marcheo_refresh as string | undefined;
  clearSessionCookies(response);
  if (refreshToken) {
    const auth = createSupabaseAuthClient();
    const { data, error } = await auth.auth.refreshSession({ refresh_token: refreshToken });
    if (error && error.status !== 400) {
      throw new HttpError(503, "LOGOUT_UNAVAILABLE", "Could not revoke the Supabase session. Please try again.");
    }
    if (data.session) {
      const { error: logoutError } = await auth.auth.signOut({ scope: "local" });
      if (logoutError) {
        throw new HttpError(503, "LOGOUT_UNAVAILABLE", "Could not revoke the Supabase session. Please try again.");
      }
    }
  }
  response.status(204).end();
});

router.get("/me", requireUser, async (request, response) => {
  const { data: user, error } = await supabase.from("User")
    .select("id,email,firstName,lastName,phone,createdAt").eq("id", request.userId).maybeSingle();
  if (error) throw new Error(`Could not load account: ${error.message}`);
  if (!user) throw new HttpError(401, "INVALID_SESSION", "Your session has expired.");
  response.json({ user: { ...user, roles: request.roleNames ?? [] } });
});

const profileLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (request) => request.userId ?? request.ip ?? "anonymous",
});

// The signed-in user edits their own name and phone. The id comes from the session.
router.patch("/me", requireUser, profileLimiter, async (request, response) => {
  const input = z.object({
    firstName: z.string().trim().min(1).max(80),
    lastName: z.string().trim().min(1).max(80),
    phone: z.union([z.literal(""), z.string().trim().regex(/^(?:\+216)?[24579]\d{7}$/)]).optional()
      .transform((value) => value ? value : null),
  }).parse(request.body);
  const { data: user, error } = await supabase.from("User")
    .update({ ...input, updatedAt: new Date().toISOString() })
    .eq("id", request.userId)
    .select("id,email,firstName,lastName,phone,createdAt").maybeSingle();
  if (error) throw new Error(`Could not update account: ${error.message}`);
  if (!user) throw new HttpError(401, "INVALID_SESSION", "Your session has expired.");
  response.json({ user: { ...user, roles: request.roleNames ?? [] } });
});

// Password change: the current password is checked with Supabase Auth first.
router.post("/password", requireUser, profileLimiter, async (request, response) => {
  const input = z.object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(12).max(128),
  }).parse(request.body);
  if (input.currentPassword === input.newPassword) {
    throw new HttpError(400, "SAME_PASSWORD", "Choose a password different from the current one.");
  }
  const { data: user, error } = await supabase.from("User")
    .select("email,authUserId").eq("id", request.userId).maybeSingle();
  if (error) throw new Error(`Could not load account: ${error.message}`);
  if (!user?.authUserId) throw new HttpError(401, "INVALID_SESSION", "Your session has expired.");
  const auth = createSupabaseAuthClient();
  const check = await auth.auth.signInWithPassword({ email: user.email, password: input.currentPassword });
  if (check.error || check.data.user?.id !== user.authUserId) {
    if (check.error?.status === 429) throw new HttpError(429, "AUTH_RATE_LIMITED", "Too many attempts. Try again later.");
    throw new HttpError(400, "WRONG_PASSWORD", "The current password is incorrect.");
  }
  await auth.auth.signOut({ scope: "local" }).catch(() => undefined);
  const { error: updateError } = await supabase.auth.admin.updateUserById(user.authUserId, { password: input.newPassword });
  if (updateError) throw new HttpError(503, "PASSWORD_UPDATE_FAILED", "The password could not be changed. Try again later.");
  response.status(204).end();
});

export default router;
