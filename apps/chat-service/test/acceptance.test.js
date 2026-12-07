import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import WebSocket from "ws";
import {
  applyTestEnv,
  assertErrorFrame,
  bedrockHeld,
  deltaEvents,
  flattenText,
  openChat,
  readReply,
  reasoningAndAnswer,
  scriptedBedrock,
  start,
  streamFrom,
  userMessage,
  withChat,
  withTimeout,
} from "./helpers.js";

applyTestEnv();

const seed = JSON.parse(
  fs.readFileSync(new URL("../../../contracts/catalogue.seed.json", import.meta.url), "utf8"),
);

const { buildApp } = await import("../src/app.js");

function answering(text) {
  return scriptedBedrock(() => ({ stream: streamFrom(deltaEvents([text])) }));
}

test("AC-1 GET /health returns 200 with status ok", async () => {
  const bedrock = scriptedBedrock(() => {
    throw new Error("health must not call the model");
  });
  const server = await start(buildApp, bedrock);
  try {
    const response = await fetch(`http://127.0.0.1:${server.port}/health`);
    assert.equal(response.status, 200);
    assert.deepStrictEqual(await response.json(), { status: "ok" });
    assert.equal(bedrock.calls.length, 0);
  } finally {
    await server.stop();
  }
});

test("AC-2 a new connection receives ready first", async () => {
  const bedrock = answering("unused");
  await withChat(buildApp, bedrock, async (chat) => {
    const first = await chat.nextFrame();
    assert.deepStrictEqual(first, { type: "ready" });
    assert.equal(WebSocket.OPEN, chat.ws.readyState);
  });
});

test("AC-3 a user message streams deltas then one assistant_done", async () => {
  const bedrock = scriptedBedrock(() => ({
    stream: streamFrom(deltaEvents(["Hello", " there"])),
  }));
  await withChat(buildApp, bedrock, async (chat) => {
    assert.deepStrictEqual(await chat.nextFrame(), { type: "ready" });
    chat.send(userMessage("ac3", "When should I go?"));
    const frames = await readReply(chat);
    assert.equal(frames.at(-1).type, "assistant_done");
    const deltas = frames.slice(0, -1);
    assert.ok(deltas.length >= 1);
    assert.ok(deltas.every((frame) => frame.type === "assistant_delta"));
    assert.equal(frames.filter((frame) => frame.type === "assistant_done").length, 1);
    assert.ok(frames.every((frame) => frame.id === "ac3"));
    assert.equal(deltas.map((frame) => frame.text).join(""), "Hello there");
  });
});

test("AC-4 assistant_done carries token usage from the stream", async () => {
  const bedrock = scriptedBedrock(() => ({
    stream: streamFrom(deltaEvents(["Noted"], { inputTokens: 12, outputTokens: 34 })),
  }));
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(userMessage("ac4", "Packing list"));
    const frames = await readReply(chat);
    const done = frames.find((frame) => frame.type === "assistant_done");
    assert.ok(done);
    assert.equal(done.usage.inputTokens, 12);
    assert.equal(done.usage.outputTokens, 34);
  });
});

test("AC-5 reasoning text never reaches the client", async () => {
  const secret = "secret-reasoning-xyz";
  const bedrock = scriptedBedrock(() => ({
    stream: streamFrom(reasoningAndAnswer(secret, "Visible answer")),
  }));
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(userMessage("ac5", "Tell me about the Dolomites"));
    const frames = await readReply(chat);
    const deltas = frames.filter((frame) => frame.type === "assistant_delta");
    assert.equal(deltas.map((frame) => frame.text).join(""), "Visible answer");
    assert.equal(JSON.stringify(chat.frames).includes(secret), false);
  });
});

