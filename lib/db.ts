import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import sampleQuiz from "../examples/quant-guest-lectures.json";
import { parseQuiz, withQuestionIds } from "./quiz-schema";

const dataDir = process.env.DATA_DIR || path.join(process.cwd(), "data");
fs.mkdirSync(dataDir, { recursive: true });

export const dbPath = path.join(dataDir, "thunderquiz.sqlite");

export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS quizzes (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    course TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    questions TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS games (
    pin TEXT PRIMARY KEY,
    quiz_id TEXT,
    snapshot TEXT NOT NULL,
    phase TEXT NOT NULL,
    question_index INTEGER NOT NULL DEFAULT 0,
    question_started_at INTEGER,
    ended INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    pin TEXT NOT NULL,
    nickname TEXT NOT NULL,
    nickname_key TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    score INTEGER NOT NULL DEFAULT 0,
    connected INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    UNIQUE(pin, nickname_key)
  );
  CREATE TABLE IF NOT EXISTS answers (
    pin TEXT NOT NULL,
    player_id TEXT NOT NULL,
    question_index INTEGER NOT NULL,
    choice_index INTEGER NOT NULL,
    correct INTEGER NOT NULL,
    points INTEGER NOT NULL,
    response_ms INTEGER NOT NULL,
    PRIMARY KEY (pin, player_id, question_index)
  );
  CREATE INDEX IF NOT EXISTS idx_players_pin ON players(pin);
  CREATE INDEX IF NOT EXISTS idx_answers_lookup ON answers(pin, question_index);
`);

function seedIfEmpty() {
  const row = db.prepare("SELECT COUNT(*) AS count FROM quizzes").get() as { count: number };
  if (row.count > 0) return;
  const input = parseQuiz(sampleQuiz);
  const now = Date.now();
  db.prepare(
    `INSERT INTO quizzes (id, title, course, description, questions, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "quant-guest-lectures",
    input.title,
    input.course,
    input.description,
    JSON.stringify(withQuestionIds(input.questions)),
    now,
    now,
  );
  console.log("[thunderquiz] Seeded Quant Guest Lectures sample quiz");
}

seedIfEmpty();

export function purgeOldGames() {
  const now = Date.now();
  const hour = 60 * 60 * 1000;
  const stale = db
    .prepare(
      `SELECT pin FROM games
       WHERE (ended = 1 AND updated_at < ?)
          OR updated_at < ?`,
    )
    .all(now - 12 * hour, now - 24 * hour) as { pin: string }[];
  if (stale.length === 0) return;
  const removePlayers = db.prepare("DELETE FROM players WHERE pin = ?");
  const removeAnswers = db.prepare("DELETE FROM answers WHERE pin = ?");
  const removeGame = db.prepare("DELETE FROM games WHERE pin = ?");
  db.exec("BEGIN");
  try {
    for (const game of stale) {
      removeAnswers.run(game.pin);
      removePlayers.run(game.pin);
      removeGame.run(game.pin);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

purgeOldGames();
