import assert from "node:assert/strict";
import test from "node:test";
import { QuizValidationError, cleanNickname, cleanPin, parseQuiz } from "../lib/quiz-schema.ts";

const quiz = {
  title: "Warm-up",
  course: "COMM 4504 Health Communication",
  questions: [
    {
      text: "Which variable is measured?",
      choices: ["Dependent variable", "Independent variable"],
      correct: "Dependent variable",
    },
  ],
};

test("parses a quiz that names the correct choice", () => {
  const parsed = parseQuiz(quiz);
  assert.equal(parsed.questions[0].correctIndex, 0);
  assert.equal(parsed.questions[0].timeLimitSeconds, 20);
  assert.equal(parsed.course, "COMM 4504 Health Communication");
});

test("rejects a correct answer that is not one of the choices", () => {
  assert.throws(
    () =>
      parseQuiz({
        ...quiz,
        questions: [{ ...quiz.questions[0], correct: "Neither" }],
      }),
    QuizValidationError,
  );
});

test("nicknames and pins are classroom-sized", () => {
  assert.equal(cleanNickname("  Ana  López "), "Ana López");
  assert.throws(() => cleanNickname(""));
  assert.equal(cleanPin("123 456"), "123456");
  assert.throws(() => cleanPin("12345"));
});
