import { randomBytes, randomInt } from "node:crypto";
import type { Server, Socket } from "socket.io";
import { styleChoices } from "./choices";
import { db } from "./db";
import { verifySessionToken, parseCookies, HOST_COOKIE } from "./auth";
import { getQuiz } from "./quizzes";
import { cleanNickname, cleanPin } from "./quiz-schema";
import { pointsFor, rankPlayers } from "./scoring";
import type { HostState, Phase, PlayerState, Question, Standing } from "./types";

type Snapshot = {
  title: string;
  course: string;
  description: string;
  questions: Question[];
};

type GameRow = {
  pin: string;
  quiz_id: string | null;
  snapshot: string;
  phase: Phase;
  question_index: number;
  question_started_at: number | null;
  ended: number;
  created_at: number;
  updated_at: number;
};

type PlayerRow = {
  id: string;
  pin: string;
  nickname: string;
  nickname_key: string;
  token: string;
  score: number;
  connected: number;
  created_at: number;
};

type AnswerRow = {
  pin: string;
  player_id: string;
  question_index: number;
  choice_index: number;
  correct: number;
  points: number;
  response_ms: number;
};

type SocketMeta = { pin: string; role: "host" | "player"; playerId?: string };

const timers = new Map<string, NodeJS.Timeout>();
const earlyReveal = new Set<string>();
const hostSockets = new Map<string, Set<string>>();
const playerSockets = new Map<string, Map<string, string>>();
const socketMeta = new Map<string, SocketMeta>();

let io: Server | null = null;

class GameError extends Error {}

function gameRow(pin: string) {
  return db.prepare("SELECT * FROM games WHERE pin = ?").get(pin) as GameRow | undefined;
}

function snapshotOf(game: GameRow): Snapshot {
  return JSON.parse(game.snapshot) as Snapshot;
}

function playersOf(pin: string) {
  return db
    .prepare("SELECT * FROM players WHERE pin = ? ORDER BY created_at ASC")
    .all(pin) as PlayerRow[];
}

function answersOf(pin: string, questionIndex: number) {
  return db
    .prepare("SELECT * FROM answers WHERE pin = ? AND question_index = ?")
    .all(pin, questionIndex) as AnswerRow[];
}

function touch(pin: string, extra?: { phase?: Phase; questionIndex?: number; startedAt?: number | null; ended?: number }) {
  const game = gameRow(pin);
  if (!game) return;
  db.prepare(
    `UPDATE games
     SET phase = ?, question_index = ?, question_started_at = ?, ended = ?, updated_at = ?
     WHERE pin = ?`,
  ).run(
    extra?.phase ?? game.phase,
    extra?.questionIndex ?? game.question_index,
    extra && "startedAt" in extra ? (extra.startedAt ?? null) : game.question_started_at,
    extra?.ended ?? game.ended,
    Date.now(),
    pin,
  );
}

function standings(players: PlayerRow[], limit?: number): Standing[] {
  const { sorted, rankById } = rankPlayers(players);
  const rows = (limit ? sorted.slice(0, limit) : sorted).map((player) => ({
    rank: rankById.get(player.id) ?? 0,
    nickname: player.nickname,
    score: player.score,
  }));
  return rows;
}

