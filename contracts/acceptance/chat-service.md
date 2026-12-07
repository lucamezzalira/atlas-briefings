# Acceptance criteria: chat service

These criteria say what "done" means for `apps/chat-service`. A test author turns each one into a test named after its id, and the builder makes those tests pass. The frames are defined in `contracts/ws-chat.schema.json`.

## Test seam (how tests and code meet)
Tests and code are written by different agents, so they share these rules.
- `src/app.js` exports `buildApp({ clients })` and returns a Fastify instance with `@fastify/websocket` registered. Tests call `app.listen({ port: 0, host: "127.0.0.1" })`, read the port from `app.server.address().port`, connect with the `ws` package to `ws://127.0.0.1:<port>/ws/chat`, and close the app after each test. `ws` and any other package the tests import must be listed as a dev dependency.
- `clients.bedrock` is an object with an async `send(command)` method. In production it is a `BedrockRuntimeClient`. In tests it is a fake.
- The service calls Bedrock with a `ConverseStreamCommand`. A fake recognises it with `command.constructor.name === "ConverseStreamCommand"` and reads `command.input`: `modelId`, `messages`, `system`, `inferenceConfig.maxTokens` and `additionalModelRequestFields`.
- The fake answers with `{ stream }`, where `stream` is an async iterable of events in the shape of the Bedrock ConverseStream API:
  - `{ contentBlockDelta: { contentBlockIndex: 0, delta: { text: "Hello" } } }` for an answer piece
  - `{ contentBlockDelta: { contentBlockIndex: 0, delta: { reasoningContent: { text: "thinking" } } } }` for a reasoning piece
  - `{ messageStop: { stopReason: "end_turn" } }` at the end of the message
  - `{ metadata: { usage: { inputTokens: 12, outputTokens: 34, totalTokens: 46 }, metrics: { latencyMs: 250 } } }` last
- To make the fake fail, `send` throws an error whose message contains a recognisable secret string, such as `AccessDeniedException: secret-detail`.
- Tests set `BEDROCK_MODEL_ID`, `AWS_REGION`, `MAX_TOKENS` (for example `"2048"`), `MODEL_REQUEST_FIELDS` (a JSON string such as `{"thinking":{"type":"adaptive"}}`) and `LOG_LEVEL=silent` before they import `../src/app.js`.
- The package is an ES module (`"type": "module"`). Tests are ES modules too: `import` and `export` only, never `require`, `module.exports`, `__dirname` or `__filename`.
- Tests do not call AWS.

## Criteria
- AC-1 `GET /health` returns 200 with `{"status":"ok"}`.
- AC-2 A new WebSocket connection to `/ws/chat` receives a `ready` frame first.
- AC-3 A valid `user_message` produces one or more `assistant_delta` frames, then exactly one `assistant_done`. The delta texts joined together equal the text in the fake stream, and every frame carries the id of the user message.
- AC-4 `assistant_done` carries `usage` with `inputTokens` and `outputTokens` taken from the stream's metadata.
- AC-5 Reasoning pieces never reach the client. No frame contains the reasoning text.
- AC-6 A frame that is not valid JSON, or does not match `ClientMessage`, gets an `error` frame with code `validation_error`, and the connection stays open. The third violation on the same connection closes it.
- AC-7 A frame larger than 4096 bytes does not reach the model. The connection is closed.
- AC-8 A second `user_message` while the first is still running gets an `error` frame with code `busy` and the id of the second message. The first message still finishes normally.
- AC-9 The 11th `user_message` within one minute on one connection gets an `error` frame with code `rate_limited`.
- AC-10 If Bedrock fails, the client gets an `error` frame with code `assistant_unavailable` and a short fixed message. Neither the error message nor its name appears in any frame, and the connection can send another message afterwards.
- AC-11 The Bedrock request uses `modelId` from `BEDROCK_MODEL_ID`, `inferenceConfig.maxTokens` as the number from `MAX_TOKENS`, and `additionalModelRequestFields` as the parsed JSON from `MODEL_REQUEST_FIELDS`.
- AC-12 The request carries a non-empty `system` prompt that names every trip in `contracts/catalogue.seed.json` by its `name`, states the limit of 120 words, and tells the assistant to stay on these trips. The user's text is the last message, with role `user`.
- AC-13 A connection keeps at most the last 10 turns. After 12 completed turns, the request holds no more than 21 messages (10 earlier turns of one user and one assistant message, plus the new user message), and the earliest turns are the ones dropped.
- AC-14 The `tripType` and `destination` fields of a message, when present, appear in the text sent to the model.
- AC-15 Two connections do not share history.

## Ideas for additional unit tests
Boundary lengths for `id` (1 and 64 characters) and `text` (1 and 1000 characters, then 1001); an unknown `type`; `tripType` outside the enum; an empty stream still ends with `assistant_done`; a failure in the middle of a stream; a binary frame; the connection closing while a stream is running; the fake being called once per accepted message.

## Checked by hand, not by tests
- Ping every 30 seconds, and idle connections that do not answer are closed.
- No user text or answer text is logged: search the code for `log` calls.
- The streamed answer reads well on the deployed site.
