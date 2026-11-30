import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { io } from "socket.io-client";

const port = 43991;
const base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "thunderquiz-"));
const root = path.resolve(import.meta.dirname, "..");

function startServer() {
  const child = spawn("npx", ["tsx", "server.ts"], {
    cwd: root,
    env: {
      ...process.env,
      QUIZ_ONLY: "1",
      PORT: String(port),
      DATA_DIR: dataDir,
      HOST_PASSWORD: "thunderbird",
      NODE_ENV: "development",
    },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout.on("data", (chunk) => {
    logs += chunk.toString();
  });
  child.stderr.on("data", (chunk) => {
    logs += chunk.toString();
  });
  return { child, logs: () => logs };
}

async function waitForHealth(child, logs) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode != null) throw new Error(`server exited\n${logs()}`);
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) return;
    } catch {
      // still booting
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`health check timed out\n${logs()}`);
}

function stop(child) {
  return new Promise((resolve) => {
    if (!child || child.exitCode != null) {
      resolve();
      return;
    }
    const finish = () => resolve();
    child.once("exit", finish);
    setTimeout(() => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // already gone
      }
      finish();
    }, 2000);
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      child.kill("SIGTERM");
    }
  });
}

function step(message) {
  console.log(`• ${message}`);
}

async function login() {
  const response = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: "thunderbird" }),
  });
  assert.equal(response.status, 200);
  const cookie = response.headers.get("set-cookie") || "";
  const token = /tq_host=([^;]+)/.exec(cookie)?.[1];
  assert.ok(token, "missing host cookie");
  return token;
}

const lastState = new WeakMap();

function connect(extra = {}) {
  const socket = io(base, { transports: ["websocket"], timeout: 8000, ...extra });
  socket.on("state", (state) => lastState.set(socket, state));
  return socket;
}

function waitFor(socket, predicate, timeout = 8000) {
  const current = lastState.get(socket);
  if (current && predicate(current)) return Promise.resolve(current);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off("state", onState);
      const latest = lastState.get(socket);
      reject(
        new Error(
          `timed out waiting for state; last phase=${latest?.phase ?? "none"} players=${latest?.players?.length ?? "n/a"}`,
        ),
      );
    }, timeout);
    const onState = (state) => {
      if (predicate(state)) {
        clearTimeout(timer);
        socket.off("state", onState);
        resolve(state);
      }
    };
    socket.on("state", onState);
  });
}

