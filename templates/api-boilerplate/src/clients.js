export function createClients(config) {
  if (config == null || typeof config !== "object") {
    throw new Error("createClients requires a config object");
  }

  // Create AWS clients here, once, and return them to the routes.
  // Example:
  // const dynamo = DynamoDBDocumentClient.from(
  //   new DynamoDBClient({ region: config.region })
  // );
  // return { dynamo };
  return {};
}
