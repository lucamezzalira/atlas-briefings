import { ConverseStreamCommand } from "@aws-sdk/client-bedrock-runtime";
import { SYSTEM_PROMPT } from "./prompt.js";

const TURNS_KEPT = 10;

export function userTextForModel(message) {
  const lines = [];
  if (typeof message.destination === "string" && message.destination.length > 0) {
    lines.push(`Destination: ${message.destination}`);
  }
  if (typeof message.tripType === "string" && message.tripType.length > 0) {
    lines.push(`Trip type: ${message.tripType}`);
  }
  lines.push(message.text);
  return lines.join("\n");
}

export function messagesForModel(turns, userText) {
  const kept = turns.slice(-TURNS_KEPT);
  const messages = [];
  for (const turn of kept) {
    messages.push({ role: "user", content: [{ text: turn.user }] });
    messages.push({ role: "assistant", content: [{ text: turn.assistant }] });
  }
  messages.push({ role: "user", content: [{ text: userText }] });
  return messages;
}

export function converseCommand(config, messages) {
  return new ConverseStreamCommand({
    modelId: config.bedrockModelId,
    system: [{ text: SYSTEM_PROMPT }],
    messages,
    inferenceConfig: { maxTokens: config.maxTokens },
    additionalModelRequestFields: config.modelRequestFields,
  });
}

export async function collectStream(stream, onText) {
  let usage;
  for await (const event of stream) {
    const text = event?.contentBlockDelta?.delta?.text;
    if (typeof text === "string" && text.length > 0) onText(text);
    const tokenUsage = event?.metadata?.usage;
    if (
      tokenUsage
      && Number.isInteger(tokenUsage.inputTokens)
      && Number.isInteger(tokenUsage.outputTokens)
    ) {
      usage = {
        inputTokens: tokenUsage.inputTokens,
        outputTokens: tokenUsage.outputTokens,
      };
    }
  }
  return usage;
}
