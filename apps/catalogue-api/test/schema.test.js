import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  catalogueQuery,
  catalogueResponse,
  errorResponse,
  healthResponse,
  trip,
  tripParams,
} from "../src/schemas.js";

process.env.CATALOGUE_TABLE = "catalogue-test";
process.env.LOG_LEVEL = "silent";

const seed = JSON.parse(
  fs.readFileSync(new URL("../../../contracts/catalogue.seed.json", import.meta.url), "utf8"),
);

const { buildApp } = await import("../src/app.js");

function fakeDynamo(items) {
  const calls = [];
  const byId = new Map(items.map((item) => [item.id, item]));
  return {
    calls,
    async send(command) {
      calls.push(command);
      if (command.constructor.name === "ScanCommand") {
        return { Items: items.map((item) => ({ ...item })) };
      }
      if (command.constructor.name === "GetCommand") {
        const item = byId.get(command.input.Key.id);
        return item ? { Item: { ...item } } : {};
      }
      throw new Error(`unexpected command ${command.constructor.name}`);
    },
  };
}

async function withApp(items, run) {
  const dynamo = fakeDynamo(items);
  const app = buildApp({ clients: { dynamo } });
  try {
    await run(app, dynamo);
  } finally {
    await app.close();
  }
}

function bodyOf(response) {
  return JSON.parse(response.body);
}

test("zod accepts the catalogue response object", async () => {
  await withApp(seed, async (app) => {
    const response = await app.inject({
      method: "GET",
      url: "/api/catalogue?tripType=ski&page=2",
    });
    assert.equal(response.statusCode, 200);
    const body = catalogueResponse.parse(bodyOf(response));
    assert.equal(body.items.length, seed.length);
    assert.deepStrictEqual(
      body.items.map((item) => item.id).sort(),
      seed.map((item) => item.id).sort(),
    );
  });
});

test("zod accepts one trip response object", async () => {
  const item = seed.find((tripItem) => tripItem.id === "dolomites-ski");
  await withApp(seed, async (app) => {
    const response = await app.inject({
      method: "GET",
      url: "/api/catalogue/dolomites-ski",
    });
    assert.equal(response.statusCode, 200);
    assert.deepStrictEqual(trip.parse(bodyOf(response)), item);
  });
});

test("zod accepts the error response object", async () => {
  await withApp(seed, async (app) => {
    const missing = await app.inject({
      method: "GET",
      url: "/api/catalogue/missing-id",
    });
    assert.equal(missing.statusCode, 404);
    assert.deepStrictEqual(errorResponse.parse(bodyOf(missing)), { error: "not found" });

    const unknown = await app.inject({ method: "GET", url: "/api/missing" });
    assert.equal(unknown.statusCode, 404);
    assert.deepStrictEqual(errorResponse.parse(bodyOf(unknown)), { error: "not found" });
  });
});

test("zod rejects a request id outside the pattern and the table is not called", async () => {
  assert.equal(tripParams.safeParse({ id: "Not_Valid" }).success, false);
  assert.equal(tripParams.safeParse({ id: "a".repeat(41) }).success, false);
  assert.equal(tripParams.safeParse({ id: "dolomites-ski" }).success, true);
  assert.equal(catalogueQuery.safeParse({ tripType: "ski", page: "2" }).success, true);

  await withApp(seed, async (app, dynamo) => {
    const response = await app.inject({
      method: "GET",
      url: "/api/catalogue/Not_Valid",
    });
    assert.equal(response.statusCode, 400);
    assert.deepStrictEqual(errorResponse.parse(bodyOf(response)), { error: "bad request" });
    assert.equal(dynamo.calls.length, 0);
  });
});

test("zod accepts the health response object", async () => {
  await withApp(seed, async (app) => {
    const response = await app.inject({ method: "GET", url: "/health" });
    assert.equal(response.statusCode, 200);
    assert.deepStrictEqual(healthResponse.parse(bodyOf(response)), { status: "ok" });
  });
  assert.equal(healthResponse.safeParse({ status: "down" }).success, false);
});

test("zod rejects a response object that is missing a field", () => {
  const broken = { ...seed[0] };
  delete broken.summary;
  assert.equal(trip.safeParse(broken).success, false);
  assert.equal(catalogueResponse.safeParse({ items: [broken] }).success, false);
  assert.equal(errorResponse.safeParse({}).success, false);
});
