import { loadConfig } from "../config.js";
import { collectStream, converseCommand, messagesForModel, userTextForModel } from "../bedrock.js";
import { validateClient, validateServer } from "../protocol.js";

const OPEN = 1;
const MAX_TURNS = 10;
const RATE_LIMIT = 10;
const RATE_WINDOW_MS = 60_000;
const HEARTBEAT_MS = 30_000;

const MESSAGES = {
  validation_error: "The message is not valid.",
  busy: "A reply is already in progress.",
  rate_limited: "Too many messages. Wait a moment.",
  assistant_unavailable: "The assistant is unavailable.",
};

function frameText(data, isBinary) {
  if (isBinary) return null;
  if (typeof data === "string") return data;
  if (Buffer.isBuffer(data)) return data.toString("utf8");
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString("utf8");
  return null;
}

export async function chatRoutes(app) {
  app.get("/ws/chat", { websocket: true }, (socket) => {
    const connectionId = crypto.randomUUID();
    const turns = [];
    const acceptedAt = [];
    let violations = 0;
    let inFlight = false;
    let alive = true;

    app.log.info({ event: "ws_connected", connectionId }, "ws_connected");

    function sendFrame(frame) {
      if (socket.readyState !== OPEN) return false;
      if (!validateServer(frame)) {
        app.log.error({ event: "bad_frame", connectionId }, "bad_frame");
        return false;
      }
      socket.send(JSON.stringify(frame));
      return true;
    }

    function sendError(code, id) {
      const frame = { type: "error", code, message: MESSAGES[code] };
      if (typeof id === "string" && id.length > 0) frame.id = id;
      sendFrame(frame);
    }

    function noteViolation(id) {
      violations += 1;
      app.log.info({ event: "validation_failed", connectionId, violations }, "validation_failed");
      sendError("validation_error", id);
      if (violations >= 3) socket.close(1008);
    }

    function allowMessage(now) {
      const cutoff = now - RATE_WINDOW_MS;
      while (acceptedAt.length > 0 && acceptedAt[0] <= cutoff) acceptedAt.shift();
      if (acceptedAt.length >= RATE_LIMIT) return false;
      acceptedAt.push(now);
      return true;
    }

    sendFrame({ type: "ready" });

    socket.on("pong", () => {
      alive = true;
    });

    const heartbeat = setInterval(() => {
      if (socket.readyState !== OPEN) {
        clearInterval(heartbeat);
        return;
      }
      if (!alive) {
        clearInterval(heartbeat);
        socket.close(1001);
        return;
      }
      alive = false;
      socket.ping();
    }, HEARTBEAT_MS);
    heartbeat.unref();

    socket.on("error", (error) => {
      const errorName = error instanceof Error ? error.name : "Error";
      app.log.info({ event: "ws_error", connectionId, errorName }, "ws_error");
    });

    socket.on("close", () => {
      clearInterval(heartbeat);
      app.log.info({ event: "ws_closed", connectionId }, "ws_closed");
    });

    socket.on("message", (data, isBinary) => {
      void handleMessage(data, isBinary);
    });

    async function handleMessage(data, isBinary) {
      const raw = frameText(data, isBinary);
      if (raw === null) {
        noteViolation();
        return;
      }

      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        noteViolation();
        return;
      }

      if (!validateClient(parsed)) {
        const id = parsed && typeof parsed === "object" && typeof parsed.id === "string" ? parsed.id : undefined;
        noteViolation(id);
        return;
      }

      if (inFlight) {
        sendError("busy", parsed.id);
        return;
      }

      if (!allowMessage(app.now())) {
        sendError("rate_limited", parsed.id);
        return;
      }

      inFlight = true;
      const started = Date.now();
      app.log.info({
        event: "user_message_received",
        connectionId,
        textLength: parsed.text.length,
      }, "user_message_received");

      try {
        const config = loadConfig();
        const userText = userTextForModel(parsed);
        const command = converseCommand(config, messagesForModel(turns, userText));
        app.log.info({ event: "model_call_started", connectionId }, "model_call_started");
        const response = await app.clients.bedrock.send(command);
        let assistant = "";
        const usage = await collectStream(response.stream, (text) => {
          assistant += text;
          sendFrame({ type: "assistant_delta", id: parsed.id, text });
        });
        const done = { type: "assistant_done", id: parsed.id };
        if (usage) done.usage = usage;
        sendFrame(done);
        turns.push({ user: userText, assistant });
        if (turns.length > MAX_TURNS) turns.splice(0, turns.length - MAX_TURNS);
        app.log.info({
          event: "model_call_finished",
          connectionId,
          durationMs: Date.now() - started,
          inputTokens: usage ? usage.inputTokens : undefined,
          outputTokens: usage ? usage.outputTokens : undefined,
        }, "model_call_finished");
      } catch (error) {
        const errorName = error instanceof Error ? error.name : "Error";
        const errorMessage = error instanceof Error ? error.message : "model call failed";
        app.log.error({
          event: "model_call_failed",
          connectionId,
          errorName,
          errorMessage,
        }, "model_call_failed");
        sendError("assistant_unavailable", parsed.id);
      } finally {
        inFlight = false;
      }
    }
  });
}
