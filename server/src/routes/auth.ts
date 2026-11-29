import { randomUUID } from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { supabase } from "../database.js";
import { HttpError } from "../http.js";
import { createSessionToken, requireUser, sessionCookie } from "../middleware/auth.js";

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

router.post("/login", loginLimiter, async (request, response) => {
  const credentials = loginSchema.parse(request.body);
  const { data: user, error } = await supabase.from("User").select("*")
    .eq("email", credentials.email).maybeSingle();
  if (error) throw new Error(`Could not look up account: ${error.message}`);

  if (!user || !user.isActive || !(await bcrypt.compare(credentials.password, user.passwordHash))) {
    throw new HttpError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }

  const { data: assignments, error: assignmentError } = await supabase.from("UserRole")
    .select("roleId").eq("userId", user.id);
  if (assignmentError) throw new Error(`Could not load account roles: ${assignmentError.message}`);
  const roleIds = (assignments ?? []).map((assignment) => assignment.roleId);
  const { data: roles, error: roleError } = roleIds.length
    ? await supabase.from("Role").select("name").in("id", roleIds)
    : { data: [], error: null };
  if (roleError) throw new Error(`Could not load roles: ${roleError.message}`);

  response.cookie(sessionCookie.name, createSessionToken(user.id), sessionCookie.options);
  response.json({
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: (roles ?? []).map((role) => role.name),
    },
  });
});

router.post("/register", loginLimiter, async (request, response) => {
  const input = registerSchema.parse(request.body);
  const passwordHash = await bcrypt.hash(input.password, 12);
  const id = randomUUID();
  const now = new Date().toISOString();
  const { data: user, error } = await supabase.from("User").insert({
    id,
    email: input.email,
    passwordHash,
    firstName: input.firstName,
    lastName: input.lastName,
    phone: input.phone ?? null,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  }).select("id,email,firstName,lastName").single();
  if (error) {
    if (error.code === "23505") throw new HttpError(409, "EMAIL_IN_USE", "An account with this email already exists.");
    throw new Error(`Could not create account: ${error.message}`);
  }
  const { data: customerRole, error: roleError } = await supabase.from("Role")
    .select("id").eq("name", "customer").maybeSingle();
  if (roleError) throw new Error(`Could not find customer role: ${roleError.message}`);
  if (!customerRole) throw new HttpError(503, "ROLES_NOT_CONFIGURED", "Customer registration is not configured.");
  const { error: assignmentError } = await supabase.from("UserRole").insert({
    userId: id,
    roleId: customerRole.id,
  });
  if (assignmentError) {
    await supabase.from("User").delete().eq("id", id);
    throw new Error(`Could not assign customer role: ${assignmentError.message}`);
  }

  response.status(201).json({ user: { ...user, roles: ["customer"] } });
});

router.post("/logout", (_request, response) => {
  response.clearCookie(sessionCookie.name, sessionCookie.options);
  response.status(204).end();
});

router.get("/me", requireUser, async (request, response) => {
  const { data: user, error } = await supabase.from("User")
    .select("id,email,firstName,lastName").eq("id", request.userId).maybeSingle();
  if (error) throw new Error(`Could not load account: ${error.message}`);
  if (!user) throw new HttpError(401, "INVALID_SESSION", "Your session has expired.");
  response.json({ user: { ...user, roles: request.roleNames ?? [] } });
});

export default router;
