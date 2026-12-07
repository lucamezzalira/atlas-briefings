import Fastify from "fastify";
import websocket from "@fastify/websocket";
import { loadConfig } from "./config.js";
import { healthRoutes } from "./routes/health.js";
import { chatRoutes } from "./routes/chat.js";

function resolveLogLevel(logLevel) {
  if (typeof logLevel === "string" && logLevel.length > 0) return logLevel;
  try {
    return loadConfig().logLevel;
  } catch {
    return "info";
  }
}

export function buildApp({ clients = {}, logLevel, now } = {}) {
  const clock = typeof now === "function" ? now : () => Date.now();
  const app = Fastify({
    logger: {
      level: resolveLogLevel(logLevel),
      formatters: {
        level(label) {
          return { level: label };
        },
      },
    },
  });

  app.decorate("clients", clients);
  app.decorate("now", clock);
  app.register(async function plugin(instance) {
    await instance.register(websocket, {
      options: { maxPayload: 4096 },
    });
    await instance.register(healthRoutes);
    await instance.register(chatRoutes);
  });
  return app;
}
