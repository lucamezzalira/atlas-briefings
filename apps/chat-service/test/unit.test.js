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
  readReply,
  scriptedBedrock,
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

function answering(text = "ok") {
  return scriptedBedrock(() => ({ stream: streamFrom(deltaEvents([text])) }));
}

test("UNIT an id of one character is accepted", async () => {
  const bedrock = answering("short id");
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(userMessage("a", "hi"));
    const frames = await readReply(chat);
    assert.equal(frames.at(-1).type, "assistant_done");
    assert.equal(frames.at(-1).id, "a");
    assert.equal(chat.ws.readyState, WebSocket.OPEN);
  });
});

test("UNIT an id of 64 characters is accepted", async () => {
  const id = "b".repeat(64);
  const bedrock = answering("long id");
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(userMessage(id, "hi"));
    const frames = await readReply(chat);
    assert.equal(frames.at(-1).type, "assistant_done");
    assert.equal(frames.at(-1).id, id);
  });
});

test("UNIT an id of 65 characters is a validation error and the model is not called", async () => {
  const bedrock = answering("should not run");
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(userMessage("c".repeat(65), "hi"));
    assertErrorFrame(await chat.nextFrame(), "validation_error");
    assert.equal(bedrock.calls.length, 0);
    assert.equal(chat.ws.readyState, WebSocket.OPEN);
  });
});

test("UNIT text of one character and of 1000 characters is accepted", async () => {
  const shortText = "z";
  const longText = "b".repeat(1000);
  const bedrock = answering("accepted");
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(userMessage("short-text", shortText));
    assert.equal((await readReply(chat)).at(-1).id, "short-text");
    chat.send(userMessage("long-text", longText));
    assert.equal((await readReply(chat)).at(-1).id, "long-text");
    assert.equal(flattenText(bedrock.calls[0].input.messages).includes(shortText), true);
    assert.equal(flattenText(bedrock.calls[1].input.messages).includes(longText), true);
    assert.equal(bedrock.calls.length, 2);
  });
});

test("UNIT text of 1001 characters is a validation error and the model is not called", async () => {
  const bedrock = answering("should not run");
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(userMessage("too-long", "d".repeat(1001)));
    assertErrorFrame(await chat.nextFrame(), "validation_error");
    assert.equal(bedrock.calls.length, 0);
  });
});

test("UNIT an unknown type is a validation error", async () => {
  const bedrock = answering("should not run");
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(JSON.stringify({ type: "ping", id: "p1", text: "hi" }));
    assertErrorFrame(await chat.nextFrame(), "validation_error");
    assert.equal(bedrock.calls.length, 0);
    assert.equal(chat.ws.readyState, WebSocket.OPEN);
  });
});

test("UNIT a tripType outside the enum is a validation error and the model is not called", async () => {
  const bedrock = answering("should not run");
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(userMessage("bad-trip", `Ask about ${seed[0].name}`, { tripType: "space" }));
    assertErrorFrame(await chat.nextFrame(), "validation_error");
    assert.equal(bedrock.calls.length, 0);
  });
});

test("UNIT an extra field is a validation error and the model is not called", async () => {
  const bedrock = answering("should not run");
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(JSON.stringify({ type: "user_message", id: "extra", text: "hi", extra: true }));
    assertErrorFrame(await chat.nextFrame(), "validation_error");
    assert.equal(bedrock.calls.length, 0);
  });
});

test("UNIT an empty stream still ends with assistant_done", async () => {
  const bedrock = scriptedBedrock(() => ({
    stream: streamFrom([
      { messageStop: { stopReason: "end_turn" } },
      {
        metadata: {
          usage: { inputTokens: 3, outputTokens: 0, totalTokens: 3 },
          metrics: { latencyMs: 10 },
        },
      },
    ]),
  }));
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(userMessage("empty", "Say nothing"));
    const frames = await readReply(chat);
    assert.equal(frames.filter((frame) => frame.type === "assistant_delta").map((frame) => frame.text).join(""), "");
    assert.equal(frames.filter((frame) => frame.type === "assistant_done").length, 1);
    assert.equal(frames.at(-1).id, "empty");
  });
});

test("UNIT a failure in the middle of a stream hides the error text", async () => {
  const bedrock = scriptedBedrock(() => ({
    stream: (async function* () {
      yield { contentBlockDelta: { contentBlockIndex: 0, delta: { text: "Partial" } } };
      throw new Error("AccessDeniedException: secret-detail");
    })(),
  }));
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(userMessage("mid", "Keep going"));
    const frames = await readReply(chat);
    const failure = frames.find((frame) => frame.type === "error");
    assertErrorFrame(failure, "assistant_unavailable");
    assert.equal(JSON.stringify(chat.frames).includes("secret-detail"), false);
    assert.equal(JSON.stringify(chat.frames).includes("AccessDeniedException"), false);
    assert.equal(chat.ws.readyState, WebSocket.OPEN);
  });
});

test("UNIT a binary frame gets a validation error and the connection stays open", async () => {
  const bedrock = answering("after binary");
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.ws.send(Buffer.from([0, 1, 2, 3]));
    assertErrorFrame(await chat.nextFrame(), "validation_error");
    assert.equal(bedrock.calls.length, 0);
    chat.send(userMessage("after-binary", "hello"));
    const frames = await readReply(chat);
    assert.equal(frames.at(-1).type, "assistant_done");
    assert.equal(frames.at(-1).id, "after-binary");
    assert.equal(bedrock.calls.length, 1);
    assert.equal(chat.ws.readyState, WebSocket.OPEN);
  });
});

test("UNIT closing the connection while a stream is running lets the test finish", async () => {
  const bedrock = bedrockHeld(deltaEvents(["late"]));
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send(userMessage("hang", "please wait"));
    await withTimeout(bedrock.untilStarted, 2000, "model call");
    chat.close();
    bedrock.release();
    assert.equal(bedrock.calls.length, 1);
  });
});

test("UNIT the model is called once for each accepted message and not for a rejected one", async () => {
  const bedrock = answering("counted");
  await withChat(buildApp, bedrock, async (chat) => {
    await chat.nextFrame();
    chat.send("nope");
    assertErrorFrame(await chat.nextFrame(), "validation_error");
    assert.equal(bedrock.calls.length, 0);
    chat.send(userMessage("one", "first"));
    assert.equal((await readReply(chat)).at(-1).type, "assistant_done");
    chat.send(userMessage("two", "second"));
    assert.equal((await readReply(chat)).at(-1).id, "two");
    assert.equal(bedrock.calls.length, 2);
  });
});
