import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import next from "next";
import { Server } from "socket.io";
import { assertHostPasswordConfigured } from "./lib/auth";
import { initDatabase, storageLabel } from "./lib/db";
import { attachGame } from "./lib/game";
import { handleApi } from "./lib/http";

assertHostPasswordConfigured();

const dev = process.env.NODE_ENV !== "production";
const hostname = "0.0.0.0";
const port = Number.parseInt(process.env.PORT || "43123", 10);
const pagesEnabled = process.env.QUIZ_ONLY !== "1";

function listen(handle?: (req: IncomingMessage, res: ServerResponse) => void) {
  const server = createServer((req, res) => {
    const url = req.url || "/";
    if (url.startsWith("/socket.io")) return;
    if (url.startsWith("/api/")) {
      void handleApi(req, res);
      return;
    }
    if (handle) {
      void handle(req, res);
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
  });

  const io = new Server(server, {
    pingInterval: 10_000,
    pingTimeout: 25_000,
    maxHttpBufferSize: 1e6,
  });
  attachGame(io);

  server.listen(port, hostname, () => {
    console.log(`[thunderquiz] Ready on http://${hostname}:${port}`);
    console.log(`[thunderquiz] ${storageLabel()}`);
  });
}

async function main() {
  await initDatabase();
  if (!pagesEnabled) {
    listen();
    return;
  }
  const app = next({ dev, hostname, port, turbopack: dev });
  const handle = app.getRequestHandler();
  await app.prepare();
  listen((req, res) => {
    void handle(req, res);
  });
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
