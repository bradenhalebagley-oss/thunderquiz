import { quizStore, type QuizRow } from "./db";
import { parseQuiz, QuizValidationError, withQuestionIds } from "./quiz-schema";
import type { Question, Quiz, QuizInput, QuizSummary } from "./types";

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

function toSummary(quiz: Quiz): QuizSummary {
  return {
    id: quiz.id,
    title: quiz.title,
    course: quiz.course,
    description: quiz.description,
    questionCount: quiz.questions.length,
    updatedAt: quiz.updatedAt,
  };
}

export async function listQuizzes() {
  const rows = await quizStore().list();
  return rows.map((row) => toSummary(toQuiz(row)));
}

export async function getQuiz(id: string) {
  const row = await quizStore().get(id);
  return row ? toQuiz(row) : null;
}

export async function saveNewQuiz(input: QuizInput) {
  const now = Date.now();
  const row: QuizRow = {
    id: crypto.randomUUID(),
    title: input.title,
    course: input.course,
    description: input.description,
    questions: JSON.stringify(withQuestionIds(input.questions)),
    created_at: now,
    updated_at: now,
  };
  await quizStore().insert(row);
  return toQuiz(row);
}

export async function updateQuiz(id: string, input: QuizInput) {
  const existing = await getQuiz(id);
  if (!existing) return null;
  const row: QuizRow = {
    id,
    title: input.title,
    course: input.course,
    description: input.description,
    questions: JSON.stringify(withQuestionIds(input.questions, existing.questions)),
    created_at: existing.createdAt,
    updated_at: Date.now(),
  };
  const saved = await quizStore().update(row);
  return saved ? toQuiz(row) : null;
}

export async function deleteQuiz(id: string) {
  return quizStore().remove(id);
}

export async function duplicateQuiz(id: string) {
  const existing = await getQuiz(id);
  if (!existing) return null;
  return saveNewQuiz({
    title: `${existing.title} (copy)`.slice(0, 120),
    course: existing.course,
    description: existing.description,
    questions: existing.questions.map(({ text, choices, correctIndex, timeLimitSeconds }) => ({
      text,
      choices,
      correctIndex,
      timeLimitSeconds,
    })),
  });
}

export async function importQuizPayload(payload: unknown) {
  const items = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && Array.isArray((payload as { quizzes?: unknown }).quizzes)
      ? (payload as { quizzes: unknown[] }).quizzes
      : [payload];
  if (items.length === 0) throw new QuizValidationError("Paste a quiz JSON object");
  if (items.length > 20) throw new QuizValidationError("Import up to 20 quizzes at a time");
  const quizzes: Quiz[] = [];
  for (const item of items) {
    quizzes.push(await saveNewQuiz(parseQuiz(item)));
  }
  return quizzes;
}
