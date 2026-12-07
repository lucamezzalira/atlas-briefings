---
name: create-api-service
description: Creates or replaces a Fastify service in this repository from the shared boilerplate, including config, routes with schema validation, tests, Dockerfile and deploy. Use when asked to build the catalogue API, the chat service, or any new HTTP or WebSocket service.
compatibility: Requires Node 22 or newer (26 is the workshop version), npm and Docker. Unit tests run without network access.
metadata:
  owner: workshop
  version: "1.0"
---

# Create an API service

## When to use
Use this when a service in `apps/` must be created or rebuilt, for example the catalogue API or the chat service. Do not use it to change the infrastructure in `infra/`. If the service needs infrastructure that does not exist yet, stop and say what is missing.

## Steps
1. Read `AGENTS.md` in the repository root and any `AGENTS.md` inside the folder you are about to change. The nearest file wins when they disagree.
2. Copy `templates/api-boilerplate` to `apps/<service-name>`, replacing what is there. Never edit the template itself. Keep the Dockerfile unless a step below says otherwise. If `apps/<service-name>/test/` already holds tests written by a test author, keep every file in it and delete only the boilerplate example test (`test/example.test.js`). Never delete or edit the test author's files.
3. In the copy, set `name` in `package.json` and the default port in `src/config.js`. The port comes from `AGENTS.md`: 3000 for `catalogue-api` and 3001 for `chat-service`.
4. Add routes in `src/routes/<name>.js` and register each one in `src/app.js`. Every route declares a JSON schema for its params, querystring and body, and for its response.
5. Read configuration only through `src/config.js`. It reads environment variables, applies defaults, and fails at startup when a required variable is missing. Do not read `process.env` anywhere else.
6. Create AWS clients once in `src/clients.js` and pass them to the routes, so tests can replace them with fakes. Use the AWS SDK for JavaScript v3.
7. Log only through the Fastify logger (JSON to stdout). Log ids, counts and durations. Never log tokens, full user text or full model output.
8. Tests. If `test/` already holds tests from a test author, they are the specification: read them and `contracts/acceptance/<service-name>.md`, make them pass, install the dev dependencies they import, and never edit, skip or delete them. If one looks wrong, stop and tell the person. You may add more test files. If there are no tests from a test author, write them in `test/` with `node:test` and Fastify `inject`: one for `/health`, one per route for the happy path, and one per route for a validation failure. AWS calls are faked.
9. The service must listen on `0.0.0.0`, answer `GET /health` with `{"status":"ok"}`, and shut down cleanly on SIGTERM. The boilerplate already does this, so keep it that way.
10. Verify locally, in this order: `npm ci`, `npm test`, `docker build --platform linux/arm64 -t <service-name> .`, then run the container with `-p <port>:<port>` and call `/health` with curl. Then run `make verify` from the repository root. If it fails, fix the cause in the code, never in a test, and run it again, up to 3 times.
11. Deploy with `make deploy SERVICE=<service-name>` from the repository root. The command builds the image, pushes it, and starts the ECS service. Wait for it to report a stable service.
12. Check the result through the site URL printed by `make outputs`, not only through the container.

## WebSocket services
When the service exposes a WebSocket, also read `references/websocket.md` before step 4. It lists the extra rules for frames, limits and heartbeats.

## Output
Reply with the files you created or changed, the commands you ran with their results, the URL you checked, and anything you left for a person to decide.

## Edge cases
- The task needs a new IAM permission, table, queue or route in the load balancer: describe the change in `infra/` and stop. Do not run `terraform apply`.
- The contract in `contracts/` does not cover what is asked: propose the contract change first and stop.
- A test needs real AWS access: replace the call with a fake instead.
- Docker is not running or cannot build for arm64: say so and stop. Do not switch the architecture.