function hostView(pin: string): HostState | null {
  const game = gameRow(pin);
  if (!game) return null;
  const snap = snapshotOf(game);
  const players = playersOf(pin);
  const showAnswers = game.phase === "reveal" || game.phase === "leaderboard" || game.phase === "podium";
  const question = snap.questions[game.question_index];
  const answers = question ? answersOf(pin, game.question_index) : [];
  const answeredIds = new Set(answers.map((answer) => answer.player_id));
  const counts =
    showAnswers && question
      ? question.choices.map((_, index) => answers.filter((answer) => answer.choice_index === index).length)
      : null;
  const leaderboard =
    game.phase === "leaderboard" || game.phase === "podium" ? standings(players, 5) : [];
  return {
    role: "host",
    pin,
    phase: game.phase,
    quizTitle: snap.title,
    course: snap.course,
    description: snap.description,
    questionIndex: game.question_index,
    questionCount: snap.questions.length,
    players: players.map((player) => ({ nickname: player.nickname, connected: player.connected === 1 })),
    answeredCount: answers.length,
    unanswered:
      game.phase === "question"
        ? players.filter((player) => !answeredIds.has(player.id)).map((player) => player.nickname)
        : [],
    serverNow: Date.now(),
    question:
      question && (game.phase === "question" || game.phase === "reveal")
        ? {
            index: game.question_index,
            total: snap.questions.length,
            text: question.text,
            timeLimitSeconds: question.timeLimitSeconds,
            startedAt: game.question_started_at ?? Date.now(),
            serverNow: Date.now(),
            choices: styleChoices(question.choices),
          }
        : null,
    correctIndex: showAnswers && question ? question.correctIndex : null,
    counts,
    leaderboard,
  };
}

function playerView(pin: string, playerId: string): PlayerState | null {
  const game = gameRow(pin);
  if (!game) return null;
  const snap = snapshotOf(game);
  const players = playersOf(pin);
  const player = players.find((item) => item.id === playerId);
  if (!player) return null;
  const { rankById } = rankPlayers(players);
  const question = snap.questions[game.question_index];
  const answer = question
    ? (db
        .prepare(
          "SELECT * FROM answers WHERE pin = ? AND player_id = ? AND question_index = ?",
        )
        .get(pin, playerId, game.question_index) as AnswerRow | undefined)
    : undefined;
  const revealPhase = game.phase === "reveal";
  const leaderboard =
    game.phase === "leaderboard" || game.phase === "podium" ? standings(players, 5) : [];
  return {
    role: "player",
    pin,
    playerId,
    nickname: player.nickname,
    phase: game.phase,
    score: player.score,
    rank: rankById.get(player.id) ?? players.length,
    playerCount: players.length,
    questionIndex: game.question_index,
    questionCount: snap.questions.length,
    serverNow: Date.now(),
    question:
      question && game.phase === "question"
        ? {
            index: game.question_index,
            total: snap.questions.length,
            text: question.text,
            timeLimitSeconds: question.timeLimitSeconds,
            startedAt: game.question_started_at ?? Date.now(),
            serverNow: Date.now(),
            choices: styleChoices(question.choices),
          }
        : null,
    lockedChoice: game.phase === "question" && answer ? answer.choice_index : null,
    reveal:
      revealPhase && question
        ? {
            correct: answer ? answer.correct === 1 : false,
            answered: Boolean(answer),
            points: answer?.points ?? 0,
            correctIndex: question.correctIndex,
            yourChoice: answer ? answer.choice_index : null,
            choices: styleChoices(question.choices),
            text: question.text,
          }
        : null,
    leaderboard,
  };
}

function emitHost(pin: string) {
  if (!io) return;
  const view = hostView(pin);
  if (!view) return;
  for (const socketId of hostSockets.get(pin) ?? []) {
    io.to(socketId).emit("state", view);
  }
}

function emitPlayer(pin: string, playerId: string) {
  if (!io) return;
  const socketId = playerSockets.get(pin)?.get(playerId);
  if (!socketId) return;
  const view = playerView(pin, playerId);
  if (view) io.to(socketId).emit("state", view);
}

function emitPlayers(pin: string) {
  for (const playerId of playerSockets.get(pin)?.keys() ?? []) {
    emitPlayer(pin, playerId);
  }
}

function emitAll(pin: string) {
  emitHost(pin);
  emitPlayers(pin);
}

function clearTimer(pin: string) {
  const timer = timers.get(pin);
  if (timer) clearTimeout(timer);
  timers.delete(pin);
  earlyReveal.delete(pin);
}

