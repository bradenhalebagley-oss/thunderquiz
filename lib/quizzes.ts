import { db } from "./db";
import { parseQuiz, QuizValidationError, withQuestionIds } from "./quiz-schema";
import type { Question, Quiz, QuizInput, QuizSummary } from "./types";

type QuizRow = {
  id: string;
  title: string;
  course: string;
  description: string;
  questions: string;
  created_at: number;
  updated_at: number;
};

function toQuiz(row: QuizRow): Quiz {
  return {
    id: row.id,
    title: row.title,
    course: row.course,
    description: row.description,
    questions: JSON.parse(row.questions) as Question[],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listQuizzes(): QuizSummary[] {
  const rows = db
    .prepare(
      `SELECT id, title, course, description, questions, updated_at
       FROM quizzes ORDER BY course COLLATE NOCASE, updated_at DESC`,
    )
    .all() as (QuizRow & { questions: string })[];
  return rows.map((row) => {
    const questions = JSON.parse(row.questions) as Question[];
    return {
      id: row.id,
      title: row.title,
      course: row.course,
      description: row.description,
      questionCount: questions.length,
      updatedAt: row.updated_at,
    };
  });
}

export function getQuiz(id: string) {
  const row = db.prepare("SELECT * FROM quizzes WHERE id = ?").get(id) as QuizRow | undefined;
  return row ? toQuiz(row) : null;
}

export function saveNewQuiz(input: QuizInput) {
  const now = Date.now();
  const id = crypto.randomUUID();
  const questions = withQuestionIds(input.questions);
  db.prepare(
    `INSERT INTO quizzes (id, title, course, description, questions, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, input.title, input.course, input.description, JSON.stringify(questions), now, now);
  return getQuiz(id)!;
}

export function updateQuiz(id: string, input: QuizInput) {
  const existing = getQuiz(id);
  if (!existing) return null;
  const questions = withQuestionIds(input.questions, existing.questions);
  db.prepare(
    `UPDATE quizzes
     SET title = ?, course = ?, description = ?, questions = ?, updated_at = ?
     WHERE id = ?`,
  ).run(input.title, input.course, input.description, JSON.stringify(questions), Date.now(), id);
  return getQuiz(id);
}

export function deleteQuiz(id: string) {
  const result = db.prepare("DELETE FROM quizzes WHERE id = ?").run(id);
  return result.changes > 0;
}

export function duplicateQuiz(id: string) {
  const existing = getQuiz(id);
  if (!existing) return null;
  const copy: QuizInput = {
    title: `${existing.title} (copy)`.slice(0, 120),
    course: existing.course,
    description: existing.description,
    questions: existing.questions.map(({ text, choices, correctIndex, timeLimitSeconds }) => ({
      text,
      choices,
      correctIndex,
      timeLimitSeconds,
    })),
  };
  return saveNewQuiz(copy);
}

export function importQuizPayload(payload: unknown) {
  const items = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && Array.isArray((payload as { quizzes?: unknown }).quizzes)
      ? (payload as { quizzes: unknown[] }).quizzes
      : [payload];
  if (items.length === 0) throw new QuizValidationError("Paste a quiz JSON object");
  if (items.length > 20) throw new QuizValidationError("Import up to 20 quizzes at a time");
  return items.map((item) => saveNewQuiz(parseQuiz(item)));
}
