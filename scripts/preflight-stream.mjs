// preflight-stream.mjs
// Makes one Converse call and one ConverseStream call to a model profile from
// infra/model-profiles.json, the same way the chat service does, and prints the result.
// Usage: node scripts/preflight-stream.mjs <profile-name>
// The AWS SDK is installed on first use into scripts/.preflight (git-ignored).
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const sdkDir = join(here, ".preflight");
const name = process.argv[2];
const profiles = JSON.parse(readFileSync(join(here, "..", "infra", "model-profiles.json"), "utf8")).profiles;
const profile = profiles[name];
if (!profile) { console.log(`FAIL unknown profile ${name}`); process.exit(2); }

if (!existsSync(join(sdkDir, "node_modules", "@aws-sdk", "client-bedrock-runtime"))) {
  execFileSync("npm", ["install", "--prefix", sdkDir, "@aws-sdk/client-bedrock-runtime", "--no-audit", "--no-fund", "--silent"], { stdio: "inherit" });
}
const require = createRequire(join(sdkDir, "package.json"));
const { BedrockRuntimeClient, ConverseCommand, ConverseStreamCommand } = require("@aws-sdk/client-bedrock-runtime");

const client = new BedrockRuntimeClient({ region: process.env.AWS_REGION || "eu-west-1" });
const request = {
  modelId: profile.model_id,
  messages: [{ role: "user", content: [{ text: "Say hello in five words." }] }],
  inferenceConfig: { maxTokens: profile.max_tokens },
};
if (profile.request_fields && Object.keys(profile.request_fields).length > 0) {
  request.additionalModelRequestFields = profile.request_fields;
}

function explain(err) {
  const msg = String(err?.message || err).split("\n")[0].slice(0, 160);
  const hint = /not available for this account/i.test(msg) ? " (no quota for this model in this account)" : "";
  return `${err?.name || "Error"}: ${msg}${hint}`;
}

let converseOk = false, streamOk = false;
try {
  await client.send(new ConverseCommand(request));
  converseOk = true;
  console.log(`  converse: PASS`);
} catch (err) { console.log(`  converse: FAIL ${explain(err)}`); }

try {
  const out = await client.send(new ConverseStreamCommand(request));
  let text = 0, stopped = false;
  for await (const event of out.stream) {
    if (event.contentBlockDelta?.delta?.text) text += 1;
    if (event.messageStop) stopped = true;
  }
  streamOk = text > 0 && stopped;
  console.log(streamOk ? `  stream:   PASS (${text} text chunks)` : `  stream:   FAIL no text chunks received`);
} catch (err) { console.log(`  stream:   FAIL ${explain(err)}`); }

process.exit(converseOk && streamOk ? 0 : 1);