function reveal(pin: string) {
  const game = gameRow(pin);
  if (!game || game.phase !== "question") return;
  clearTimer(pin);
  const answers = answersOf(pin, game.question_index);
  db.exec("BEGIN");
  try {
    const current = gameRow(pin);
    if (!current || current.phase !== "question") {
      db.exec("ROLLBACK");
      return;
    }
    const add = db.prepare("UPDATE players SET score = score + ? WHERE id = ?");
    for (const answer of answers) add.run(answer.points, answer.player_id);
    db.prepare(
      `UPDATE games SET phase = 'reveal', ended = 0, updated_at = ? WHERE pin = ?`,
    ).run(Date.now(), pin);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  console.log(`[thunderquiz] ${pin} reveal q${game.question_index + 1}`);
  emitAll(pin);
}

function scheduleQuestionTimer(pin: string) {
  clearTimer(pin);
  const game = gameRow(pin);
  if (!game || game.phase !== "question") return;
  const question = snapshotOf(game).questions[game.question_index];
  if (!question || game.question_started_at == null) return;
  const endAt = game.question_started_at + question.timeLimitSeconds * 1000;
  const delay = Math.max(0, endAt - Date.now());
  timers.set(
    pin,
    setTimeout(() => {
      try {
        reveal(pin);
      } catch (error) {
        console.error("[thunderquiz] reveal failed", error);
      }
    }, delay),
  );
}

function maybeEarlyReveal(pin: string) {
  const game = gameRow(pin);
  if (!game || game.phase !== "question") return;
  const players = playersOf(pin);
  if (players.length === 0) return;
  const answered = new Set(answersOf(pin, game.question_index).map((answer) => answer.player_id));
  if (!players.every((player) => answered.has(player.id))) return;
  clearTimer(pin);
  earlyReveal.add(pin);
  timers.set(
    pin,
    setTimeout(() => {
      earlyReveal.delete(pin);
      try {
        reveal(pin);
      } catch (error) {
        console.error("[thunderquiz] early reveal failed", error);
      }
    }, 700),
  );
}

function cancelEarlyReveal(pin: string) {
  if (!earlyReveal.has(pin)) return;
  scheduleQuestionTimer(pin);
}

export function createGame(quizId: string) {
  const quiz = getQuiz(quizId);
  if (!quiz) throw new GameError("Quiz not found");
  if (quiz.questions.length === 0) {
    throw new GameError("Add at least one question before presenting");
  }
  const snapshot: Snapshot = {
    title: quiz.title,
    course: quiz.course,
    description: quiz.description,
    questions: quiz.questions,
  };
  let pin = "";
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = String(randomInt(100000, 1000000));
    if (!gameRow(candidate)) {
      pin = candidate;
      break;
    }
  }
  if (!pin) throw new GameError("Could not create a PIN. Try again.");
  const now = Date.now();
  db.prepare(
    `INSERT INTO games (pin, quiz_id, snapshot, phase, question_index, question_started_at, ended, created_at, updated_at)
     VALUES (?, ?, ?, 'lobby', 0, NULL, 0, ?, ?)`,
  ).run(pin, quiz.id, JSON.stringify(snapshot), now, now);
  console.log(`[thunderquiz] lobby ${pin} for ${quiz.title}`);
  return { pin, title: quiz.title };
}

export function publicGame(pin: string) {
  const game = gameRow(pin);
  if (!game || game.ended) return null;
  const snap = snapshotOf(game);
  return {
    pin,
    phase: game.phase,
    title: snap.title,
    course: snap.course,
    playerCount: playersOf(pin).length,
  };
}

function requireHost(socket: Socket) {
  const token = parseCookies(socket.handshake.headers.cookie)[HOST_COOKIE];
  if (!verifySessionToken(token)) {
    socket.emit("problem", { message: "Host sign-in expired. Sign in again on this computer." });
    return false;
  }
  return true;
}

function rememberHost(socket: Socket, pin: string) {
  const existing = socketMeta.get(socket.id);
  if (existing?.role === "host" && existing.pin !== pin) {
    hostSockets.get(existing.pin)?.delete(socket.id);
  }
  socketMeta.set(socket.id, { pin, role: "host" });
  const set = hostSockets.get(pin) ?? new Set<string>();
  set.add(socket.id);
  hostSockets.set(pin, set);
}

