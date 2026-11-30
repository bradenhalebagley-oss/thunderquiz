"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HostFrame } from "@/components/host-frame";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/lib/api-client";
import { clearHostPin, loadHostPin, rememberHostPin } from "@/lib/player-session";
import type { QuizSummary } from "@/lib/types";

export default function LibraryPage() {
  return (
    <HostFrame
      action={
        <Button
          nativeButton={false}
          render={<Link href="/host/import" />}
          className="h-10 bg-white"
          variant="outline"
        >
          Import JSON
        </Button>
      }
    >
      <Library />
    </HostFrame>
  );
}

function Library() {
  const router = useRouter();
  const [quizzes, setQuizzes] = useState<QuizSummary[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState("");
  const [pendingDelete, setPendingDelete] = useState<QuizSummary | null>(null);
  const [live, setLive] = useState<{ pin: string; title: string } | null>(null);

  async function load() {
    const data = await api<{ quizzes: QuizSummary[] }>("/api/quizzes");
    setQuizzes(data.quizzes);
  }

  useEffect(() => {
    let cancelled = false;
    api<{ quizzes: QuizSummary[] }>("/api/quizzes")
      .then((data) => {
        if (!cancelled) setQuizzes(data.quizzes);
      })
      .catch((caught) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not load quizzes");
      });
    const pin = loadHostPin();
    if (pin) {
      api<{ game: { pin: string; title: string } }>(`/api/games/${pin}`)
        .then((data) => {
          if (!cancelled) setLive(data.game);
        })
        .catch(() => clearHostPin());
    }
    return () => {
      cancelled = true;
    };
  }, []);

  const groups = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    const filtered = (quizzes ?? []).filter((quiz) => {
      if (!needle) return true;
      return `${quiz.course} ${quiz.title} ${quiz.description}`.toLocaleLowerCase().includes(needle);
    });
    const map = new Map<string, QuizSummary[]>();
    for (const quiz of filtered) {
      const list = map.get(quiz.course) ?? [];
      list.push(quiz);
      map.set(quiz.course, list);
    }
    return [...map.entries()];
  }, [query, quizzes]);

  async function present(quiz: QuizSummary) {
    setBusy(quiz.id);
    setError("");
    try {
      const game = await api<{ pin: string }>("/api/games", {
        method: "POST",
        body: JSON.stringify({ quizId: quiz.id }),
      });
      rememberHostPin(game.pin);
      router.push(`/host/live/${game.pin}`);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not start the game");
      setBusy("");
    }
  }

  async function duplicate(quiz: QuizSummary) {
    setError("");
    try {
      await api(`/api/quizzes/${quiz.id}/duplicate`, { method: "POST" });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not duplicate");
    }
  }

  async function remove(quiz: QuizSummary) {
    setError("");
    try {
      await api(`/api/quizzes/${quiz.id}`, { method: "DELETE" });
      setPendingDelete(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete");
    }
  }

  return (
    <div>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-black">Quiz library</h1>
          <p className="mt-2 max-w-xl text-neutral-600">
            Quizzes stay grouped by course. Present opens the lobby on this screen — keep it on the projector.
          </p>
        </div>
        <Button
          nativeButton={false}
          render={<Link href="/host/quiz/new" />}
          className="h-11 bg-[#c41230] px-4 font-bold text-white hover:bg-[#a30f28]"
        >
          New quiz
        </Button>
      </div>

      {live ? (
        <Link
          href={`/host/live/${live.pin}`}
          className="mt-6 block rounded-2xl bg-[#10131a] px-4 py-4 font-bold text-white"
        >
          Return to the live game for {live.title} · PIN {live.pin}
        </Link>
      ) : null}

      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search by course or title"
        className="mt-6 h-11 bg-white text-base"
      />
      {error ? (
        <p className="mt-4 rounded-xl bg-[#e21b3c] px-3 py-2 text-sm font-bold text-white" role="alert">
          {error}
        </p>
      ) : null}

      {quizzes === null ? <p className="mt-8 font-semibold">Loading quizzes…</p> : null}
      {quizzes && groups.length === 0 ? (
        <p className="mt-8 text-neutral-600">No quizzes match. Create one or import JSON from your assistant.</p>
      ) : null}

      <div className="mt-8 space-y-8">
        {groups.map(([course, items]) => (
          <section key={course}>
            <h2 className="text-sm font-black tracking-[0.16em] text-neutral-500 uppercase">{course}</h2>
            <div className="mt-3 grid gap-3">
              {items.map((quiz) => (
                <Card key={quiz.id} className="bg-white">
                  <CardHeader>
                    <CardTitle className="text-xl font-black">{quiz.title}</CardTitle>
                    <CardDescription>
                      {quiz.description || "No description"} · {quiz.questionCount}{" "}
                      {quiz.questionCount === 1 ? "question" : "questions"}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{quiz.course}</Badge>
                    <div className="ml-auto flex flex-wrap gap-2">
                      <Button
                        className="h-10 bg-[#c41230] font-bold text-white hover:bg-[#a30f28]"
                        disabled={busy === quiz.id || quiz.questionCount === 0}
                        onClick={() => void present(quiz)}
                      >
                        {busy === quiz.id ? "Opening…" : "Present"}
                      </Button>
                      <Button
                        variant="outline"
                        className="h-10 bg-white"
                        nativeButton={false}
                        render={<Link href={`/host/quiz/${quiz.id}`} />}
                      >
                        Edit
                      </Button>
                      <Button variant="outline" className="h-10 bg-white" onClick={() => void duplicate(quiz)}>
                        Duplicate
                      </Button>
                      <Button variant="destructive" className="h-10" onClick={() => setPendingDelete(quiz)}>
                        Delete
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        ))}
      </div>

      <AlertDialog open={pendingDelete != null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {pendingDelete?.title}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the quiz from the library. A game already on the projector keeps its own copy.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-[#c41230] text-white hover:bg-[#a30f28]"
              onClick={() => pendingDelete && void remove(pendingDelete)}
            >
              Delete quiz
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