test("AC-6 invalid frames return validation_error and the third closes the connection", async () => {
  const bedrock = answering("Still here");
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send("not-json");
    assertErrorFrame(await chat.nextFrame(), "validation_error");
    assert.equal(chat.ws.readyState, WebSocket.OPEN);

    chat.send(JSON.stringify({ type: "user_message" }));
    assertErrorFrame(await chat.nextFrame(), "validation_error");
    assert.equal(chat.ws.readyState, WebSocket.OPEN);

    chat.send(userMessage("ac6", "Are you still there?"));
    const recovered = await readReply(chat);
    assert.equal(recovered.at(-1).type, "assistant_done");
    assert.equal(chat.ws.readyState, WebSocket.OPEN);

    chat.send("{still bad");
    await chat.waitUntilClosed();
    assert.notEqual(chat.ws.readyState, WebSocket.OPEN);
  });
});

test("AC-7 a frame larger than 4096 bytes closes the connection and does not reach the model", async () => {
  const bedrock = answering("should not be called");
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send("x".repeat(4097));
    await chat.waitUntilClosed();
    assert.equal(bedrock.calls.length, 0);
    assert.notEqual(chat.ws.readyState, WebSocket.OPEN);
  });
});

test("AC-8 answers busy while a message is running", async () => {
  const bedrock = bedrockHeld(deltaEvents(["First answer"]));
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(userMessage("m1", "Start the long answer"));
    await withTimeout(bedrock.untilStarted, 2000, "first model call");
    chat.send(userMessage("m2", "This one should be busy"));
    const busy = await chat.nextFrame();
    assertErrorFrame(busy, "busy");
    assert.equal(busy.id, "m2");
    bedrock.release();
    const frames = await readReply(chat);
    assert.equal(frames.filter((frame) => frame.type === "assistant_delta").map((frame) => frame.text).join(""), "First answer");
    assert.equal(frames.filter((frame) => frame.type === "assistant_done").length, 1);
    assert.equal(frames.at(-1).id, "m1");
    assert.equal(bedrock.calls.length, 1);
  });
});

test("AC-9 the 11th user message within a minute is rate limited", async () => {
  const bedrock = scriptedBedrock(() => ({ stream: streamFrom(deltaEvents(["ok"])) }));
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    for (let number = 1; number <= 10; number += 1) {
      chat.send(userMessage(`rate-${number}`, `question ${number}`));
      const frames = await readReply(chat);
      assert.equal(frames.at(-1).type, "assistant_done");
      assert.equal(frames.at(-1).id, `rate-${number}`);
    }
    chat.send(userMessage("rate-11", "one more"));
    const limited = await chat.nextFrame();
    assertErrorFrame(limited, "rate_limited");
    assert.equal(bedrock.calls.length, 10);
  });
});

test("AC-10 a model failure returns assistant_unavailable and the connection still works", async () => {
  let attempts = 0;
  const bedrock = scriptedBedrock(() => {
    attempts += 1;
    if (attempts === 1) {
      throw new Error("AccessDeniedException: secret-detail");
    }
    return { stream: streamFrom(deltaEvents(["Recovered ok"])) };
  });
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(userMessage("fail-1", "Please answer"));
    const failure = await chat.nextFrame();
    assertErrorFrame(failure, "assistant_unavailable");
    assert.equal(JSON.stringify(chat.frames).includes("secret-detail"), false);
    assert.equal(JSON.stringify(chat.frames).includes("AccessDeniedException"), false);
    assert.equal(chat.ws.readyState, WebSocket.OPEN);

    chat.send(userMessage("fail-2", "Try again"));
    const frames = await readReply(chat);
    assert.equal(frames.filter((frame) => frame.type === "assistant_delta").map((frame) => frame.text).join(""), "Recovered ok");
    assert.equal(frames.at(-1).type, "assistant_done");
    assert.equal(frames.at(-1).id, "fail-2");
  });
});

test("AC-11 the model request uses the configured model, token limit and request fields", async () => {
  const bedrock = answering("config ok");
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(userMessage("ac11", "Which model is this?"));
    await readReply(chat);
    assert.equal(bedrock.calls.length, 1);
    const command = bedrock.calls[0];
    assert.equal(command.constructor.name, "ConverseStreamCommand");
    assert.equal(command.input.modelId, process.env.BEDROCK_MODEL_ID);
    assert.equal(command.input.inferenceConfig.maxTokens, Number(process.env.MAX_TOKENS));
    assert.deepStrictEqual(
      command.input.additionalModelRequestFields,
      JSON.parse(process.env.MODEL_REQUEST_FIELDS),
    );
  });
});