function rememberPlayer(socket: Socket, pin: string, playerId: string) {
  const previous = socketMeta.get(socket.id);
  if (previous?.role === "player" && previous.playerId && previous.playerId !== playerId) {
    const map = playerSockets.get(previous.pin);
    if (map?.get(previous.playerId) === socket.id) map.delete(previous.playerId);
  }
  socketMeta.set(socket.id, { pin, role: "player", playerId });
  const map = playerSockets.get(pin) ?? new Map<string, string>();
  const oldSocketId = map.get(playerId);
  if (oldSocketId && oldSocketId !== socket.id) {
    io?.to(oldSocketId).emit("problem", { message: "This nickname is open on another tab." });
  }
  map.set(playerId, socket.id);
  playerSockets.set(pin, map);
  db.prepare("UPDATE players SET connected = 1 WHERE id = ?").run(playerId);
}

function startQuestion(pin: string, index: number) {
  const game = gameRow(pin);
  if (!game) throw new GameError("That game is gone");
  const questions = snapshotOf(game).questions;
  if (!questions[index]) throw new GameError("That question is missing");
  const startedAt = Date.now();
  touch(pin, { phase: "question", questionIndex: index, startedAt, ended: 0 });
  scheduleQuestionTimer(pin);
  console.log(`[thunderquiz] ${pin} question ${index + 1}/${questions.length}`);
  emitAll(pin);
}

function onHostResume(socket: Socket, payload: { pin?: string }) {
  if (!requireHost(socket)) return;
  let pin = "";
  try {
    pin = cleanPin(payload?.pin);
  } catch (error) {
    socket.emit("problem", { message: error instanceof Error ? error.message : "Bad PIN" });
    return;
  }
  const game = gameRow(pin);
  if (!game || game.ended) {
    socket.emit("problem", { message: "That game has ended. Present the quiz again from the library." });
    return;
  }
  rememberHost(socket, pin);
  const view = hostView(pin);
  if (view) socket.emit("state", view);
}

function hostPin(socket: Socket, payload?: { pin?: string }) {
  if (!requireHost(socket)) return null;
  const meta = socketMeta.get(socket.id);
  if (meta?.role === "host") return meta.pin;
  if (!payload?.pin) return null;
  try {
    const pin = cleanPin(payload.pin);
    const game = gameRow(pin);
    if (!game || game.ended) {
      socket.emit("problem", { message: "That game has ended. Present the quiz again from the library." });
      return null;
    }
    rememberHost(socket, pin);
    return pin;
  } catch (error) {
    socket.emit("problem", { message: error instanceof Error ? error.message : "Bad PIN" });
    return null;
  }
}

function onHostStart(socket: Socket, payload?: { pin?: string }) {
  const pin = hostPin(socket, payload);
  if (!pin) return;
  const game = gameRow(pin);
  if (!game || game.ended) return;
  if (game.phase !== "lobby") {
    emitHost(pin);
    return;
  }
  startQuestion(pin, 0);
}

function onHostSkip(socket: Socket, payload?: { pin?: string }) {
  const pin = hostPin(socket, payload);
  if (!pin) return;
  reveal(pin);
}

function onHostNext(socket: Socket, payload?: { pin?: string }) {
  const pin = hostPin(socket, payload);
  if (!pin) return;
  const game = gameRow(pin);
  if (!game || game.ended) return;
  if (game.phase === "reveal") {
    touch(pin, { phase: "leaderboard" });
    emitAll(pin);
    return;
  }
  if (game.phase === "leaderboard") {
    const total = snapshotOf(game).questions.length;
    if (game.question_index + 1 < total) {
      startQuestion(pin, game.question_index + 1);
      return;
    }
    touch(pin, { phase: "podium" });
    console.log(`[thunderquiz] ${pin} podium`);
    emitAll(pin);
  }
}

