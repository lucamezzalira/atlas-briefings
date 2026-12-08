# Chat service

Streams answers from a Bedrock model over WebSocket at `/ws/chat`, keeps the last 10 turns per connection in memory, and stores nothing. It never owns the catalogue.

## Commands
- Test: `npm test` in this folder. Check everything: `make verify` from the repository root.
- Deploy: `make deploy SERVICE=chat-service` from the repository root.

## What done means
- The tests in `test/` pass. They come from `contracts/acceptance/chat-service.md`, were written by a separate agent, and are never edited by you.
- `make verify` exits 0 before you say you are done.

## Decisions that shape this folder
- Chat is a WebSocket on Fargate (docs/adr/0004). The frames are in `contracts/ws-chat.schema.json`.
- Send `ready` first, then `assistant_delta` frames, then one `assistant_done`. Client errors get an `error` frame with a code from the schema and a fixed message.
- Limits: 4 KB per frame, 1 request in flight, 10 requests per minute, a ping every 30 seconds.
- The model is called with `ConverseStreamCommand`. The model id, the extra request fields (parsed once at startup) and the token limit come from `BEDROCK_MODEL_ID`, `MODEL_REQUEST_FIELDS` and `MAX_TOKENS`.
- Reasoning blocks count against `maxTokens`. Forward only text deltas to the client.
- The system prompt lives in `src/prompt.js`: short answers about the catalogue trips, including weather and places nearby. Decline anything that is not about a trip.

## Boundaries
- Never log the text of a user message or of an answer.
  Do instead: log lengths, token counts and durations.
- Never put an AWS error name or message in a frame.
  Do instead: send `assistant_unavailable` and log the real error with the connection id.
- Never store conversations.
  Do instead: keep the last 10 turns in memory for the connection.

## Pointers
- Before you add or change a WebSocket route, read `skills/create-api-service/references/websocket.md`.
- Before you change a frame, read `contracts/ws-chat.schema.json`.