const session = startServer();
try {
  await waitForHealth(session.child, session.logs);

  const wrong = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: "nope" }),
  });
  assert.equal(wrong.status, 401);

  const token = await login();
  const auth = { cookie: `tq_host=${token}` };

  const library = await fetch(`${base}/api/quizzes`, { headers: auth });
  assert.equal(library.status, 200);
  const { quizzes } = await library.json();
  const sample = quizzes.find((quiz) => quiz.course === "Quant Guest Lectures");
  assert.ok(sample, "seed quiz missing");
  assert.equal(sample.questionCount, 8);

  const imported = await fetch(`${base}/api/quizzes/import`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({
      title: "Speed check",
      course: "COMM 3507 Sports PR",
      questions: [
        {
          text: "First question?",
          choices: ["Alpha", "Beta", "Gamma", "Delta"],
          correctIndex: 0,
          timeLimitSeconds: 20,
        },
        {
          text: "Second question?",
          choices: ["Yes", "No"],
          correct: "Yes",
          timeLimitSeconds: 15,
        },
      ],
    }),
  });
  const importedText = await imported.text();
  assert.equal(imported.status, 201, importedText);
  const importedBody = JSON.parse(importedText);
  const speedQuiz = importedBody.quizzes[0];

  const badImport = await fetch(`${base}/api/quizzes/import`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ title: "Broken", course: "COMM 4504", questions: [{ text: "Q", choices: ["Only one"], correctIndex: 0 }] }),
  });
  assert.equal(badImport.status, 400);

  const created = await fetch(`${base}/api/games`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ quizId: speedQuiz.id }),
  });
  assert.equal(created.status, 201);
  const { pin } = await created.json();
  assert.match(pin, /^\d{6}$/);

  const host = connect({ extraHeaders: { cookie: `tq_host=${token}` } });
  const hostReady = waitFor(host, (state) => state.role === "host" && state.pin === pin && state.phase === "lobby");
  host.on("connect", () => host.emit("host:resume", { pin }));
  const lobby = await hostReady;
  step("host lobby open");
  assert.equal(lobby.players.length, 0);

  const names = ["Maya", "Jordan", "Sam", "Riley"];
  const players = [];
  for (const nickname of names) {
    const socket = connect();
    const joined = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`join timed out for ${nickname}`)), 5000);
      socket.once("joined", (info) => {
        clearTimeout(timer);
        resolve(info);
      });
      socket.once("problem", (problem) => {
        clearTimeout(timer);
        reject(new Error(problem.message));
      });
    });
    socket.on("connect", () => socket.emit("player:join", { pin, nickname }));
    const info = await joined;
    players.push({ socket, ...info });
  }

  step("four players joined");
  const duplicate = connect();
  const duplicateError = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("duplicate nickname produced no error")), 5000);
    duplicate.once("problem", (problem) => {
      clearTimeout(timer);
      resolve(problem);
    });
  });
  if (duplicate.connected) duplicate.emit("player:join", { pin, nickname: "maya" });
  else duplicate.on("connect", () => duplicate.emit("player:join", { pin, nickname: "maya" }));
  const duplicateProblem = await duplicateError;
  assert.match(duplicateProblem.message, /taken/i);
  duplicate.close();

  const lobbyFull = await waitFor(host, (state) => state.players.length === 4);
  assert.deepEqual(
    lobbyFull.players.map((player) => player.nickname),
    names,
  );

  host.emit("host:start", { pin });
  await waitFor(host, (state) => state.phase === "question" && state.questionIndex === 0);
  await Promise.all(players.map((player) => waitFor(player.socket, (state) => state.phase === "question")));

  const plans = [
    { player: players[0], choiceIndex: 0, delay: 30 },
    { player: players[1], choiceIndex: 0, delay: 1500 },
    { player: players[2], choiceIndex: 2, delay: 80 },
    { player: players[3], choiceIndex: 1, delay: 200 },
  ];
  await Promise.all(
    plans.map(
      (plan) =>
        new Promise((resolve) => {
          setTimeout(() => {
            plan.player.socket.emit("player:answer", { choiceIndex: plan.choiceIndex });
            resolve();
          }, plan.delay);
        }),
    ),
  );

  step("answers sent");
  const reveal = await waitFor(host, (state) => state.phase === "reveal", 6000);
  assert.equal(reveal.correctIndex, 0);
  assert.deepEqual(reveal.counts, [2, 1, 1, 0]);

  const maya = await waitFor(players[0].socket, (state) => state.phase === "reveal");
  const jordan = await waitFor(players[1].socket, (state) => state.phase === "reveal");
  const sam = await waitFor(players[2].socket, (state) => state.phase === "reveal");
  assert.equal(maya.reveal.correct, true);
  assert.equal(jordan.reveal.correct, true);
  assert.equal(sam.reveal.correct, false);
  assert.ok(maya.reveal.points > jordan.reveal.points, `${maya.reveal.points} should beat ${jordan.reveal.points}`);
  assert.equal(sam.reveal.points, 0);
  assert.equal(maya.score, maya.reveal.points);

  host.emit("host:next", { pin });
  const board = await waitFor(host, (state) => state.phase === "leaderboard");
  assert.equal(board.leaderboard[0].nickname, "Maya");
  assert.ok(board.leaderboard[0].score > board.leaderboard[1].score);

  const mayaScore = maya.score;
  players[0].socket.close();
  const rejoined = connect();
  const rejoinState = waitFor(rejoined, (state) => state.role === "player" && state.nickname === "Maya");
  rejoined.on("connect", () => rejoined.emit("player:rejoin", { token: players[0].token }));
  const back = await rejoinState;
  assert.equal(back.score, mayaScore);
  players[0].socket = rejoined;

  host.emit("host:next", { pin });
  await waitFor(host, (state) => state.phase === "question" && state.questionIndex === 1);
  players[0].socket.emit("player:answer", { choiceIndex: 0 });
  for (const player of players.slice(1)) {
    player.socket.emit("player:answer", { choiceIndex: 1 });
  }
  await waitFor(host, (state) => state.phase === "reveal" && state.questionIndex === 1, 6000);
  host.emit("host:next", { pin });
  await waitFor(host, (state) => state.phase === "leaderboard" && state.questionIndex === 1);
  host.emit("host:next", { pin });
  const podium = await waitFor(host, (state) => state.phase === "podium");
  assert.equal(podium.leaderboard[0].nickname, "Maya");
  assert.ok(podium.leaderboard[0].score > mayaScore);

  host.close();
  for (const player of players) player.socket.close();

  await stop(session.child);
  const restarted = startServer();
  try {
    await waitForHealth(restarted.child, restarted.logs);
    const again = await fetch(`${base}/api/quizzes`, { headers: auth });
    const body = await again.json();
    assert.ok(body.quizzes.some((quiz) => quiz.id === speedQuiz.id));
    assert.ok(body.quizzes.some((quiz) => quiz.course === "Quant Guest Lectures"));

    const longQuiz = await fetch(`${base}/api/quizzes`, {
      method: "POST",
      headers: { cookie: `tq_host=${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        title: "Reconnect",
        course: "Quant Guest Lectures",
        questions: [
          {
            text: "A fear-based message is which kind of variable when the researcher changes it?",
            choices: ["Independent variable", "Dependent variable"],
            correctIndex: 0,
            timeLimitSeconds: 90,
          },
        ],
      }),
    });
    assert.equal(longQuiz.status, 201);
    const longBody = await longQuiz.json();
    const token2 = await login();
    const created2 = await fetch(`${base}/api/games`, {
      method: "POST",
      headers: { cookie: `tq_host=${token2}`, "content-type": "application/json" },
      body: JSON.stringify({ quizId: longBody.quiz.id }),
    });
    const game2 = await created2.json();
    const host2 = connect({ extraHeaders: { cookie: `tq_host=${token2}` } });
    host2.on("connect", () => host2.emit("host:resume", { pin: game2.pin }));
    await waitFor(host2, (state) => state.phase === "lobby");
  const late = connect();
  const joined = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Casey did not join")), 5000);
    late.once("joined", (info) => {
      clearTimeout(timer);
      resolve(info);
    });
  });
  if (late.connected) late.emit("player:join", { pin: game2.pin, nickname: "Casey" });
  else late.on("connect", () => late.emit("player:join", { pin: game2.pin, nickname: "Casey" }));
    const info = await joined;
    host2.emit("host:start", { pin: game2.pin });
    await waitFor(late, (state) => state.phase === "question");
    late.close();
    host2.close();
    await stop(restarted.child);

    const third = startServer();
    try {
      await waitForHealth(third.child, third.logs);
      const returning = connect();
      const restored = waitFor(returning, (state) => state.phase === "question" && state.nickname === "Casey");
      returning.on("connect", () => returning.emit("player:rejoin", { token: info.token }));
      const restoredState = await restored;
      assert.equal(restoredState.questionCount, 1);
      assert.match(restoredState.question.text, /fear-based/);
      assert.equal(restoredState.nickname, "Casey");
      returning.close();
    } finally {
      await stop(third.child);
    }
  } finally {
    await stop(restarted.child);
  }

  console.log("simulation passed");
} catch (error) {
  console.error(session.logs());
  throw error;
} finally {
  await stop(session.child);
  fs.rmSync(dataDir, { recursive: true, force: true });
}
