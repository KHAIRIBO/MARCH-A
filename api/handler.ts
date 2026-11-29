import type { Request, Response } from "express";
import app from "../server/src/app.js";

export default function handler(request: Request, response: Response) {
  const requestUrl = new URL(request.url ?? "/", "https://vercel.local");
  const routedPath = requestUrl.searchParams.get("__route");
  if (routedPath) {
    requestUrl.searchParams.delete("__route");
    const apiPath = routedPath.startsWith("/") ? routedPath : `/${routedPath}`;
    request.url = `/api${apiPath}${requestUrl.search ? `?${requestUrl.searchParams.toString()}` : ""}`;
  }
  app(request, response);
}
