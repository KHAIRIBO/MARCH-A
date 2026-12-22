import fs from "node:fs";
import path from "node:path";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { config } from "./config.js";
import { supabase } from "./database.js";
import { errorHandler, HttpError, notFound } from "./http.js";
import adminRouter from "./routes/admin.js";
import appUpdatesRouter from "./routes/app-updates.js";
import authRouter from "./routes/auth.js";
import catalogRouter from "./routes/catalog.js";
import customerRouter from "./routes/customer.js";
import employeeRouter from "./routes/employee.js";
import notificationsRouter from "./routes/notifications.js";
import payRouter from "./routes/pay.js";
import { adminPromotionsRouter, publicPromotionsRouter } from "./routes/promotions.js";
import supplierRouter from "./routes/suppliers.js";
import transfersRouter from "./routes/transfers.js";

const app = express();
const vercelOrigins = [config.VERCEL_PROJECT_PRODUCTION_URL, config.VERCEL_URL]
  .filter((host): host is string => Boolean(host))
  .map((host) => new URL(host.startsWith("http://") || host.startsWith("https://") ? host : `https://${host}`).origin);
const allowedOrigins = new Set([config.CLIENT_ORIGIN, ...vercelOrigins]);

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({
  origin: [...allowedOrigins],
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));
app.use((request, _response, next) => {
  const isReadOnly = ["GET", "HEAD", "OPTIONS"].includes(request.method);
  const origin = request.get("origin");
  if (!isReadOnly && origin && !allowedOrigins.has(origin)) {
    next(new HttpError(403, "ORIGIN_NOT_ALLOWED", "This origin is not allowed to perform this action."));
    return;
  }
  next();
});
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.get("/api/health", async (_request, response) => {
  const { error } = await supabase.from("Category").select("id").limit(1);
  if (error) {
    console.error("Health check could not reach Supabase:", error.message);
    response.status(503).json({ status: "unavailable", database: "unavailable" });
    return;
  }
  response.json({ status: "ok", database: "connected" });
});

app.use("/uploads", express.static(config.uploadDirectory, {
  dotfiles: "deny",
  index: false,
  maxAge: config.isProduction ? "7d" : 0,
  immutable: config.isProduction,
  fallthrough: false,
}));

app.use("/api/auth", authRouter);
app.use("/api/notifications", notificationsRouter);
app.use("/api/transfers", transfersRouter);
app.use("/api/app", appUpdatesRouter);
app.use("/api", catalogRouter);
app.use("/api/suppliers", supplierRouter);
app.use("/api/customer", customerRouter);
app.use("/api/employee", employeeRouter);
app.use("/api/pay", payRouter);
app.use("/api/promotions", publicPromotionsRouter);
app.use("/api/admin/promotions", adminPromotionsRouter);
app.use("/api/admin", adminRouter);

if (config.isProduction) {
  const distDirectory = path.resolve(process.cwd(), "dist");
  app.use(express.static(distDirectory, { index: false, fallthrough: true }));
  app.get(/^(?!\/api(?:\/|$)|\/uploads(?:\/|$)).*/, (_request, response, next) => {
    const indexFile = path.join(distDirectory, "index.html");
    if (!fs.existsSync(indexFile)) {
      next(new HttpError(503, "FRONTEND_NOT_BUILT", "The production frontend has not been built."));
      return;
    }
    response.sendFile(indexFile);
  });
}

app.use(notFound);
app.use(errorHandler);

export default app;
