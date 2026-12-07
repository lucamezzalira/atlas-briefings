const required = ["CATALOGUE_TABLE"];

function missing(name) {
  const value = process.env[name];
  return value === undefined || value === "";
}

export function loadConfig() {
  for (const name of required) {
    if (missing(name)) {
      throw new Error(`Missing required environment variable ${name}`);
    }
  }

  const rawPort = process.env.PORT;
  let port = 3000;
  if (rawPort !== undefined && rawPort !== "") {
    port = Number(rawPort);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("PORT must be an integer from 1 to 65535");
    }
  }

  const logLevel = process.env.LOG_LEVEL || "info";
  const region = process.env.AWS_REGION || "eu-west-1";

  return {
    port,
    host: "0.0.0.0",
    logLevel,
    region,
    tableName: process.env.CATALOGUE_TABLE,
  };
}
