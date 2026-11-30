import type { IncomingMessage, ServerResponse } from "node:http";
import {
  clearSessionCookie,
  clientIp,
  createSessionToken,
  passwordsMatch,
  rateLimitLogin,
  sessionCookie,
  sessionFromRequest,
  usingDefaultPassword,
} from "./auth";
import { storageKind } from "./db";
import { createGame, GameError, publicGame } from "./game";
import {
  deleteQuiz,
  duplicateQuiz,
  getQuiz,
  importQuizPayload,
  listQuizzes,
  saveNewQuiz,
  updateQuiz,
} from "./quizzes";
import { parseQuiz, QuizValidationError } from "./quiz-schema";

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function send(res: ServerResponse, status: number, body: unknown, extra?: Record<string, string>) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(payload),
    ...extra,
  });
  res.end(payload);
}

function readBody(req: IncomingMessage) {
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    const done = (value: string) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > 1_000_000) {
        fail(new HttpError(413, "That quiz is too large to import"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => done(Buffer.concat(chunks).toString("utf8")));
    req.on("error", fail);
  });
}

async function readJson(req: IncomingMessage) {
  const text = (await readBody(req)).trim();
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new HttpError(400, "That was not valid JSON. Check the commas and quotes.");
  }
}

function requireHost(req: IncomingMessage, res: ServerResponse) {
  if (sessionFromRequest(req)) return true;
  send(res, 401, { error: "Sign in as the host first" });
  return false;
}

export async function handleApi(req: IncomingMessage, res: ServerResponse) {
  const host = req.headers.host || "localhost";
  const url = new URL(req.url || "/", `http://${host}`);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = req.method || "GET";

  try {
    if (method === "GET" && path === "/api/health") {
      send(res, 200, { ok: true, storage: storageKind() });
      return;
    }

    if (method === "GET" && path === "/api/auth/me") {
      send(res, 200, {
        authenticated: sessionFromRequest(req),
        devPasswordHint: usingDefaultPassword() ? "thunderbird" : null,
      });
      return;
    }

    if (method === "POST" && path === "/api/auth/login") {
      if (!rateLimitLogin(clientIp(req))) {
        send(res, 429, { error: "Too many tries. Wait a few minutes and try again." });
        return;
      }
      const body = (await readJson(req)) as { password?: string };
      if (!passwordsMatch(String(body.password ?? ""))) {
        send(res, 401, { error: "Wrong password" });
        return;
      }
      send(res, 200, { ok: true }, { "set-cookie": sessionCookie(createSessionToken(), req) });
      return;
    }

    if (method === "POST" && path === "/api/auth/logout") {
      send(res, 200, { ok: true }, { "set-cookie": clearSessionCookie() });
      return;
    }

    if (path === "/api/quizzes" && method === "GET") {
      if (!requireHost(req, res)) return;
      send(res, 200, { quizzes: await listQuizzes() });
      return;
    }

    if (path === "/api/quizzes" && method === "POST") {
      if (!requireHost(req, res)) return;
      const quiz = await saveNewQuiz(parseQuiz(await readJson(req), { allowEmpty: true }));
      send(res, 201, { quiz });
      return;
    }

    if (path === "/api/quizzes/import" && method === "POST") {
      if (!requireHost(req, res)) return;
      const quizzes = await importQuizPayload(await readJson(req));
      send(res, 201, { quizzes });
      return;
    }

    const quizMatch = path.match(/^\/api\/quizzes\/([^/]+)$/);
    if (quizMatch) {
      if (!requireHost(req, res)) return;
      const id = decodeURIComponent(quizMatch[1]);
      if (method === "GET") {
        const quiz = await getQuiz(id);
        if (!quiz) {
          send(res, 404, { error: "Quiz not found" });
          return;
        }
        send(res, 200, { quiz });
        return;
      }
      if (method === "PUT") {
        const quiz = await updateQuiz(id, parseQuiz(await readJson(req), { allowEmpty: true }));
        if (!quiz) {
          send(res, 404, { error: "Quiz not found" });
          return;
        }
        send(res, 200, { quiz });
        return;
      }
      if (method === "DELETE") {
        if (!(await deleteQuiz(id))) {
          send(res, 404, { error: "Quiz not found" });
          return;
        }
        send(res, 200, { ok: true });
        return;
      }
    }

    const duplicateMatch = path.match(/^\/api\/quizzes\/([^/]+)\/duplicate$/);
    if (duplicateMatch && method === "POST") {
      if (!requireHost(req, res)) return;
      const quiz = await duplicateQuiz(decodeURIComponent(duplicateMatch[1]));
      if (!quiz) {
        send(res, 404, { error: "Quiz not found" });
        return;
      }
      send(res, 201, { quiz });
      return;
    }

    if (path === "/api/games" && method === "POST") {
      if (!requireHost(req, res)) return;
      const body = (await readJson(req)) as { quizId?: string };
      if (!body.quizId) throw new HttpError(400, "Choose a quiz to present");
      const game = await createGame(body.quizId);
      send(res, 201, game);
      return;
    }

    const gameMatch = path.match(/^\/api\/games\/(\d{6})$/);
    if (gameMatch && method === "GET") {
      if (!requireHost(req, res)) return;
      const game = publicGame(gameMatch[1]);
      if (!game) {
        send(res, 404, { error: "That game has ended" });
        return;
      }
      send(res, 200, { game });
      return;
    }

    send(res, 404, { error: "Not found" });
  } catch (error) {
    if (error instanceof HttpError || error instanceof QuizValidationError || error instanceof GameError) {
      send(res, error instanceof HttpError ? error.status : 400, { error: error.message });
      return;
    }
    console.error("[thunderquiz] api", error);
    if (!res.headersSent) send(res, 500, { error: "Something went wrong. Try again." });
  }
}
