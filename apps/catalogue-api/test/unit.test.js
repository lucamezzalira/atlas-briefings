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

function trip(id, name = "Edge Trip") {
  return {
    id,
    name,
    country: "Italy",
    tripType: "ski",
    priceFrom: 100,
    nights: 2,
    summary: "Edge case.",
    art: "alpine",
  };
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

test("UNIT an empty table returns no items", async () => {
  await withApp(fromItems([]), async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/catalogue" });
    assert.equal(response.statusCode, 200);
    assert.deepStrictEqual(bodyOf(response), { items: [] });
  });
});

test("UNIT two items with the same name keep their input order", async () => {
  const items = [trip("z-second", "Shared Name"), trip("a-first", "Shared Name")];
  await withApp(fromItems(items), async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/catalogue" });
    assert.equal(response.statusCode, 200);
    assert.deepStrictEqual(
      bodyOf(response).items.map((item) => item.id),
      ["z-second", "a-first"],
    );
  });
});

test("UNIT the five seed items round-trip unchanged", async () => {
  const scrambled = [seed[3], seed[0], seed[4], seed[1], seed[2]];
  const expected = copyItems(seed).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  assert.notDeepStrictEqual(
    scrambled.map((item) => item.id),
    expected.map((item) => item.id),
  );
  await withApp(fromItems(scrambled), async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/catalogue" });
    assert.equal(response.statusCode, 200);
    assert.deepStrictEqual(bodyOf(response).items, expected);
  });
});

test("UNIT an id of one character is read from the table", async () => {
  const item = trip("a");
  await withApp(fromItems([item]), async (app, dynamo) => {
    const response = await app.inject({ method: "GET", url: "/api/catalogue/a" });
    assert.equal(response.statusCode, 200);
    assert.deepStrictEqual(bodyOf(response), item);
    assert.equal(dynamo.calls.length, 1);
    assert.equal(dynamo.calls[0].constructor.name, "GetCommand");
    assert.equal(dynamo.calls[0].input.Key.id, "a");
  });
});

test("UNIT an id of 40 characters is read from the table", async () => {
  const id = "b".repeat(40);
  const item = trip(id);
  await withApp(fromItems([item]), async (app, dynamo) => {
    const response = await app.inject({ method: "GET", url: `/api/catalogue/${id}` });
    assert.equal(response.statusCode, 200);
    assert.equal(bodyOf(response).id, id);
    assert.equal(dynamo.calls[0].constructor.name, "GetCommand");
    assert.equal(dynamo.calls[0].input.Key.id, id);
  });
});

test("UNIT an id with a trailing hyphen is read from the table", async () => {
  const item = trip("ski-");
  await withApp(fromItems([item]), async (app, dynamo) => {
    const response = await app.inject({ method: "GET", url: "/api/catalogue/ski-" });
    assert.equal(response.statusCode, 200);
    assert.equal(bodyOf(response).id, "ski-");
    assert.equal(dynamo.calls[0].constructor.name, "GetCommand");
    assert.equal(dynamo.calls[0].input.Key.id, "ski-");
  });
});

test("UNIT an upper-case id returns 400 and the table is not called", async () => {
  await withApp(fromItems(seed), async (app, dynamo) => {
    const response = await app.inject({
      method: "GET",
      url: "/api/catalogue/Dolomites-Ski",
    });
    assert.equal(response.statusCode, 400);
    assert.equal(dynamo.calls.length, 0);
  });
});

test("UNIT extra query parameters are ignored", async () => {
  await withApp(fromItems(seed), async (app) => {
    const response = await app.inject({
      method: "GET",
      url: "/api/catalogue?tripType=ski&page=2",
    });
    assert.equal(response.statusCode, 200);
    assert.deepStrictEqual(
      bodyOf(response).items.map((item) => item.id).sort(),
      seed.map((item) => item.id).sort(),
    );
  });
});

test("UNIT the list calls the table once", async () => {
  await withApp(fromItems(seed), async (app, dynamo) => {
    const response = await app.inject({ method: "GET", url: "/api/catalogue" });
    assert.equal(response.statusCode, 200);
    assert.equal(dynamo.calls.length, 1);
    assert.equal(dynamo.calls[0].constructor.name, "ScanCommand");
  });
});

test("UNIT one item calls the table once", async () => {
  await withApp(fromItems(seed), async (app, dynamo) => {
    const response = await app.inject({
      method: "GET",
      url: "/api/catalogue/dolomites-ski",
    });
    assert.equal(response.statusCode, 200);
    assert.equal(dynamo.calls.length, 1);
    assert.equal(dynamo.calls[0].constructor.name, "GetCommand");
  });
});

test("UNIT one item reads the table named in CATALOGUE_TABLE", async () => {
  await withApp(fromItems(seed), async (app, dynamo) => {
    const response = await app.inject({
      method: "GET",
      url: "/api/catalogue/garda-family",
    });
    assert.equal(response.statusCode, 200);
    assert.equal(dynamo.calls.length, 1);
    assert.equal(dynamo.calls[0].constructor.name, "GetCommand");
    assert.equal(dynamo.calls[0].input.TableName, TABLE);
    assert.equal(dynamo.calls[0].input.Key.id, "garda-family");
  });
});

test("UNIT health does not call the table", async () => {
  await withApp(fromItems(seed), async (app, dynamo) => {
    const response = await app.inject({ method: "GET", url: "/health" });
    assert.equal(response.statusCode, 200);
    assert.deepStrictEqual(bodyOf(response), { status: "ok" });
    assert.equal(dynamo.calls.length, 0);
  });
});
