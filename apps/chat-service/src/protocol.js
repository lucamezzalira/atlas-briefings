import Ajv2020 from "ajv/dist/2020.js";
import { readBundledJson } from "./read-json.js";

const schema = readBundledJson("ws-chat.schema.json");
const ajv = new Ajv2020({ strict: false });
ajv.addSchema(schema);

export const validateClient = ajv.compile(schema.$defs.ClientMessage);
export const validateServer = ajv.compile({
  $ref: `${schema.$id}#/$defs/ServerMessage`,
});
