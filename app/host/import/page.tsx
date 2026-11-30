"use client";

import { useState } from "react";
import Link from "next/link";
import { HostFrame } from "@/components/host-frame";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import sample from "@/examples/quant-guest-lectures.json";
import { ApiError, api } from "@/lib/api-client";
import type { Quiz } from "@/lib/types";

const example = JSON.stringify(sample, null, 2);

export default function ImportPage() {
  return (
    <HostFrame>
      <Importer />
    </HostFrame>
  );
}

function Importer() {
  const [text, setText] = useState(example);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<Quiz[]>([]);
  const [pending, setPending] = useState(false);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setText(await file.text());
    setError("");
    setCreated([]);
  }

  async function submit() {
    setError("");
    setCreated([]);
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      setError("That is not valid JSON. Check the commas and quotes.");
      return;
    }
    setPending(true);
    try {
      const data = await api<{ quizzes: Quiz[] }>("/api/quizzes/import", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setCreated(data.quizzes);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not import");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-3xl font-black">Import a quiz</h1>
        <p className="mt-2 max-w-2xl text-neutral-600">
          Paste a quiz, or a list of quizzes. Import always creates a new copy, so it will not overwrite one you already have.
          Each question needs 2 to 4 choices and either <code>correctIndex</code> (starting at 0) or <code>correct</code> set to the exact choice text.
          <code> timeLimitSeconds</code> is optional and defaults to 20.
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="json">Quiz JSON</Label>
        <Textarea
          id="json"
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="min-h-96 bg-white font-mono text-sm"
          spellCheck={false}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          disabled={pending}
          onClick={() => void submit()}
          className="h-11 bg-[#c41230] px-4 font-bold text-white hover:bg-[#a30f28]"
        >
          {pending ? "Importing…" : "Import quiz"}
        </Button>
        <label className="text-sm font-bold">
          <span className="mr-2">Or choose a file</span>
          <input
            type="file"
            accept="application/json,.json"
            className="text-sm"
            onChange={(event) => void onFile(event.target.files?.[0])}
          />
        </label>
      </div>
      {error ? (
        <p className="rounded-xl bg-[#e21b3c] px-3 py-2 text-sm font-bold text-white" role="alert">
          {error}
        </p>
      ) : null}
      {created.length > 0 ? (
        <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200">
          <p className="font-bold text-[#1f7a32]">Imported {created.length === 1 ? "1 quiz" : `${created.length} quizzes`}.</p>
          <ul className="mt-2 space-y-1">
            {created.map((quiz) => (
              <li key={quiz.id}>
                <Link href={`/host/quiz/${quiz.id}`} className="font-bold underline">
                  {quiz.course}: {quiz.title}
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/host" className="mt-3 inline-block font-bold underline">
            Back to the library
          </Link>
        </div>
      ) : null}
    </div>
  );
}
