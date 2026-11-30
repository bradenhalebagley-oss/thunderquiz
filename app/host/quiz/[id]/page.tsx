"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { HostFrame } from "@/components/host-frame";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, api } from "@/lib/api-client";
import { QuizValidationError, parseQuiz } from "@/lib/quiz-schema";
import type { Quiz, QuizSummary } from "@/lib/types";

type DraftQuestion = {
  text: string;
  choices: string[];
  correctIndex: number;
  timeLimitSeconds: number;
};

const blankQuestion = (): DraftQuestion => ({
  text: "",
  choices: ["", ""],
  correctIndex: 0,
  timeLimitSeconds: 20,
});

export default function QuizEditorPage() {
  return (
    <Suspense fallback={<main className="flex min-h-dvh items-center justify-center bg-[#f4f1ec] font-bold text-neutral-950">Loading quiz…</main>}>
      <QuizEditor />
    </Suspense>
  );
}

function QuizEditor() {
  const params = useParams<{ id: string }>();
  return (
    <HostFrame>
      <Editor id={params.id} />
    </HostFrame>
  );
}

function Editor({ id }: { id: string }) {
  const router = useRouter();
  const isNew = id === "new";
  const [title, setTitle] = useState("");
  const [course, setCourse] = useState("");
  const [description, setDescription] = useState("");
  const [questions, setQuestions] = useState<DraftQuestion[]>([blankQuestion()]);
  const [courses, setCourses] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(!isNew);

  useEffect(() => {
    api<{ quizzes: QuizSummary[] }>("/api/quizzes")
      .then((data) => setCourses([...new Set(data.quizzes.map((quiz) => quiz.course))]))
      .catch(() => undefined);
    if (isNew) return;
    api<{ quiz: Quiz }>(`/api/quizzes/${id}`)
      .then((data) => {
        setTitle(data.quiz.title);
        setCourse(data.quiz.course);
        setDescription(data.quiz.description);
        setQuestions(
          data.quiz.questions.length
            ? data.quiz.questions.map((question) => ({
                text: question.text,
                choices: question.choices,
                correctIndex: question.correctIndex,
                timeLimitSeconds: question.timeLimitSeconds,
              }))
            : [blankQuestion()],
        );
      })
      .catch((caught) => setError(caught instanceof Error ? caught.message : "Could not open that quiz"))
      .finally(() => setLoading(false));
  }, [id, isNew]);

  function updateQuestion(index: number, next: DraftQuestion) {
    setQuestions((current) => current.map((question, i) => (i === index ? next : question)));
  }

  async function save() {
    setError("");
    setSaved("");
    let payload;
    try {
      payload = {
        title,
        course,
        description,
        questions: questions.map((question, index) => {
          const choices: string[] = [];
          let correctIndex = -1;
          question.choices.forEach((choice, choiceIndex) => {
            const text = choice.trim();
            if (!text) return;
            if (choiceIndex === question.correctIndex) correctIndex = choices.length;
            choices.push(text);
          });
          if (correctIndex < 0) {
            throw new QuizValidationError(`Question ${index + 1} needs the correct choice filled in`);
          }
          return { ...question, choices, correctIndex };
        }),
      };
      parseQuiz(payload, { allowEmpty: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Check the quiz and try again");
      return;
    }
    setPending(true);
    try {
      if (isNew) {
        const data = await api<{ quiz: Quiz }>("/api/quizzes", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        router.replace(`/host/quiz/${data.quiz.id}`);
        setSaved("Quiz created");
      } else {
        await api(`/api/quizzes/${id}`, { method: "PUT", body: JSON.stringify(payload) });
        setSaved("Saved");
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save");
    } finally {
      setPending(false);
    }
  }

  if (loading) return <p className="font-semibold">Loading quiz…</p>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-black">{isNew ? "New quiz" : "Edit quiz"}</h1>
        <p className="mt-2 text-neutral-600">Mark the correct choice, then save. Present it from the library.</p>
      </div>
      <div className="grid gap-4 rounded-2xl bg-white p-4 ring-1 ring-neutral-200 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="title">Title</Label>
          <Input id="title" value={title} onChange={(event) => setTitle(event.target.value)} className="h-11 bg-white text-base" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="course">Course</Label>
          <Input
            id="course"
            list="courses"
            value={course}
            onChange={(event) => setCourse(event.target.value)}
            placeholder="COMM 4504 Health Communication"
            className="h-11 bg-white text-base"
          />
          <datalist id="courses">
            {courses.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="description">Description</Label>
          <Textarea
            id="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="min-h-20 bg-white text-base"
          />
        </div>
      </div>

      {questions.map((question, index) => (
        <QuestionCard
          key={index}
          index={index}
          question={question}
          total={questions.length}
          onChange={(next) => updateQuestion(index, next)}
          onMove={(direction) => {
            setQuestions((current) => {
              const copy = [...current];
              const target = index + direction;
              if (target < 0 || target >= copy.length) return current;
              const [item] = copy.splice(index, 1);
              copy.splice(target, 0, item);
              return copy;
            });
          }}
          onRemove={() => setQuestions((current) => current.filter((_, i) => i !== index))}
        />
      ))}

      <Button
        type="button"
        variant="outline"
        className="h-11 bg-white"
        onClick={() => setQuestions((current) => [...current, blankQuestion()])}
      >
        Add question
      </Button>

      {error ? (
        <p className="rounded-xl bg-[#e21b3c] px-3 py-2 text-sm font-bold text-white" role="alert">
          {error}
        </p>
      ) : null}
      {saved ? <p className="font-bold text-[#1f7a32]">{saved}</p> : null}
      <div className="sticky bottom-4 flex justify-end">
        <Button
          type="button"
          disabled={pending}
          onClick={() => void save()}
          className="h-12 bg-[#c41230] px-6 text-base font-black text-white hover:bg-[#a30f28]"
        >
          {pending ? "Saving…" : "Save quiz"}
        </Button>
      </div>
    </div>
  );
}

function QuestionCard({
  index,
  question,
  total,
  onChange,
  onMove,
  onRemove,
}: {
  index: number;
  question: DraftQuestion;
  total: number;
  onChange: (next: DraftQuestion) => void;
  onMove: (direction: number) => void;
  onRemove: () => void;
}) {
  return (
    <section className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-black">Question {index + 1}</h2>
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-9 bg-white" disabled={index === 0} onClick={() => onMove(-1)}>
            Up
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-9 bg-white"
            disabled={index === total - 1}
            onClick={() => onMove(1)}
          >
            Down
          </Button>
          <Button type="button" variant="destructive" className="h-9" onClick={onRemove}>
            Remove
          </Button>
        </div>
      </div>
      <Label className="mt-4" htmlFor={`q-${index}`}>
        Prompt
      </Label>
      <Textarea
        id={`q-${index}`}
        value={question.text}
        onChange={(event) => onChange({ ...question, text: event.target.value })}
        className="mt-2 min-h-24 bg-white text-base"
      />
      <fieldset className="mt-4 space-y-2">
        <legend className="text-sm font-medium">Choices — select the correct one</legend>
        {question.choices.map((choice, choiceIndex) => (
          <div key={choiceIndex} className="flex items-center gap-2">
            <input
              type="radio"
              name={`correct-${index}`}
              checked={question.correctIndex === choiceIndex}
              onChange={() => onChange({ ...question, correctIndex: choiceIndex })}
              aria-label={`Mark choice ${choiceIndex + 1} correct`}
              className="size-5 accent-[#c41230]"
            />
            <Input
              value={choice}
              onChange={(event) => {
                const choices = [...question.choices];
                choices[choiceIndex] = event.target.value;
                onChange({ ...question, choices });
              }}
              placeholder={`Choice ${choiceIndex + 1}`}
              className="h-11 bg-white text-base"
            />
            {question.choices.length > 2 ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  const choices = question.choices.filter((_, i) => i !== choiceIndex);
                  onChange({
                    ...question,
                    choices,
                    correctIndex: Math.min(question.correctIndex, choices.length - 1),
                  });
                }}
              >
                Remove
              </Button>
            ) : null}
          </div>
        ))}
        {question.choices.length < 4 ? (
          <Button
            type="button"
            variant="outline"
            className="bg-white"
            onClick={() => onChange({ ...question, choices: [...question.choices, ""] })}
          >
            Add choice
          </Button>
        ) : null}
      </fieldset>
      <div className="mt-4 flex items-center gap-3">
        <Label htmlFor={`time-${index}`}>Seconds</Label>
        <Input
          id={`time-${index}`}
          type="number"
          min={5}
          max={120}
          value={question.timeLimitSeconds}
          onChange={(event) => onChange({ ...question, timeLimitSeconds: Number(event.target.value) })}
          className="h-11 w-28 bg-white text-base"
        />
        <span className="text-sm text-neutral-500">20 seconds is the usual pace.</span>
      </div>
    </section>
  );
}