function onHostEnd(socket: Socket, payload?: { pin?: string }) {
  const pin = hostPin(socket, payload);
  if (!pin) return;
  clearTimer(pin);
  touch(pin, { ended: 1 });
  for (const socketId of playerSockets.get(pin)?.values() ?? []) {
    io?.to(socketId).emit("ended", { pin });
  }
  for (const socketId of hostSockets.get(pin) ?? []) {
    io?.to(socketId).emit("ended", { pin });
  }
  console.log(`[thunderquiz] ${pin} ended`);
}

function sendJoined(socket: Socket, player: PlayerRow) {
  socket.emit("joined", {
    token: player.token,
    playerId: player.id,
    nickname: player.nickname,
    pin: player.pin,
  });
  const view = playerView(player.pin, player.id);
  if (view) socket.emit("state", view);
  emitHost(player.pin);
}

function onPlayerJoin(socket: Socket, payload: { pin?: string; nickname?: string }) {
  let pin = "";
  let nickname = "";
  try {
    pin = cleanPin(payload?.pin);
    nickname = cleanNickname(payload?.nickname);
  } catch (error) {
    socket.emit("problem", { message: error instanceof Error ? error.message : "Could not join" });
    return;
  }
  const game = gameRow(pin);
  if (!game || game.ended) {
    socket.emit("problem", { message: "No game found for that PIN. Check the projector and try again." });
    return;
  }
  if (game.phase === "podium") {
    socket.emit("problem", { message: "That quiz just finished." });
    return;
  }
  const count = playersOf(pin).length;
  if (count >= 50) {
    socket.emit("problem", { message: "This game is full." });
    return;
  }
  const key = nickname.toLocaleLowerCase();
  const existing = db
    .prepare("SELECT * FROM players WHERE pin = ? AND nickname_key = ?")
    .get(pin, key) as PlayerRow | undefined;
  if (existing) {
    socket.emit("problem", {
      message: "That name is taken. Add a last initial so your professor can tell you apart.",
    });
    return;
  }
  const player: PlayerRow = {
    id: crypto.randomUUID(),
    pin,
    nickname,
    nickname_key: key,
    token: randomBytes(24).toString("base64url"),
    score: 0,
    connected: 1,
    created_at: Date.now(),
  };
  try {
    db.prepare(
      `INSERT INTO players (id, pin, nickname, nickname_key, token, score, connected, created_at)
       VALUES (?, ?, ?, ?, ?, 0, 1, ?)`,
    ).run(player.id, pin, nickname, key, player.token, player.created_at);
  } catch {
    socket.emit("problem", { message: "That name is taken. Try another." });
    return;
  }
  if (game.phase === "question") cancelEarlyReveal(pin);
  rememberPlayer(socket, pin, player.id);
  console.log(`[thunderquiz] ${pin} joined ${nickname}`);
  sendJoined(socket, player);
}

function onPlayerRejoin(socket: Socket, payload: { token?: string }) {
  const token = typeof payload?.token === "string" ? payload.token : "";
  const player = db.prepare("SELECT * FROM players WHERE token = ?").get(token) as PlayerRow | undefined;
  if (!player) {
    socket.emit("problem", { message: "This phone is not in a live game. Join with the PIN again." });
    socket.emit("cleared");
    return;
  }
  const game = gameRow(player.pin);
  if (!game || game.ended) {
    socket.emit("problem", { message: "That quiz is over." });
    socket.emit("cleared");
    return;
  }
  const unanswered =
    game.phase === "question" &&
    !db
      .prepare("SELECT 1 AS ok FROM answers WHERE pin = ? AND player_id = ? AND question_index = ?")
      .get(player.pin, player.id, game.question_index);
  if (unanswered) cancelEarlyReveal(player.pin);
  rememberPlayer(socket, player.pin, player.id);
  sendJoined(socket, player);
}

