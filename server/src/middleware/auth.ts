import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { AuthSession, AuthUser } from "@supabase/supabase-js";
import { findAppUserByAuthId, loadRoleNames } from "../auth-profile.js";
import { config } from "../config.js";
import { readBearerToken } from "../bearer.js";
import { HttpError } from "../http.js";
import { createSupabaseAuthClient } from "../supabase-auth.js";

const accessCookieName = "marcheo_access";
const refreshCookieName = "marcheo_refresh";
const refreshMaxAge = 30 * 24 * 60 * 60 * 1000;

const cookieOptions = {
  httpOnly: true,
  secure: config.isProduction,
  sameSite: "strict" as const,
  path: "/",
};

function isTemporaryAuthError(error: { status?: number }): boolean {
  return error.status === undefined || error.status === 429 || error.status >= 500;
}

declare global {
  namespace Express {
    interface Request {
      userId?: string;
      roleNames?: string[];
    }
  }
}

export function setSessionCookies(response: Response, session: AuthSession): void {
  response.cookie(accessCookieName, session.access_token, {
    ...cookieOptions,
    maxAge: session.expires_in * 1000,
  });
  response.cookie(refreshCookieName, session.refresh_token, {
    ...cookieOptions,
    maxAge: refreshMaxAge,
  });
  response.clearCookie("marcha_session", cookieOptions);
}

export function clearSessionCookies(response: Response): void {
  response.clearCookie(accessCookieName, cookieOptions);
  response.clearCookie(refreshCookieName, cookieOptions);
  response.clearCookie("marcha_session", cookieOptions);
}

export const requireUser: RequestHandler = async (request, response, next) => {
  // The mobile app sends a bearer token: it replaces cookies, with no refresh and no cookie writes.
  const bearerToken = readBearerToken(request.get("authorization"));
  if (bearerToken) {
    let bearerUser: AuthUser | null = null;
    try {
      const { data, error } = await createSupabaseAuthClient().auth.getUser(bearerToken);
      if (error && isTemporaryAuthError(error)) {
        next(new HttpError(503, "SESSION_VALIDATION_UNAVAILABLE", "Supabase authentication is temporarily unavailable."));
        return;
      }
      if (!error) bearerUser = data.user;
    } catch (error) {
      console.error("Supabase bearer validation failed:", error instanceof Error ? error.name : "UnknownError");
      next(new HttpError(503, "SESSION_VALIDATION_UNAVAILABLE", "Supabase authentication is temporarily unavailable."));
      return;
    }
    if (!bearerUser) {
      next(new HttpError(401, "INVALID_SESSION", "Your session is invalid or has expired."));
      return;
    }
    await attachAppUser(request, bearerUser, next, () => undefined);
    return;
  }

  const accessToken = request.cookies?.[accessCookieName] as string | undefined;
  const refreshToken = request.cookies?.[refreshCookieName] as string | undefined;
  if (!accessToken && !refreshToken) {
    clearSessionCookies(response);
    next(new HttpError(401, "AUTHENTICATION_REQUIRED", "Please sign in to continue."));
    return;
  }

  const auth = createSupabaseAuthClient();
  let authUser: AuthUser | null = null;
  try {
    if (accessToken) {
      const { data, error } = await auth.auth.getUser(accessToken);
      if (error && isTemporaryAuthError(error)) {
        console.error("Supabase session validation unavailable:", { name: error.name, code: error.code, status: error.status });
        next(new HttpError(503, "SESSION_VALIDATION_UNAVAILABLE", "Supabase authentication is temporarily unavailable."));
        return;
      }
      if (!error) authUser = data.user;
    }

    if (!authUser && refreshToken) {
      const { data, error } = await auth.auth.refreshSession({ refresh_token: refreshToken });
      if (error && isTemporaryAuthError(error)) {
        console.error("Supabase session refresh unavailable:", { name: error.name, code: error.code, status: error.status });
        next(new HttpError(503, "SESSION_REFRESH_UNAVAILABLE", "Supabase authentication is temporarily unavailable."));
        return;
      }
      if (!error && data.session) {
        authUser = data.user;
        setSessionCookies(response, data.session);
      }
    }
  } catch (error) {
    console.error("Supabase session request failed:", error instanceof Error ? error.name : "UnknownError");
    next(new HttpError(503, "SESSION_VALIDATION_UNAVAILABLE", "Supabase authentication is temporarily unavailable."));
    return;
  }

  if (!authUser) {
    clearSessionCookies(response);
    next(new HttpError(401, "INVALID_SESSION", "Your session is invalid or has expired."));
    return;
  }

  await attachAppUser(request, authUser, next, () => clearSessionCookies(response));
};

/** Loads the MARCHA profile of a verified Supabase user onto the request. */
async function attachAppUser(request: Request, authUser: AuthUser, next: NextFunction, onInactive: () => void): Promise<void> {
  try {
    const user = await findAppUserByAuthId(authUser.id);
    if (!user?.isActive) {
      onInactive();
      next(new HttpError(401, "INVALID_SESSION", "Your account is inactive or your session has expired."));
      return;
    }
    request.userId = user.id;
    request.roleNames = await loadRoleNames(user.id);
    next();
  } catch (error) {
    next(error);
  }
}

export const requireEmployee: RequestHandler = (request, _response, next) => {
  const roles = request.roleNames ?? [];
  if (!request.userId || !(roles.includes("employee") || roles.includes("admin"))) {
    next(new HttpError(403, "EMPLOYEE_REQUIRED", "Employee access is required."));
    return;
  }
  next();
};

export const requireAdmin: RequestHandler = (request, _response, next) => {
  if (!request.userId || !request.roleNames?.includes("admin")) {
    next(new HttpError(403, "ADMIN_REQUIRED", "Administrator access is required."));
    return;
  }
  next();
};
