import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const TABLE = "catalogue-test";
process.env.CATALOGUE_TABLE = TABLE;
process.env.LOG_LEVEL = "silent";

const seed = JSON.parse(
  fs.readFileSync(new URL("../../../contracts/catalogue.seed.json", import.meta.url), "utf8"),
);

const { buildApp } = await import("../src/app.js");

function copyItems(items) {
  return items.map((item) => ({ ...item }));
}

function fakeDynamo(respond) {
  const calls = [];
  return {
    calls,
    async send(command) {
      calls.push(command);
      return respond(command);
    },
  };
}

function fromItems(items) {
  const list = copyItems(items);
  const byId = new Map(list.map((item) => [item.id, item]));
  return (command) => {
    const kind = command.constructor.name;
    if (kind === "ScanCommand") {
      return { Items: list.map((item) => ({ ...item })) };
    }
    if (kind === "GetCommand") {
      const item = byId.get(command.input.Key.id);
      return item ? { Item: { ...item } } : {};
    }
    throw new Error(`unexpected command ${kind}`);
  };
}

async function withApp(respond, run) {
  const dynamo = fakeDynamo(respond);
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

function assertJson(response) {
  const type = response.headers["content-type"];
  assert.equal(typeof type, "string");
  assert.equal(type.startsWith("application/json"), true);
}

test("AC-1 GET /health returns 200 with status ok", async () => {
  await withApp(fromItems(seed), async (app) => {
    const response = await app.inject({ method: "GET", url: "/health" });
    assert.equal(response.statusCode, 200);
    assert.deepStrictEqual(bodyOf(response), { status: "ok" });
  });
});

test("AC-2 GET /api/catalogue returns every item with the Trip fields", async () => {
  const returned = [...seed].reverse();
  await withApp(fromItems(returned), async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/catalogue" });
    assert.equal(response.statusCode, 200);
    const body = bodyOf(response);
    assert.equal(Array.isArray(body.items), true);
    assert.equal(body.items.length, seed.length);
    const byId = new Map(body.items.map((item) => [item.id, item]));
    for (const item of seed) {
      assert.deepStrictEqual(byId.get(item.id), item);
    }
  });
});

test("AC-3 sorts the items by name", async () => {
  const returned = [...seed].reverse();
  const inputNames = returned.map((item) => item.name);
  const expectedNames = copyItems(seed)
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map((item) => item.name);
  assert.notDeepStrictEqual(inputNames, expectedNames);
  await withApp(fromItems(returned), async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/catalogue" });
    assert.equal(response.statusCode, 200);
    const names = bodyOf(response).items.map((item) => item.name);
    assert.deepStrictEqual(names, expectedNames);
  });
});

test("AC-4 the list reads the table named in CATALOGUE_TABLE", async () => {
  await withApp(fromItems(seed), async (app, dynamo) => {
    const response = await app.inject({ method: "GET", url: "/api/catalogue" });
    assert.equal(response.statusCode, 200);
    assert.equal(dynamo.calls.length, 1);
    const command = dynamo.calls[0];
    assert.equal(command.constructor.name, "ScanCommand");
    assert.equal(command.input.TableName, process.env.CATALOGUE_TABLE);
    assert.equal(command.input.TableName, TABLE);
  });
});

test("AC-5 GET /api/catalogue/{id} returns the matching item", async () => {
  const item = seed.find((trip) => trip.id === "dolomites-ski");
  await withApp(fromItems([...seed].reverse()), async (app, dynamo) => {
    const response = await app.inject({
      method: "GET",
      url: "/api/catalogue/dolomites-ski",
    });
    assert.equal(response.statusCode, 200);
    assert.deepStrictEqual(bodyOf(response), item);
    assert.equal(dynamo.calls.length, 1);
    assert.equal(dynamo.calls[0].constructor.name, "GetCommand");
    assert.equal(dynamo.calls[0].input.Key.id, "dolomites-ski");
  });
});

test("AC-6 a missing id returns 404", async () => {
  await withApp(fromItems(seed), async (app, dynamo) => {
    const response = await app.inject({
      method: "GET",
      url: "/api/catalogue/missing-id",
    });
    assert.equal(response.statusCode, 404);
    assert.deepStrictEqual(bodyOf(response), { error: "not found" });
    assert.equal(dynamo.calls.length, 1);
    assert.equal(dynamo.calls[0].constructor.name, "GetCommand");
    assert.equal(dynamo.calls[0].input.Key.id, "missing-id");
  });
});

test("AC-7 an id that fails the pattern returns 400 and the table is not called", async () => {
  const ids = ["Not_Valid", "a".repeat(41)];
  await withApp(fromItems(seed), async (app, dynamo) => {
    for (const id of ids) {
      const response = await app.inject({
        method: "GET",
        url: `/api/catalogue/${id}`,
      });
      assert.equal(response.statusCode, 400);
    }
    assert.equal(dynamo.calls.length, 0);
  });
});

test("AC-8 a failed table call returns 500 without the error message", async () => {
  const failure = new Error("TableReadFailed: boom-marker");
  failure.stack = "TableReadFailed: boom-marker\n    at Fake.send (stack-marker)";
  await withApp(
    () => {
      throw failure;
    },
    async (app) => {
      for (const url of ["/api/catalogue", "/api/catalogue/dolomites-ski"]) {
        const response = await app.inject({ method: "GET", url });
        assert.equal(response.statusCode, 500);
        assert.deepStrictEqual(bodyOf(response), { error: "internal error" });
        assert.equal(response.body.includes("boom-marker"), false);
        assert.equal(response.body.includes("stack-marker"), false);
        assert.equal(response.body.includes("TableReadFailed"), false);
      }
    },
  );
});

test("AC-9 every response is JSON", async () => {
  await withApp(fromItems(seed), async (app) => {
    const urls = [
      "/health",
      "/api/catalogue",
      "/api/catalogue/dolomites-ski",
      "/api/catalogue/missing-id",
      "/api/catalogue/Not_Valid",
      "/api/missing",
    ];
    for (const url of urls) {
      const response = await app.inject({ method: "GET", url });
      assertJson(response);
    }
  });
  const failure = new Error("TableReadFailed: boom-marker");
  await withApp(
    () => {
      throw failure;
    },
    async (app) => {
      const response = await app.inject({ method: "GET", url: "/api/catalogue" });
      assert.equal(response.statusCode, 500);
      assertJson(response);
    },
  );
});

test("AC-10 an unknown route under /api/ returns 404", async () => {
  await withApp(fromItems(seed), async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/missing" });
    assert.equal(response.statusCode, 404);
    assert.deepStrictEqual(bodyOf(response), { error: "not found" });
  });
});
