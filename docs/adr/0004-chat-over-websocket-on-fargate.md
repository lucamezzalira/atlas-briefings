# 0004. The chat is a WebSocket server on Fargate that streams from Bedrock

## Status
Accepted, 6 December 2026.

## Context
The assistant writes a trip briefing of up to 120 words, and the visitor should see it appear as it is generated. Amazon Bedrock supports streaming responses, and a briefing from a model that reasons before it answers can take several seconds. The workshop also wants the fellows to run a long-lived container service next to a simple REST service, so they see two different shapes of compute.

We considered 3 other options:
- An API Gateway WebSocket API with Lambda integrations. The gateway holds the connection and the backend pushes each message with the `@connections` API, which needs its own permissions and handles connection state outside the code. The connection is closed after 10 minutes idle or 2 hours in total. It is a valid design, but the code no longer looks like the catalogue service, so the skill could not be reused.
- Server-sent events or plain HTTP streaming. Simpler, but the chat needs messages in both directions on one connection, and we want to show the WebSocket path through CloudFront.
- No streaming: one request, one complete answer. Simplest, but the page would show nothing for several seconds.

## Decision
`chat-service` is a Fastify service on Fargate that accepts WebSocket connections on `/ws/chat` and calls Bedrock with `ConverseStream`. The model is not fixed in the code: the active profile in `infra/model-profiles.json` (default Claude Sonnet 4.6 at medium effort, with Amazon Ergo as the fallback and Claude Sonnet 5.5 as an opt-in) provides the model id, the extra request fields and the token limit through environment variables. It forwards only text deltas to the client, in the message format defined in `contracts/ws-chat.schema.json`. It keeps the last 10 turns per connection in memory and stores nothing.

The service is built from the same boilerplate and the same skill as the catalogue service, with a WebSocket reference added.

## Consequences
- The catalogue service and the chat service share one shape, so a skill that builds the first one makes the second one cheaper.
- State lives in the connection. If a task restarts, open conversations end, and the client reconnects with an empty history. This is acceptable for a demo.
- Access to the newest models can be held back per account, so the model is a switch and not a constant. The alternative profiles have different traits: Ergo is served only through global and US inference profiles, so with Ergo the data may be processed outside the EU, and it always reasons, which uses output tokens.
- A stream contains reasoning blocks as well as text. The service must forward text only, and reasoning tokens count against `maxTokens`.
- We run and scale the connections ourselves. With one task per service this is fine for 18 fellows, and a real product would need a scaling decision.
- We did not compare the cost of this design against the API Gateway option.

## Pattern
Calling Bedrock (in `apps/chat-service/src/bedrock.js`):
```js
const command = new ConverseStreamCommand({
  modelId: config.bedrockModelId,                         // BEDROCK_MODEL_ID
  system: [{ text: SYSTEM_PROMPT }],
  messages,
  inferenceConfig: { maxTokens: config.maxTokens },       // MAX_TOKENS
  additionalModelRequestFields: config.modelRequestFields // MODEL_REQUEST_FIELDS, parsed JSON
});
```

## Anti-pattern
```js
socket.send(JSON.stringify(event));          // rejected: forwards reasoning blocks and raw events
modelId: "eu.anthropic.claude-sonnet-5-5"    // rejected: the model id comes from configuration
logger.info({ prompt: message.text });       // rejected: never log what a visitor typed
```

## AI usage notes
- Follow `skills/create-api-service/SKILL.md` and its WebSocket reference for the connection handling.
- Forward `contentBlockDelta` text only. Ignore every other event type.
- Never log message text or model output. Log ids, counts and durations.
- Never hard-code a model id, an effort value or a token limit. Read `BEDROCK_MODEL_ID`, `MODEL_REQUEST_FIELDS` and `MAX_TOKENS`.
- If you want to change the transport, or to add a model that needs a different request shape, stop and propose a new ADR.

## Metadata
- Related ADRs: 0002
- Amended 6 December 2026: the model became a configuration switch. The default is Sonnet 4.6 because access to Sonnet 5.5 is blocked by an account quota that AWS declined to raise.
- Related docs: `spec/contract.md` (model profiles), `infra/model-profiles.json`, `contracts/ws-chat.schema.json`, `skills/create-api-service/references/websocket.md`, `harness/reference/chat-service/AGENTS.md`
- Code: `apps/chat-service/`
