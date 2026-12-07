const required = ["BEDROCK_MODEL_ID", "MAX_TOKENS", "MODEL_REQUEST_FIELDS"];

function missing(name) {
  const value = process.env[name];
  return value === undefined || value === "";
}

let cached;

export function loadConfig() {
  if (cached) return cached;

  for (const name of required) {
    if (missing(name)) {
      throw new Error(`Missing required environment variable ${name}`);
    }
  }

  const rawPort = process.env.PORT;
  let port = 3001;
  if (rawPort !== undefined && rawPort !== "") {
    port = Number(rawPort);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("PORT must be an integer from 1 to 65535");
    }
  }

  const maxTokens = Number(process.env.MAX_TOKENS);
  if (!Number.isInteger(maxTokens) || maxTokens < 1) {
    throw new Error("MAX_TOKENS must be a positive integer");
  }

  let modelRequestFields;
  try {
    modelRequestFields = JSON.parse(process.env.MODEL_REQUEST_FIELDS);
  } catch {
    throw new Error("MODEL_REQUEST_FIELDS must be JSON");
  }
  if (
    modelRequestFields === null
    || typeof modelRequestFields !== "object"
    || Array.isArray(modelRequestFields)
  ) {
    throw new Error("MODEL_REQUEST_FIELDS must be a JSON object");
  }

  const region = process.env.AWS_REGION || "eu-west-1";
  const logLevel = process.env.LOG_LEVEL || "info";

  cached = {
    port,
    host: "0.0.0.0",
    logLevel,
    region,
    bedrockModelId: process.env.BEDROCK_MODEL_ID,
    maxTokens,
    modelRequestFields,
  };
  return cached;
}
