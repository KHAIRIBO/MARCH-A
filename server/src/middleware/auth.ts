import type { RequestHandler } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { config } from "../config.js";
import { supabase } from "../database.js";
import { HttpError } from "../http.js";

const cookieName = "marcha_session";

export const sessionCookie = {
  name: cookieName,
  options: {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: "strict" as const,
    path: "/",
    maxAge: 8 * 60 * 60 * 1000,
  },
};

declare global {
  namespace Express {
    interface Request {
      userId?: string;
      roleNames?: string[];
    }
  }
}

export const requireUser: RequestHandler = async (request, _response, next) => {
  const token = request.cookies?.[cookieName] as string | undefined;
  if (!token) {
    next(new HttpError(401, "AUTHENTICATION_REQUIRED", "Please sign in to continue."));
    return;
  }
  let secret: string;
  try {
    secret = requireJwtSecret();
  } catch (error) {
    next(error);
    return;
  }

  let userId: string;
  try {
    const payload = jwt.verify(token, secret, { issuer: "marcha-api" });
    if (typeof payload === "string" || typeof payload.sub !== "string") {
      throw new Error("Invalid session.");
    }
    userId = payload.sub;
  } catch {
    next(new HttpError(401, "INVALID_SESSION", "Your session is invalid or has expired."));
    return;
  }

  const { data: user, error: userError } = await supabase.from("User")
    .select("id,isActive").eq("id", userId).maybeSingle();
  if (userError) {
    next(new Error(`Could not validate session: ${userError.message}`));
    return;
  }
  if (!user?.isActive) {
    next(new HttpError(401, "INVALID_SESSION", "Your account is inactive or your session has expired."));
    return;
  }

  const { data: assignments, error: assignmentsError } = await supabase.from("UserRole")
    .select("roleId").eq("userId", userId);
  if (assignmentsError) {
    next(new Error(`Could not load user roles: ${assignmentsError.message}`));
    return;
  }
  const roleIds = (assignments ?? []).map((assignment) => assignment.roleId);
  const { data: roles, error: rolesError } = roleIds.length
    ? await supabase.from("Role").select("name").in("id", roleIds)
    : { data: [], error: null };
  if (rolesError) {
    next(new Error(`Could not load roles: ${rolesError.message}`));
    return;
  }
  request.userId = user.id;
  request.roleNames = (roles ?? []).map((role) => role.name);
  next();
};

export const requireAdmin: RequestHandler = (request, _response, next) => {
  if (!request.userId || !request.roleNames?.includes("admin")) {
    next(new HttpError(403, "ADMIN_REQUIRED", "Administrator access is required."));
    return;
  }
  next();
};

export function createSessionToken(userId: string): string {
  const secret = requireJwtSecret();
  return jwt.sign({ sub: userId }, secret, {
    expiresIn: "8h",
    issuer: "marcha-api",
  });
}

export function readSessionSubject(payload: string | JwtPayload): string | null {
  return typeof payload === "string" || typeof payload.sub !== "string" ? null : payload.sub;
}

function requireJwtSecret(): string {
  if (config.JWT_SECRET) return config.JWT_SECRET;
  throw new HttpError(
    503,
    "AUTHENTICATION_NOT_CONFIGURED",
    "Authentication is unavailable until JWT_SECRET is configured on the server.",
  );
}
