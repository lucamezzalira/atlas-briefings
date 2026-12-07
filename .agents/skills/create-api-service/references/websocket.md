# WebSocket services

Read this before adding a WebSocket route to a service.

## Plugin and route
- Use `@fastify/websocket`. Register it once in `src/app.js` with `maxPayload` set to 4096 bytes.
- The route path is the one in `AGENTS.md`. For the chat service it is `/ws/chat`.

## Frames
- Every frame is JSON text. Parse it inside a try block, then validate it with Ajv against `ClientMessage` in `contracts/ws-chat.schema.json`.
- A frame that is not valid JSON or fails validation gets an `error` frame with code `validation_error` and the connection stays open. Three violations in one connection close it.
- Every frame the server sends must match one of the server messages in the same schema. Send `ready` as soon as the connection is accepted.

## Limits
- One request in flight per connection. A second `user_message` while one is running gets code `busy`.
- At most 10 `user_message` frames per minute per connection. More get code `rate_limited`.
- Keep only the last 10 turns of conversation in memory for the connection. Nothing is stored after it closes.

## Heartbeat
- Send a WebSocket ping every 30 seconds and close connections that do not answer with a pong. The load balancer closes idle connections after its idle timeout, so without a heartbeat quiet chats drop.

## Errors
- Never send exception messages, stack traces or AWS error names to the client. Map every failure to an `error` frame with a short, fixed message.
- Log the real error on the server with the connection id, so it can be found in CloudWatch.

## Logging
- Log these events as JSON: `ws_connected`, `ws_closed`, `user_message_received` (length only), `model_call_started`, `model_call_finished` (duration and token counts), `model_call_failed` (error name and message), `validation_failed`.
