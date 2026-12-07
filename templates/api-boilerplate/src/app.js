import Fastify from "fastify";
import { healthRoutes } from "./routes/health.js";
import { exampleRoutes } from "./routes/example.js";

export function buildApp({ clients = {}, logLevel = "info" } = {}) {
  const app = Fastify({
    logger: {
      level: logLevel,
      formatters: {
        // Words (info, error), so a CloudWatch filter can match them.
        level(label) {
          return { level: label };
        },
      },
    },
  });

  app.decorate("clients", clients);
  app.register(healthRoutes);
  app.register(exampleRoutes);
  return app;
}