function onPlayerAnswer(socket: Socket, payload: { choiceIndex?: number }) {
  const meta = socketMeta.get(socket.id);
  if (!meta || meta.role !== "player" || !meta.playerId) {
    socket.emit("problem", { message: "Join the game before answering." });
    return;
  }
  const game = gameRow(meta.pin);
  if (!game || game.phase !== "question" || game.question_started_at == null) {
    socket.emit("problem", { message: "That question is closed." });
    emitPlayer(meta.pin, meta.playerId);
    return;
  }
  const question = snapshotOf(game).questions[game.question_index];
  const choiceIndex = payload?.choiceIndex;
  if (
    typeof choiceIndex !== "number" ||
    !Number.isInteger(choiceIndex) ||
    choiceIndex < 0 ||
    choiceIndex >= question.choices.length
  ) {
    socket.emit("problem", { message: "Pick one of the colored answers." });
    return;
  }
  const response = Math.min(
    question.timeLimitSeconds * 1000,
    Math.max(0, Date.now() - game.question_started_at),
  );
  const correct = choiceIndex === question.correctIndex;
  const points = pointsFor(response, question.timeLimitSeconds, correct);
  const result = db
    .prepare(
      `INSERT INTO answers (pin, player_id, question_index, choice_index, correct, points, response_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(pin, player_id, question_index) DO NOTHING`,
    )
    .run(meta.pin, meta.playerId, game.question_index, choiceIndex, correct ? 1 : 0, points, response);
  emitPlayer(meta.pin, meta.playerId);
  emitHost(meta.pin);
  if (result.changes > 0) maybeEarlyReveal(meta.pin);
}

function onDisconnect(socket: Socket) {
  const meta = socketMeta.get(socket.id);
  socketMeta.delete(socket.id);
  if (!meta) return;
  if (meta.role === "host") {
    hostSockets.get(meta.pin)?.delete(socket.id);
    return;
  }
  if (!meta.playerId) return;
  const map = playerSockets.get(meta.pin);
  if (map?.get(meta.playerId) !== socket.id) return;
  map.delete(meta.playerId);
  db.prepare("UPDATE players SET connected = 0 WHERE id = ?").run(meta.playerId);
  emitHost(meta.pin);
}

export function resumeLiveGames() {
  const games = db
    .prepare("SELECT pin FROM games WHERE ended = 0 AND phase = 'question'")
    .all() as { pin: string }[];
  for (const game of games) {
    const players = playersOf(game.pin);
    const row = gameRow(game.pin);
    if (!row) continue;
    const answered = new Set(answersOf(game.pin, row.question_index).map((answer) => answer.player_id));
    if (players.length > 0 && players.every((player) => answered.has(player.id))) {
      reveal(game.pin);
      continue;
    }
    scheduleQuestionTimer(game.pin);
  }
  if (games.length > 0) {
    console.log(`[thunderquiz] Resumed ${games.length} live question timer${games.length === 1 ? "" : "s"}`);
  }
}

export function attachGame(server: Server) {
  io = server;
  resumeLiveGames();
  server.on("connection", (socket) => {
    socket.on("host:resume", (payload) => guard(() => onHostResume(socket, payload)));
    socket.on("host:start", (payload) => guard(() => onHostStart(socket, payload)));
    socket.on("host:skip", (payload) => guard(() => onHostSkip(socket, payload)));
    socket.on("host:next", (payload) => guard(() => onHostNext(socket, payload)));
    socket.on("host:end", (payload) => guard(() => onHostEnd(socket, payload)));
    socket.on("player:join", (payload) => guard(() => onPlayerJoin(socket, payload)));
    socket.on("player:rejoin", (payload) => guard(() => onPlayerRejoin(socket, payload)));
    socket.on("player:answer", (payload) => guard(() => onPlayerAnswer(socket, payload)));
    socket.on("disconnect", () => guard(() => onDisconnect(socket)));
  });
}

function guard(fn: () => void) {
  try {
    fn();
  } catch (error) {
    console.error("[thunderquiz]", error);
  }
}

export { GameError };
