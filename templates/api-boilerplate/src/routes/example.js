// Placeholder route. Replace it in the copy under apps/.
export async function exampleRoutes(app) {
  app.get("/api/example", {
    schema: {
      querystring: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string", maxLength: 40 },
        },
      },
      response: {
        200: {
          type: "object",
          required: ["service", "message"],
          additionalProperties: false,
          properties: {
            service: { type: "string" },
            message: { type: "string" },
          },
        },
      },
    },
  }, async (request) => {
    const name = request.query.name;
    return {
      service: "example",
      message: name ? `hello ${name}` : "placeholder",
    };
  });
}
