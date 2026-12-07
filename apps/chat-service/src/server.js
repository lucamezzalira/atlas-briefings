import { buildApp } from "./app.js";
import { createClients } from "./clients.js";
import { loadConfig } from "./config.js";

const config = loadConfig();
const clients = createClients(config);
const app = buildApp({ clients, logLevel: config.logLevel });

let stopping = false;

async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  app.log.info({ signal }, "shutdown");
  try {
    await app.close();
    process.exit(0);
  } catch {
    process.exit(1);
  }
}

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

await app.listen({ port: config.port, host: config.host });
