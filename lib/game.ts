import { randomBytes, randomInt } from "node:crypto";
import type { Server, Socket } from "socket.io";
import { HOST_COOKIE, parseCookies, verifySessionToken } from "./auth";
import { styleChoices } from "./choices";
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

type Player = {
  id: string;
  pin: string;
  nickname: string;
  nicknameKey: string;
  token: string;
  score: number;
  connected: boolean;
  createdAt: number;
};

type Answer = {
  playerId: string;
  choiceIndex: number;
  correct: boolean;
  points: number;
  responseMs: number;
};

type LiveGame = {
  pin: string;
  snapshot: Snapshot;
  phase: Phase;
  questionIndex: number;
  questionStartedAt: number | null;
  ended: boolean;
  updatedAt: number;
  players: Player[];
  answers: Map<string, Answer>;
};

type SocketMeta = { pin: string; role: "host" | "player"; playerId?: string };

const games = new Map<string, LiveGame>();
const playersByToken = new Map<string, Player>();
const timers = new Map<string, NodeJS.Timeout>();
const earlyReveal = new Set<string>();
const hostSockets = new Map<string, Set<string>>();
const playerSockets = new Map<string, Map<string, string>>();
const socketMeta = new Map<string, SocketMeta>();

let io: Server | null = null;

class GameError extends Error {}

function answerKey(questionIndex: number, playerId: string) {
  return `${questionIndex}:${playerId}`;
}

function answersFor(game: LiveGame, questionIndex = game.questionIndex) {
  const prefix = `${questionIndex}:`;
  const answers: Answer[] = [];
  for (const [key, answer] of game.answers) {
    if (key.startsWith(prefix)) answers.push(answer);
  }
  return answers;
}

function standings(players: Player[], limit?: number): Standing[] {
  const { sorted, rankById } = rankPlayers(players);
  return (limit ? sorted.slice(0, limit) : sorted).map((player) => ({
    rank: rankById.get(player.id) ?? 0,
    nickname: player.nickname,
    score: player.score,
  }));
}

function questionView(game: LiveGame) {
  const question = game.snapshot.questions[game.questionIndex];
  if (!question) return null;
  return {
    index: game.questionIndex,
    total: game.snapshot.questions.length,
    text: question.text,
    timeLimitSeconds: question.timeLimitSeconds,
    startedAt: game.questionStartedAt ?? Date.now(),
    serverNow: Date.now(),
    choices: styleChoices(question.choices),
  };
}

function hostView(pin: string): HostState | null {
  const game = games.get(pin);
  if (!game || game.ended) return null;
  const question = game.snapshot.questions[game.questionIndex];
  const answers = answersFor(game);
  const answeredIds = new Set(answers.map((answer) => answer.playerId));
  const showAnswers = game.phase === "reveal" || game.phase === "leaderboard" || game.phase === "podium";
  return {
    role: "host",
    pin,
    phase: game.phase,
    quizTitle: game.snapshot.title,
    course: game.snapshot.course,
    description: game.snapshot.description,
    questionIndex: game.questionIndex,
    questionCount: game.snapshot.questions.length,
    players: game.players.map((player) => ({ nickname: player.nickname, connected: player.connected })),
    answeredCount: answers.length,
    unanswered:
      game.phase === "question"
        ? game.players.filter((player) => !answeredIds.has(player.id)).map((player) => player.nickname)
        : [],
    serverNow: Date.now(),
    question: question && (game.phase === "question" || game.phase === "reveal") ? questionView(game) : null,
    correctIndex: showAnswers && question ? question.correctIndex : null,
    counts:
      showAnswers && question
        ? question.choices.map((_, index) => answers.filter((answer) => answer.choiceIndex === index).length)
        : null,
    leaderboard: game.phase === "leaderboard" || game.phase === "podium" ? standings(game.players, 5) : [],
  };
}

function playerView(pin: string, playerId: string): PlayerState | null {
  const game = games.get(pin);
  if (!game || game.ended) return null;
  const player = game.players.find((item) => item.id === playerId);
  if (!player) return null;
  const { rankById } = rankPlayers(game.players);
  const question = game.snapshot.questions[game.questionIndex];
  const answer = game.answers.get(answerKey(game.questionIndex, playerId));
  return {
    role: "player",
    pin,
    playerId,
    nickname: player.nickname,
    phase: game.phase,
    score: player.score,
    rank: rankById.get(player.id) ?? game.players.length,
    playerCount: game.players.length,
    questionIndex: game.questionIndex,
    questionCount: game.snapshot.questions.length,
    serverNow: Date.now(),
    question: question && game.phase === "question" ? questionView(game) : null,
    lockedChoice: game.phase === "question" && answer ? answer.choiceIndex : null,
    reveal:
      game.phase === "reveal" && question
        ? {
            correct: answer?.correct ?? false,
            answered: Boolean(answer),
            points: answer?.points ?? 0,
            correctIndex: question.correctIndex,
            yourChoice: answer ? answer.choiceIndex : null,
            choices: styleChoices(question.choices),
            text: question.text,
          }
        : null,
    leaderboard: game.phase === "leaderboard" || game.phase === "podium" ? standings(game.players, 5) : [],
  };
}

