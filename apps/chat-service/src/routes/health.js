export async function healthRoutes(app) {
  // Returns {"status":"ok"}.
  app.get("/health", {
    schema: {
      response: {
        200: {
          type: "object",
          required: ["status"],
          additionalProperties: false,
          properties: {
            status: { type: "string", enum: ["ok"] },
          },
        },
      },
    },
  }, async () => ({ status: "ok" }));
}