test("AC-12 the system prompt names every trip and the user text is the last message", async () => {
  const question = "When is the best week to go?";
  const bedrock = answering("In June");
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(userMessage("ac12", question));
    await readReply(chat);
    const command = bedrock.calls[0];
    const systemText = flattenText(command.input.system);
    assert.ok(systemText.trim().length > 0);
    for (const trip of seed) {
      assert.equal(systemText.includes(trip.name), true, trip.name);
    }
    assert.match(systemText, /120/);
    assert.match(systemText, /word/i);
    assert.match(systemText, /these trips/i);
    const messages = command.input.messages;
    const last = messages[messages.length - 1];
    assert.equal(last.role, "user");
    assert.equal(flattenText(last).includes(question), true);
  });
});

test("AC-13 only the last 10 turns are sent after 12 completed turns", async () => {
  const bedrock = scriptedBedrock((_command, calls) => {
    const number = String(calls.length).padStart(2, "0");
    return { stream: streamFrom(deltaEvents([`turn/${number}/assistant`])) };
  });
  let clock = 0;
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    for (let number = 1; number <= 10; number += 1) {
      const label = String(number).padStart(2, "0");
      chat.send(userMessage(`hist-${label}`, `turn/${label}/user`));
      const frames = await readReply(chat);
      assert.equal(frames.at(-1).type, "assistant_done");
    }
    clock += 60_000;
    for (let number = 11; number <= 12; number += 1) {
      const label = String(number).padStart(2, "0");
      chat.send(userMessage(`hist-${label}`, `turn/${label}/user`));
      const frames = await readReply(chat);
      assert.equal(frames.at(-1).type, "assistant_done");
    }
    chat.send(userMessage("hist-13", "turn/13/user"));
    await readReply(chat);
    const messages = bedrock.calls[12].input.messages;
    const history = flattenText(messages);
    assert.equal(messages.length, 21);
    assert.equal(history.includes("turn/01/user"), false);
    assert.equal(history.includes("turn/01/assistant"), false);
    assert.equal(history.includes("turn/02/user"), false);
    assert.equal(history.includes("turn/02/assistant"), false);
    assert.equal(history.includes("turn/03/user"), true);
    assert.equal(history.includes("turn/03/assistant"), true);
    assert.equal(history.includes("turn/12/user"), true);
    assert.equal(history.includes("turn/12/assistant"), true);
    assert.equal(history.includes("turn/13/user"), true);
    assert.equal(messages[messages.length - 1].role, "user");
  }, { now: () => clock });
});

test("AC-14 tripType and destination are included in the text sent to the model", async () => {
  const destination = seed[0].name;
  const bedrock = answering("Pack layers");
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(userMessage("ac14", "What should I pack?", { destination, tripType: "ski" }));
    await readReply(chat);
    const sent = flattenText(bedrock.calls[0].input.messages) + flattenText(bedrock.calls[0].input.system);
    assert.equal(sent.includes(destination), true);
    assert.equal(sent.includes("ski"), true);
  });
});

test("AC-15 two connections do not share history", async () => {
  const bedrock = answering("private reply");
  await withChat(buildApp, bedrock, async (chatA, server) => {
    const chatB = openChat(server.port);
    try {
      await chatB.untilOpen();
      await chatA.nextFrame();
      await chatB.nextFrame();
      chatA.send(userMessage("room-a", "alpha-only-history"));
      const doneA = await readReply(chatA);
      assert.equal(doneA.at(-1).type, "assistant_done");
      chatB.send(userMessage("room-b", "beta-only-question"));
      const doneB = await readReply(chatB);
      assert.equal(doneB.at(-1).type, "assistant_done");
      const callB = bedrock.calls.find((command) => flattenText(command.input.messages).includes("beta-only-question"));
      assert.ok(callB);
      assert.equal(flattenText(callB.input.messages).includes("alpha-only-history"), false);
      const callA = bedrock.calls.find((command) => flattenText(command.input.messages).includes("alpha-only-history"));
      assert.ok(callA);
    } finally {
      chatB.close();
    }
  });
});
