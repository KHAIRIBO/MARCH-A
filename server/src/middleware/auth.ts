import type { RequestHandler, Response } from "express";
import type { AuthSession, AuthUser } from "@supabase/supabase-js";
import { findAppUserByAuthId, loadRoleNames } from "../auth-profile.js";
import { config } from "../config.js";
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
  const accessToken = request.cookies?.[accessCookieName] as string | undefined;
  const refreshToken = request.cookies?.[refreshCookieName] as string | undefined;
  if (!accessToken && !refreshToken) {
    next(new HttpError(401, "AUTHENTICATION_REQUIRED", "Please sign in to continue."));
    return;
  }

  const auth = createSupabaseAuthClient();
  let authUser: AuthUser | null = null;
  try {
    if (accessToken) {
      const { data, error } = await auth.auth.getUser(accessToken);
      if (!error) authUser = data.user;
    }

    if (!authUser && refreshToken) {
      const { data, error } = await auth.auth.refreshSession({ refresh_token: refreshToken });
      if (!error && data.session) {
        authUser = data.user;
        setSessionCookies(response, data.session);
      }
    }
  } catch (error) {
    next(error);
    return;
  }

  if (!authUser) {
    clearSessionCookies(response);
    next(new HttpError(401, "INVALID_SESSION", "Your session is invalid or has expired."));
    return;
  }

  try {
    const user = await findAppUserByAuthId(authUser.id);
    if (!user?.isActive) {
      clearSessionCookies(response);
      next(new HttpError(401, "INVALID_SESSION", "Your account is inactive or your session has expired."));
      return;
    }
    request.userId = user.id;
    request.roleNames = await loadRoleNames(user.id);
    next();
  } catch (error) {
    next(error);
  }
};

export const requireAdmin: RequestHandler = (request, _response, next) => {
  if (!request.userId || !request.roleNames?.includes("admin")) {
    next(new HttpError(403, "ADMIN_REQUIRED", "Administrator access is required."));
    return;
  }
  next();
};
