import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { loadConfig } from "./config.js";
import { errorResponse } from "./schemas.js";
import { healthRoutes } from "./routes/health.js";
import { catalogueRoutes } from "./routes/catalogue.js";

function resolveLogLevel(logLevel) {
  if (logLevel !== undefined) return logLevel;
  try {
    return loadConfig().logLevel;
  } catch {
    return "info";
  }
}

export function buildApp({ clients = {}, logLevel } = {}) {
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

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.setErrorHandler((error, request, reply) => {
    const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
    if (statusCode >= 500) {
      request.log.error({ err: error }, "request failed");
      return reply.status(500).send(errorResponse.parse({ error: "internal error" }));
    }
    request.log.info({ statusCode }, "request rejected");
    return reply.status(statusCode).send(errorResponse.parse({ error: "bad request" }));
  });

  app.setNotFoundHandler((request, reply) => {
    return reply.status(404).send(errorResponse.parse({ error: "not found" }));
  });

  app.decorate("clients", clients);
  app.register(healthRoutes);
  app.register(catalogueRoutes);
  return app;
}
