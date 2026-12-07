import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";

export function createClients(config) {
  if (config == null || typeof config !== "object") {
    throw new Error("createClients requires a config object");
  }

  const bedrock = new BedrockRuntimeClient({ region: config.region });
  return { bedrock };
}
