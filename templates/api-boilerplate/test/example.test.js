import assert from "node:assert/strict";
import test from "node:test";
import { buildApp } from "../src/app.js";

async function withApp(fn) {
  const app = buildApp({ clients: {}, logLevel: "silent" });
  try {
    await fn(app);
  } finally {
    await app.close();
  }
}

test("GET /api/example returns the placeholder", async () => {
  await withApp(async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/example" });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      service: "example",
      message: "placeholder",
    });
  });
});

test("GET /api/example rejects a name that is too long", async () => {
  await withApp(async (app) => {
    const name = "n".repeat(41);
    const response = await app.inject({
      method: "GET",
      url: `/api/example?name=${name}`,
    });
    assert.equal(response.statusCode, 400);
  });
});
