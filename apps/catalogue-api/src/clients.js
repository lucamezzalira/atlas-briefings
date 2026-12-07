import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export function createClients(config) {
  if (config == null || typeof config !== "object") {
    throw new Error("createClients requires a config object");
  }

  const dynamo = DynamoDBDocumentClient.from(
    new DynamoDBClient({ region: config.region }),
  );

  return { dynamo };
}
