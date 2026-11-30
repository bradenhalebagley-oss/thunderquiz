import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Pool } from "pg";
import sampleQuiz from "../examples/quant-guest-lectures.json";
import { databaseHost, postgresPoolConfig } from "./postgres-config";
import { parseQuiz, withQuestionIds } from "./quiz-schema";

export type QuizRow = {
  id: string;
  title: string;
  course: string;
  description: string;
  questions: string;
  created_at: number;
  updated_at: number;
};

type QuizStore = {
  kind: "postgres" | "sqlite";
  label: string;
  list(): Promise<QuizRow[]>;
  get(id: string): Promise<QuizRow | null>;
  insert(row: QuizRow): Promise<void>;
  update(row: QuizRow): Promise<boolean>;
  remove(id: string): Promise<boolean>;
};

const QUIZ_TABLE = `
  CREATE TABLE IF NOT EXISTS quizzes (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    course TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    questions TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
  )
`;

let store: QuizStore | null = null;

export function storageKind() {
  return store?.kind ?? "starting";
}

export function storageLabel() {
  return store?.label ?? "not ready";
}

export async function initDatabase() {
  if (store) return store;
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (process.env.NODE_ENV === "production" && !databaseUrl) {
    throw new Error(
      "DATABASE_URL is required in production. Render's free disk is erased whenever the service sleeps, so quizzes live in Postgres.",
    );
  }
  store = databaseUrl ? await openPostgres(databaseUrl) : openSqlite();
  await seedIfEmpty(store);
  console.log(`[thunderquiz] Quiz storage: ${store.label}`);
  return store;
}

export function quizStore() {
  if (!store) throw new Error("Database is not ready");
  return store;
}

function normalize(row: QuizRow): QuizRow {
  return {
    ...row,
    questions: typeof row.questions === "string" ? row.questions : JSON.stringify(row.questions),
    created_at: Number(row.created_at),
    updated_at: Number(row.updated_at),
  };
}

async function openPostgres(connectionString: string): Promise<QuizStore> {
  const pool = new Pool(postgresPoolConfig(connectionString));
  await pool.query(QUIZ_TABLE);
  return {
    kind: "postgres",
    label: `postgres ${databaseHost(connectionString)}`,
    async list() {
      const result = await pool.query<QuizRow>(
        `SELECT id, title, course, description, questions, created_at, updated_at
         FROM quizzes
         ORDER BY lower(course), updated_at DESC`,
      );
      return result.rows.map(normalize);
    },
    async get(id) {
      const result = await pool.query<QuizRow>("SELECT * FROM quizzes WHERE id = $1", [id]);
      return result.rows[0] ? normalize(result.rows[0]) : null;
    },
    async insert(row) {
      await pool.query(
        `INSERT INTO quizzes (id, title, course, description, questions, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [row.id, row.title, row.course, row.description, row.questions, row.created_at, row.updated_at],
      );
    },
    async update(row) {
      const result = await pool.query(
        `UPDATE quizzes
         SET title = $1, course = $2, description = $3, questions = $4, updated_at = $5
         WHERE id = $6`,
        [row.title, row.course, row.description, row.questions, row.updated_at, row.id],
      );
      return (result.rowCount ?? 0) > 0;
    },
    async remove(id) {
      const result = await pool.query("DELETE FROM quizzes WHERE id = $1", [id]);
      return (result.rowCount ?? 0) > 0;
    },
  };
}

function openSqlite(): QuizStore {
  const dataDir = process.env.DATA_DIR || path.join(process.cwd(), "data");
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, "thunderquiz.sqlite");
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  db.exec(QUIZ_TABLE);
  return {
    kind: "sqlite",
    label: `sqlite ${dbPath}`,
    async list() {
      return (
        db
          .prepare(
            `SELECT id, title, course, description, questions, created_at, updated_at
             FROM quizzes
             ORDER BY lower(course), updated_at DESC`,
          )
          .all() as QuizRow[]
      ).map(normalize);
    },
    async get(id) {
      const row = db.prepare("SELECT * FROM quizzes WHERE id = ?").get(id) as QuizRow | undefined;
      return row ? normalize(row) : null;
    },
    async insert(row) {
      db.prepare(
        `INSERT INTO quizzes (id, title, course, description, questions, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(row.id, row.title, row.course, row.description, row.questions, row.created_at, row.updated_at);
    },
    async update(row) {
      const result = db
        .prepare(
          `UPDATE quizzes
           SET title = ?, course = ?, description = ?, questions = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(row.title, row.course, row.description, row.questions, row.updated_at, row.id);
      return result.changes > 0;
    },
    async remove(id) {
      const result = db.prepare("DELETE FROM quizzes WHERE id = ?").run(id);
      return result.changes > 0;
    },
  };
}

async function seedIfEmpty(current: QuizStore) {
  const existing = await current.list();
  if (existing.length > 0) return;
  const input = parseQuiz(sampleQuiz);
  const now = Date.now();
  await current.insert({
    id: "quant-guest-lectures",
    title: input.title,
    course: input.course,
    description: input.description,
    questions: JSON.stringify(withQuestionIds(input.questions)),
    created_at: now,
    updated_at: now,
  });
  console.log("[thunderquiz] Seeded Quant Guest Lectures sample quiz");
}
