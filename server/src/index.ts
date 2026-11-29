import "dotenv/config";
import app from "./app.js";
import { config } from "./config.js";

async function start() {
  const server = app.listen(config.PORT, () => {
    console.info(`MARCHA API listening on http://localhost:${config.PORT}`);
  });

  const shutdown = async () => {
    server.close(async () => {
      process.exit(0);
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

start().catch((error: unknown) => {
  console.error("API startup failed:", error);
  process.exitCode = 1;
});