function emitHost(pin: string) {
  if (!io) return;
  const view = hostView(pin);
  if (!view) return;
  for (const socketId of hostSockets.get(pin) ?? []) io.to(socketId).emit("state", view);
}

function emitPlayer(pin: string, playerId: string) {
  if (!io) return;
  const socketId = playerSockets.get(pin)?.get(playerId);
  if (!socketId) return;
  const view = playerView(pin, playerId);
  if (view) io.to(socketId).emit("state", view);
}

function emitPlayers(pin: string) {
  for (const playerId of playerSockets.get(pin)?.keys() ?? []) emitPlayer(pin, playerId);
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
  const game = games.get(pin);
  if (!game || game.phase !== "question") return;
  clearTimer(pin);
  for (const answer of answersFor(game)) {
    const player = game.players.find((item) => item.id === answer.playerId);
    if (player) player.score += answer.points;
  }
  game.phase = "reveal";
  game.updatedAt = Date.now();
  console.log(`[thunderquiz] ${pin} reveal q${game.questionIndex + 1}`);
  emitAll(pin);
}

function scheduleQuestionTimer(pin: string) {
  clearTimer(pin);
  const game = games.get(pin);
  if (!game || game.phase !== "question" || game.questionStartedAt == null) return;
  const question = game.snapshot.questions[game.questionIndex];
  if (!question) return;
  const delay = Math.max(0, game.questionStartedAt + question.timeLimitSeconds * 1000 - Date.now());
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
  const game = games.get(pin);
  if (!game || game.phase !== "question" || game.players.length === 0) return;
  const answered = new Set(answersFor(game).map((answer) => answer.playerId));
  if (!game.players.every((player) => answered.has(player.id))) return;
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

export async function createGame(quizId: string) {
  const quiz = await getQuiz(quizId);
  if (!quiz) throw new GameError("Quiz not found");
  if (quiz.questions.length === 0) throw new GameError("Add at least one question before presenting");
  let pin = "";
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = String(randomInt(100000, 1000000));
    if (!games.has(candidate)) {
      pin = candidate;
      break;
    }
  }
  if (!pin) throw new GameError("Could not create a PIN. Try again.");
  games.set(pin, {
    pin,
    snapshot: {
      title: quiz.title,
      course: quiz.course,
      description: quiz.description,
      questions: quiz.questions,
    },
    phase: "lobby",
    questionIndex: 0,
    questionStartedAt: null,
    ended: false,
    updatedAt: Date.now(),
    players: [],
    answers: new Map(),
  });
  console.log(`[thunderquiz] lobby ${pin} for ${quiz.title}`);
  return { pin, title: quiz.title };
}

