import type { Question, QuestionInput, QuizInput } from "./types";

const TITLE_MAX = 120;
const COURSE_MAX = 80;
const DESCRIPTION_MAX = 400;
const QUESTION_MAX = 320;
const CHOICE_MAX = 140;
const MAX_QUESTIONS = 40;

export class QuizValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QuizValidationError";
  }
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new QuizValidationError(`${label} must be a JSON object`);
  }
  return value as Record<string, unknown>;
}

function requiredText(value: unknown, label: string, max: number) {
  if (typeof value !== "string") throw new QuizValidationError(`${label} must be text`);
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) throw new QuizValidationError(`${label} is required`);
  if (text.length > max) throw new QuizValidationError(`${label} must be ${max} characters or fewer`);
  return text;
}

function optionalText(value: unknown, label: string, max: number) {
  if (value == null || value === "") return "";
  if (typeof value !== "string") throw new QuizValidationError(`${label} must be text`);
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length > max) throw new QuizValidationError(`${label} must be ${max} characters or fewer`);
  return text;
}

export function parseQuestion(value: unknown, position: number): QuestionInput {
  const label = `Question ${position}`;
  const record = asRecord(value, label);
  const text = requiredText(record.text ?? record.prompt, `${label} text`, QUESTION_MAX);
  if (!Array.isArray(record.choices)) {
    throw new QuizValidationError(`${label} needs a choices array`);
  }
  if (record.choices.length < 2 || record.choices.length > 4) {
    throw new QuizValidationError(`${label} needs 2 to 4 choices`);
  }
  const choices = record.choices.map((choice, index) =>
    requiredText(choice, `${label} choice ${index + 1}`, CHOICE_MAX),
  );
  const lowered = choices.map((choice) => choice.toLocaleLowerCase());
  if (new Set(lowered).size !== lowered.length) {
    throw new QuizValidationError(`${label} has two choices with the same text`);
  }

  let correctIndex: number | null = null;
  if (record.correctIndex != null && record.correctIndex !== "") {
    const index = Number(record.correctIndex);
    if (!Number.isInteger(index) || index < 0 || index >= choices.length) {
      throw new QuizValidationError(
        `${label} correctIndex must be 0 through ${choices.length - 1}`,
      );
    }
    correctIndex = index;
  } else if (typeof record.correct === "string") {
    const wanted = record.correct.replace(/\s+/g, " ").trim().toLocaleLowerCase();
    const found = lowered.indexOf(wanted);
    if (found === -1) {
      throw new QuizValidationError(`${label} correct answer must match one of the choices exactly`);
    }
    correctIndex = found;
  } else if (typeof record.correct === "number") {
    if (!Number.isInteger(record.correct) || record.correct < 0 || record.correct >= choices.length) {
      throw new QuizValidationError(`${label} correct must be a choice index or the choice text`);
    }
    correctIndex = record.correct;
  }
  if (correctIndex == null) {
    throw new QuizValidationError(`${label} needs correctIndex or correct`);
  }

  const rawLimit = record.timeLimitSeconds ?? record.timeLimit ?? record.seconds ?? 20;
  const timeLimitSeconds = Number(rawLimit);
  if (!Number.isInteger(timeLimitSeconds) || timeLimitSeconds < 5 || timeLimitSeconds > 120) {
    throw new QuizValidationError(`${label} time limit must be a whole number from 5 to 120 seconds`);
  }

  return { text, choices, correctIndex, timeLimitSeconds };
}

export function parseQuiz(value: unknown, options?: { allowEmpty?: boolean }): QuizInput {
  const record = asRecord(value, "Quiz");
  const title = requiredText(record.title, "Title", TITLE_MAX);
  const course = requiredText(record.course ?? record.class ?? record.label, "Course", COURSE_MAX);
  const description = optionalText(record.description, "Description", DESCRIPTION_MAX);
  if (!Array.isArray(record.questions)) {
    throw new QuizValidationError("Questions must be an array");
  }
  if (record.questions.length > MAX_QUESTIONS) {
    throw new QuizValidationError(`A quiz can have at most ${MAX_QUESTIONS} questions`);
  }
  if (!options?.allowEmpty && record.questions.length === 0) {
    throw new QuizValidationError("Add at least one question");
  }
  const questions = record.questions.map((question, index) => parseQuestion(question, index + 1));
  return { title, course, description, questions };
}

export function withQuestionIds(questions: QuestionInput[], existing?: Question[]): Question[] {
  return questions.map((question, index) => ({
    ...question,
    id: existing?.[index]?.id ?? crypto.randomUUID(),
  }));
}

export function cleanNickname(input: unknown) {
  if (typeof input !== "string") throw new Error("Enter a nickname");
  const name = input.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (name.length < 1 || name.length > 16) {
    throw new Error("Nicknames need 1 to 16 characters");
  }
  if (!/^[\p{L}\p{N}][\p{L}\p{N} '`._-]*$/u.test(name)) {
    throw new Error("Use letters and numbers in your nickname");
  }
  return name;
}

export function cleanPin(input: unknown) {
  const pin = String(input ?? "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(pin)) throw new Error("The PIN is the 6 digits on the projector");
  return pin;
}
