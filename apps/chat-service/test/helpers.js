import test from "node:test";
import WebSocket from "ws";

export { test, WebSocket };

export const TEST_ENV = {
  BEDROCK_MODEL_ID: "atlas.test-model",
  AWS_REGION: "eu-west-1",
  MAX_TOKENS: "2048",
  MODEL_REQUEST_FIELDS: "{\"thinking\":{\"type\":\"adaptive\"}}",
  LOG_LEVEL: "silent",
};

export function applyTestEnv() {
  for (const [key, value] of Object.entries(TEST_ENV)) {
    process.env[key] = value;
  }
}

applyTestEnv();

export function withTimeout(promise, ms, label) {
  const limit = Math.min(ms, 2000);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out: ${label}`)), limit);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export function userMessage(id, text, extra = {}) {
  return JSON.stringify({ type: "user_message", id, text, ...extra });
}

export function flattenText(value) {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(flattenText).join("\n");
  if (value && typeof value === "object") return Object.values(value).map(flattenText).join("\n");
  return "";
}

export function streamFrom(events) {
  return (async function* () {
    for (const event of events) yield event;
  })();
}

export function reasoningAndAnswer(reasoning, text) {
  return [
    {
      contentBlockDelta: {
        contentBlockIndex: 0,
        delta: { reasoningContent: { text: reasoning } },
      },
    },
    ...deltaEvents([text]),
  ];
}

export function deltaEvents(parts, usage = { inputTokens: 12, outputTokens: 34 }) {
  const events = parts.map((text) => ({
    contentBlockDelta: { contentBlockIndex: 0, delta: { text } },
  }));
  events.push({ messageStop: { stopReason: "end_turn" } });
  events.push({
    metadata: {
      usage: {
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        totalTokens: usage.inputTokens + usage.outputTokens,
      },
      metrics: { latencyMs: 250 },
    },
  });
  return events;
}

export function scriptedBedrock(handler) {
  const calls = [];
  return {
    calls,
    async send(command) {
      calls.push(command);
      return handler(command, calls);
    },
  };
}

export function answeringBedrock(text) {
  return scriptedBedrock(() => ({ stream: streamFrom(deltaEvents([text])) }));
}

export function bedrockHeld(events) {
  let release = () => {};
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let markStarted = () => {};
  const untilStarted = new Promise((resolve) => {
    markStarted = resolve;
  });
  const calls = [];
  return {
    calls,
    release,
    untilStarted,
    async send(command) {
      calls.push(command);
      markStarted();
      return {
        stream: (async function* () {
          await gate;
          for (const event of events) yield event;
        })(),
      };
    },
  };
}

export function openChat(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/chat`);
  const frames = [];
  const buffer = [];
  const pending = [];
  let closeInfo = null;
  const closeWaiters = [];

  function pushFrame(frame) {
    frames.push(frame);
    const waiter = pending.shift();
    if (waiter) {
      clearTimeout(waiter.timer);
      waiter.resolve(frame);
      return;
    }
    buffer.push(frame);
  }

  ws.on("message", (data, isBinary) => {
    if (isBinary) {
      pushFrame({ binary: true });
      return;
    }
    const raw = data.toString();
    try {
      pushFrame(JSON.parse(raw));
    } catch {
      pushFrame({ invalidJson: true, raw });
    }
  });

  ws.on("error", () => {});

  ws.on("close", (code) => {
    closeInfo = { code };
    for (const waiter of closeWaiters.splice(0)) {
      clearTimeout(waiter.timer);
      waiter.resolve(closeInfo);
    }
    for (const waiter of pending.splice(0)) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error("socket closed"));
    }
  });

  function nextFrame(timeoutMs = 2000) {
    if (buffer.length > 0) return Promise.resolve(buffer.shift());
    if (closeInfo) return Promise.reject(new Error("socket closed"));
    const limit = Math.min(timeoutMs, 2000);
    return new Promise((resolve, reject) => {
      const entry = {
        resolve,
        reject,
        timer: setTimeout(() => {
          const index = pending.indexOf(entry);
          if (index >= 0) pending.splice(index, 1);
          reject(new Error(`timed out waiting for a frame: ${JSON.stringify(frames)}`));
        }, limit),
      };
      pending.push(entry);
    });
  }

  function waitUntilClosed(timeoutMs = 2000) {
    if (closeInfo) return Promise.resolve(closeInfo);
    const limit = Math.min(timeoutMs, 2000);
    return new Promise((resolve, reject) => {
      const entry = {
        resolve,
        reject,
        timer: setTimeout(() => {
          const index = closeWaiters.indexOf(entry);
          if (index >= 0) closeWaiters.splice(index, 1);
          reject(new Error("timed out waiting for the socket to close"));
        }, limit),
      };
      closeWaiters.push(entry);
    });
  }

  function untilOpen() {
    if (ws.readyState === WebSocket.OPEN) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timed out waiting for the socket to open")), 2000);
      ws.once("open", () => {
        clearTimeout(timer);
        resolve();
      });
      ws.once("error", (error) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error("socket failed to open"));
      });
    });
  }

  function close() {
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      ws.close();
    }
  }

  return {
    ws,
    frames,
    nextFrame,
    waitUntilClosed,
    untilOpen,
    close,
    send(payload) {
      ws.send(payload);
    },
  };
}

export async function readReply(chat, timeoutMs = 2000) {
  const frames = [];
  const started = Date.now();
  const limit = Math.min(timeoutMs, 2000);
  while (frames.length < 40) {
    const remaining = limit - (Date.now() - started);
    if (remaining <= 0) break;
    const frame = await chat.nextFrame(remaining);
    frames.push(frame);
    if (frame.type === "assistant_done" || frame.type === "error") return frames;
  }
  throw new Error(`timed out waiting for a reply: ${JSON.stringify(frames)}`);
}

export async function start(buildApp, bedrock, options = {}) {
  const app = buildApp({ clients: { bedrock }, now: options.now });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const address = app.server.address();
  const port = address && typeof address === "object" ? address.port : 0;
  return {
    app,
    port,
    async stop() {
      await withTimeout(app.close(), 2000, "closing the app");
    },
  };
}

export async function withChat(buildApp, bedrock, run, options = {}) {
  const server = await start(buildApp, bedrock, options);
  const chat = openChat(server.port);
  try {
    await chat.untilOpen();
    await run(chat, server);
  } finally {
    if (typeof bedrock.release === "function") bedrock.release();
    chat.close();
    await server.stop();
  }
}

export function assertErrorFrame(frame, code) {
  if (frame.type !== "error" || frame.code !== code) {
    throw new Error(`expected error ${code}, received ${JSON.stringify(frame)}`);
  }
  if (typeof frame.message !== "string" || frame.message.length === 0 || frame.message.length > 200) {
    throw new Error(`expected a short error message, received ${JSON.stringify(frame)}`);
  }
}
