import { healthResponse } from "../schemas.js";

export async function healthRoutes(app) {
  app.get("/health", {
    schema: {
      response: {
        200: healthResponse,
      },
    },
  }, async () => healthResponse.parse({ status: "ok" }));
}
