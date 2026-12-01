import { randomUUID } from "node:crypto";
import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const notFound: RequestHandler = (_request, _response, next) => {
  next(new HttpError(404, "NOT_FOUND", "The requested resource was not found."));
};

export const errorHandler: ErrorRequestHandler = (error: unknown, request, response, _next) => {
  if (error instanceof HttpError) {
    response.status(error.status).json({ error: error.code, message: error.message });
    return;
  }

  if (error instanceof ZodError) {
    response.status(400).json({
      error: "VALIDATION_ERROR",
      message: "Some submitted fields are invalid.",
      fields: error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
    return;
  }

  if (error instanceof Error && "code" in error && error.code === "LIMIT_FILE_SIZE") {
    const message = request.path.endsWith("/products/import-csv")
      ? "CSV files must be 2 MB or smaller."
      : request.path.endsWith("/products/images/by-sku")
        ? "Each product image must be 3 MB or smaller."
        : "Each image must be 8 MB or smaller.";
    response.status(413).json({ error: "FILE_TOO_LARGE", message });
    return;
  }

  if (error instanceof Error && error.name === "MulterError") {
    response.status(400).json({ error: "UPLOAD_ERROR", message: error.message });
    return;
  }

  const requestId = randomUUID();
  console.error(JSON.stringify({
    event: "api.unhandled_error",
    requestId,
    timestamp: new Date().toISOString(),
    method: request.method,
    path: request.path,
    name: error instanceof Error ? error.name : "UnknownError",
    code: error instanceof Error && "code" in error ? error.code : undefined,
    message: error instanceof Error ? error.message : "Unknown error",
    stack: error instanceof Error ? error.stack : undefined,
  }));
  response.setHeader("X-Request-Id", requestId);
  response.status(500).json({
    error: "INTERNAL_ERROR",
    message: `The request could not be completed. Reference: ${requestId}`,
  });
};
