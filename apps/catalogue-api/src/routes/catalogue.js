import { GetCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { loadConfig } from "../config.js";
import { catalogueQuery, catalogueResponse, errorResponse, trip, tripParams } from "../schemas.js";

function byName(a, b) {
  if (a.name < b.name) return -1;
  if (a.name > b.name) return 1;
  return 0;
}

export async function catalogueRoutes(app) {
  app.get("/api/catalogue", {
    schema: {
      querystring: catalogueQuery,
      response: {
        200: catalogueResponse,
        500: errorResponse,
      },
    },
  }, async (request) => {
    const started = Date.now();
    const { tableName } = loadConfig();
    const result = await app.clients.dynamo.send(new ScanCommand({ TableName: tableName }));
    const items = Array.isArray(result.Items) ? result.Items.slice() : [];
    items.sort(byName);
    request.log.info({ count: items.length, ms: Date.now() - started }, "catalogue list");
    return { items };
  });

  app.get("/api/catalogue/:id", {
    schema: {
      params: tripParams,
      querystring: catalogueQuery,
      response: {
        200: trip,
        400: errorResponse,
        404: errorResponse,
        500: errorResponse,
      },
    },
  }, async (request, reply) => {
    const started = Date.now();
    const { id } = request.params;
    const { tableName } = loadConfig();
    const result = await app.clients.dynamo.send(new GetCommand({
      TableName: tableName,
      Key: { id },
    }));
    const found = Boolean(result.Item);
    request.log.info({ id, found, ms: Date.now() - started }, "catalogue get");
    if (!result.Item) {
      return reply.code(404).send({ error: "not found" });
    }
    return result.Item;
  });
}