export function publicGame(pin: string) {
  const game = games.get(pin);
  if (!game || game.ended) return null;
  return {
    pin,
    phase: game.phase,
    title: game.snapshot.title,
    course: game.snapshot.course,
    playerCount: game.players.length,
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
  if (existing?.role === "host" && existing.pin !== pin) hostSockets.get(existing.pin)?.delete(socket.id);
  socketMeta.set(socket.id, { pin, role: "host" });
  const set = hostSockets.get(pin) ?? new Set<string>();
  set.add(socket.id);
  hostSockets.set(pin, set);
}

function rememberPlayer(socket: Socket, player: Player) {
  const previous = socketMeta.get(socket.id);
  if (previous?.role === "player" && previous.playerId && previous.playerId !== player.id) {
    const map = playerSockets.get(previous.pin);
    if (map?.get(previous.playerId) === socket.id) map.delete(previous.playerId);
  }
  socketMeta.set(socket.id, { pin: player.pin, role: "player", playerId: player.id });
  const map = playerSockets.get(player.pin) ?? new Map<string, string>();
  const oldSocketId = map.get(player.id);
  if (oldSocketId && oldSocketId !== socket.id) {
    io?.to(oldSocketId).emit("problem", { message: "This nickname is open on another tab." });
  }
  map.set(player.id, socket.id);
  playerSockets.set(player.pin, map);
  player.connected = true;
}

function startQuestion(pin: string, index: number) {
  const game = games.get(pin);
  if (!game) throw new GameError("That game is gone");
  if (!game.snapshot.questions[index]) throw new GameError("That question is missing");
  game.phase = "question";
  game.questionIndex = index;
  game.questionStartedAt = Date.now();
  game.ended = false;
  game.updatedAt = Date.now();
  scheduleQuestionTimer(pin);
  console.log(`[thunderquiz] ${pin} question ${index + 1}/${game.snapshot.questions.length}`);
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
  const game = games.get(pin);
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
    const game = games.get(pin);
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
  const game = games.get(pin);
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
  const game = games.get(pin);
  if (!game || game.ended) return;
  if (game.phase === "reveal") {
    game.phase = "leaderboard";
    game.updatedAt = Date.now();
    emitAll(pin);
    return;
  }
  if (game.phase === "leaderboard") {
    if (game.questionIndex + 1 < game.snapshot.questions.length) {
      startQuestion(pin, game.questionIndex + 1);
      return;
    }
    game.phase = "podium";
    game.updatedAt = Date.now();
    console.log(`[thunderquiz] ${pin} podium`);
    emitAll(pin);
  }
}

function onHostEnd(socket: Socket, payload?: { pin?: string }) {
  const pin = hostPin(socket, payload);
  if (!pin) return;
  const game = games.get(pin);
  if (!game) return;
  clearTimer(pin);
  game.ended = true;
  for (const player of game.players) playersByToken.delete(player.token);
  for (const socketId of playerSockets.get(pin)?.values() ?? []) io?.to(socketId).emit("ended", { pin });
  for (const socketId of hostSockets.get(pin) ?? []) io?.to(socketId).emit("ended", { pin });
  console.log(`[thunderquiz] ${pin} ended`);
}

function sendJoined(socket: Socket, player: Player) {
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
  const game = games.get(pin);
  if (!game || game.ended) {
    socket.emit("problem", { message: "No game found for that PIN. Check the projector and try again." });
    return;
  }
  if (game.phase === "podium") {
    socket.emit("problem", { message: "That quiz just finished." });
    return;
  }
  if (game.players.length >= 50) {
    socket.emit("problem", { message: "This game is full." });
    return;
  }
  const key = nickname.toLocaleLowerCase();
  if (game.players.some((player) => player.nicknameKey === key)) {
    socket.emit("problem", {
      message: "That name is taken. Add a last initial so your professor can tell you apart.",
    });
    return;
  }
  const player: Player = {
    id: crypto.randomUUID(),
    pin,
    nickname,
    nicknameKey: key,
    token: randomBytes(24).toString("base64url"),
    score: 0,
    connected: true,
    createdAt: Date.now(),
  };
  game.players.push(player);
  playersByToken.set(player.token, player);
  if (game.phase === "question") cancelEarlyReveal(pin);
  rememberPlayer(socket, player);
  console.log(`[thunderquiz] ${pin} joined ${nickname}`);
  sendJoined(socket, player);
}

function onPlayerRejoin(socket: Socket, payload: { token?: string }) {
  const token = typeof payload?.token === "string" ? payload.token : "";
  const player = playersByToken.get(token);
  if (!player) {
    socket.emit("problem", { message: "This phone is not in a live game. Join with the PIN again." });
    socket.emit("cleared");
    return;
  }
  const game = games.get(player.pin);
  if (!game || game.ended) {
    playersByToken.delete(token);
    socket.emit("problem", { message: "That quiz is over." });
    socket.emit("cleared");
    return;
  }
  const unanswered = game.phase === "question" && !game.answers.has(answerKey(game.questionIndex, player.id));
  if (unanswered) cancelEarlyReveal(player.pin);
  rememberPlayer(socket, player);
  sendJoined(socket, player);
}

function onPlayerAnswer(socket: Socket, payload: { choiceIndex?: number }) {
  const meta = socketMeta.get(socket.id);
  if (!meta || meta.role !== "player" || !meta.playerId) {
    socket.emit("problem", { message: "Join the game before answering." });
    return;
  }
  const game = games.get(meta.pin);
  if (!game || game.phase !== "question" || game.questionStartedAt == null) {
    socket.emit("problem", { message: "That question is closed." });
    emitPlayer(meta.pin, meta.playerId);
    return;
  }
  const question = game.snapshot.questions[game.questionIndex];
  const choiceIndex = payload?.choiceIndex;
  if (
    !question ||
    typeof choiceIndex !== "number" ||
    !Number.isInteger(choiceIndex) ||
    choiceIndex < 0 ||
    choiceIndex >= question.choices.length
  ) {
    socket.emit("problem", { message: "Pick one of the colored answers." });
    return;
  }
  const key = answerKey(game.questionIndex, meta.playerId);
  const already = game.answers.has(key);
  if (!already) {
    const response = Math.min(
      question.timeLimitSeconds * 1000,
      Math.max(0, Date.now() - game.questionStartedAt),
    );
    const correct = choiceIndex === question.correctIndex;
    game.answers.set(key, {
      playerId: meta.playerId,
      choiceIndex,
      correct,
      points: pointsFor(response, question.timeLimitSeconds, correct),
      responseMs: response,
    });
  }
  emitPlayer(meta.pin, meta.playerId);
  emitHost(meta.pin);
  if (!already) maybeEarlyReveal(meta.pin);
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
  const game = games.get(meta.pin);
  const player = game?.players.find((item) => item.id === meta.playerId);
  if (player) player.connected = false;
  emitHost(meta.pin);
}

export function attachGame(server: Server) {
  io = server;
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
