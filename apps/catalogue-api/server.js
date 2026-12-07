import { createServer } from "node:http";

const parsedPort = Number(process.env.PORT);
const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 3000;

const server = createServer((req, res) => {
  const started = Date.now();
  const path = (req.url || "/").split("?")[0];
  let status = 404;
  let body = { error: "not found" };

  if (req.method === "GET" && path === "/health") {
    status = 200;
    body = { status: "ok" };
  } else if (path.startsWith("/api/")) {
    status = 200;
    body = {
      service: "catalogue-api",
      message: "hello from the catalogue API",
      step: 0,
    };
  }

  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);

  const line = {
    level: "info",
    time: new Date().toISOString(),
    msg: "request",
    method: req.method,
    path,
    status,
    ms: Date.now() - started,
  };
  process.stdout.write(`${JSON.stringify(line)}\n`);
});

server.listen(port, "0.0.0.0");

let shuttingDown = false;

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  const timer = setTimeout(() => process.exit(0), 5000);
  server.close(() => {
    clearTimeout(timer);
    process.exit(0);
  });
}

process.on("SIGTERM", shutdown);
