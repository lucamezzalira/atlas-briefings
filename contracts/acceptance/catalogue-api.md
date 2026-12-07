# Acceptance criteria: catalogue API

These criteria say what "done" means for `apps/catalogue-api`. A test author turns each one into a test named after its id, and the builder makes those tests pass. The contract in `contracts/catalogue.openapi.yaml` and the data in `contracts/catalogue.seed.json` are the source of truth for shapes and values.

## Test seam (how tests and code meet)
Tests and code are written by different agents, so they share these rules.
- `src/app.js` exports `buildApp({ clients })` and returns a Fastify instance. Tests use `app.inject(...)` and never open a port.
- `clients.dynamo` is an object with an async `send(command)` method. In production it is a `DynamoDBDocumentClient` from `@aws-sdk/lib-dynamodb`. In tests it is a fake.
- The service reads the list with a `ScanCommand` and one item with a `GetCommand`. A fake tells them apart with `command.constructor.name`, and reads `command.input.TableName` and, for a get, `command.input.Key.id`.
- The fake answers a scan with `{ Items: [...] }` and a get with `{ Item: {...} }`, or `{}` when the id does not exist.
- The table name comes from the environment variable `CATALOGUE_TABLE`. Tests set it, and set `LOG_LEVEL=silent`, before they import `../src/app.js`.
- The package is an ES module (`"type": "module"`). Tests are ES modules too: `import` and `export` only, never `require`, `module.exports`, `__dirname` or `__filename`.
- Tests do not import the AWS SDK and never call AWS.

## Criteria
- AC-1 `GET /health` returns 200 with `{"status":"ok"}`.
- AC-2 `GET /api/catalogue` returns 200 with `{"items":[...]}` holding every item the table returns, and every item has the fields the `Trip` schema requires.
- AC-3 The items are sorted by `name`, ascending, whatever order the table returns them in.
- AC-4 The list reads the table named in `CATALOGUE_TABLE`.
- AC-5 `GET /api/catalogue/{id}` returns 200 with the item whose `id` matches, for example `dolomites-ski`.
- AC-6 `GET /api/catalogue/{id}` for an id that matches the pattern but does not exist returns 404 with `{"error":"not found"}`.
- AC-7 An id that does not match `^[a-z0-9-]{1,40}$` (for example `Not_Valid`, or 41 characters) returns 400, and the table is not called.
- AC-8 If the table call fails, the response is 500 with `{"error":"internal error"}`. It never contains the error message or a stack trace.
- AC-9 Every response is JSON (`content-type` starts with `application/json`).
- AC-10 An unknown route under `/api/` returns 404 with `{"error":"not found"}`.

## Ideas for additional unit tests
The test author adds tests for what the criteria leave open, for example: an empty table returns `{"items":[]}`; two items with the same name keep a stable order; the seed file's five items round-trip unchanged; ids at the edge of the pattern (1 character, 40 characters, a trailing hyphen); a get for an id with upper-case letters; extra query parameters are ignored; the fake is called exactly once per request.

## Checked by hand, not by tests
- The image builds for `linux/arm64`.
- `make smoke` reports 5 items from the deployed service.
