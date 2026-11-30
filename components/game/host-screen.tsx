"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Wordmark } from "@/components/brand";
import { ChoiceButton, choiceGridClass } from "@/components/game/choice-button";
import { TimerRing, useRemaining } from "@/components/game/timer-ring";
import { formatPin, formatScore, joinUrl } from "@/lib/format";
import type { HostState, Standing } from "@/lib/types";

export function HostScreen({
  state,
  connected,
  onStart,
  onNext,
  onSkip,
  onEnd,
}: {
  state: HostState;
  connected: boolean;
  onStart: () => void;
  onNext: () => void;
  onSkip: () => void;
  onEnd: () => void;
}) {
  const [confirmEnd, setConfirmEnd] = useState(false);
  const remaining = useRemaining(
    state.question?.startedAt ?? null,
    state.question?.timeLimitSeconds ?? 20,
    state.serverNow,
  );

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "n" && event.key !== "N" && event.key !== "ArrowRight") return;
      if (state.phase === "lobby") onStart();
      if (state.phase === "reveal" || state.phase === "leaderboard") onNext();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onNext, onStart, state.phase]);

  const action =
    state.phase === "lobby"
      ? { label: "Start quiz", run: onStart }
      : state.phase === "reveal" || state.phase === "leaderboard"
        ? { label: state.phase === "leaderboard" && state.questionIndex + 1 >= state.questionCount ? "Show podium" : "Next", run: onNext }
        : null;

  return (
    <div className="tq-stage flex h-dvh flex-col text-white">
      <header className="flex items-center justify-between gap-4 px-6 pt-5 pb-2 lg:px-10">
        <div>
          <Wordmark />
          <p className="mt-1 text-sm font-semibold text-white/70 sm:text-base">
            {state.course} · {state.quizTitle}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`rounded-full px-3 py-1 text-sm font-bold ${connected ? "bg-white/10" : "bg-[#f5c518] text-[#1a1400]"}`}>
            {connected ? "Live" : "Reconnecting"}
          </span>
          {state.phase === "question" && state.question ? (
            <TimerRing seconds={remaining} total={state.question.timeLimitSeconds} />
          ) : null}
        </div>
      </header>

      <main className="min-h-0 flex-1 px-6 pb-3 lg:px-10">
        {state.phase === "lobby" ? <Lobby state={state} /> : null}
        {state.phase === "question" && state.question ? (
          <QuestionStage state={state} />
        ) : null}
        {state.phase === "reveal" && state.question && state.counts && state.correctIndex != null ? (
          <Reveal state={state} />
        ) : null}
        {state.phase === "leaderboard" ? (
          <Leaderboard title="Leaderboard" rows={state.leaderboard} note="Top 5" />
        ) : null}
        {state.phase === "podium" ? <Podium rows={state.leaderboard} /> : null}
      </main>

      <footer className="flex items-center justify-between gap-4 px-6 py-4 lg:px-10">
        <button
          type="button"
          className="rounded-xl px-4 py-3 text-sm font-bold text-white/70 hover:bg-white/10 hover:text-white"
          onClick={() => {
            if (confirmEnd) onEnd();
            else setConfirmEnd(true);
          }}
        >
          {confirmEnd ? "Click again to end the quiz" : "End quiz"}
        </button>
        <div className="flex items-center gap-3">
          {state.phase === "question" ? (
            <button
              type="button"
              onClick={onSkip}
              className="rounded-2xl bg-white/10 px-5 py-3 text-base font-bold hover:bg-white/15"
            >
              Skip to results
            </button>
          ) : null}
          {action ? (
            <button
              type="button"
              onClick={action.run}
              className="rounded-2xl bg-white px-8 py-4 text-xl font-black text-[#10131a] shadow-lg"
            >
              {action.label}
            </button>
          ) : null}
        </div>
      </footer>
    </div>
  );
}

function Lobby({ state }: { state: HostState }) {
  const [qr, setQr] = useState("");
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    const current = window.location.origin;
    const pretty = current.replace(/^https?:\/\//, "");
    let cancelled = false;
    void QRCode.toDataURL(joinUrl(current, state.pin), {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 360,
      color: { dark: "#10131a", light: "#ffffff" },
    }).then((url) => {
      if (cancelled) return;
      setOrigin(pretty);
      setQr(url);
    });
    return () => {
      cancelled = true;
    };
  }, [state.pin]);

  return (
    <div className="grid h-full min-h-0 gap-6 lg:grid-cols-[1.35fr_0.8fr]">
      <section className="flex flex-col justify-center">
        <p className="text-lg font-semibold text-white/70 sm:text-2xl">Join at</p>
        <p className="text-3xl font-black break-all sm:text-5xl">{origin || "…"}</p>
        <p className="mt-8 text-sm font-bold tracking-[0.28em] text-white/60 uppercase">Game PIN</p>
        <p className="font-mono text-7xl leading-none font-black tracking-tight sm:text-8xl lg:text-9xl">
          {formatPin(state.pin)}
        </p>
        <p className="mt-6 max-w-xl text-lg text-white/75">{state.description}</p>
      </section>
      <section className="grid min-h-0 grid-rows-[auto_1fr] gap-4">
        <div className="w-fit rounded-3xl bg-white p-3">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt="QR code that opens the join page" className="size-44 sm:size-56" />
          ) : (
            <div className="size-44 animate-pulse bg-neutral-200 sm:size-56" />
          )}
        </div>
        <div className="min-h-0 overflow-y-auto rounded-3xl bg-white/8 p-4">
          <h2 className="text-xl font-black">
            {state.players.length} {state.players.length === 1 ? "player" : "players"}
          </h2>
          {state.players.length === 0 ? (
            <p className="mt-3 text-white/70">Names show up here as students join.</p>
          ) : (
            <ul className="mt-3 flex flex-wrap gap-2">
              {state.players.map((player) => (
                <li
                  key={player.nickname}
                  className={`rounded-full px-3 py-1.5 text-lg font-bold ${
                    player.connected ? "bg-white/12" : "bg-white/5 text-white/45 line-through"
                  }`}
                >
                  {player.nickname}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

function QuestionStage({ state }: { state: HostState }) {
  const question = state.question!;
  const waiting = state.unanswered;
  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <div className="flex items-end justify-between gap-4">
        <p className="text-lg font-bold text-white/70">
          Question {question.index + 1} of {question.total}
        </p>
        <p className="text-right text-lg font-bold">
          {state.answeredCount} of {state.players.length} answered
          {waiting.length > 0 && waiting.length <= 4 ? (
            <span className="block text-sm font-semibold text-white/60">Waiting on {waiting.join(", ")}</span>
          ) : null}
        </p>
      </div>
      <h1 className="text-3xl leading-tight font-black text-balance sm:text-5xl lg:text-6xl">{question.text}</h1>
      <div className={`grid min-h-0 flex-1 gap-3 ${choiceGridClass(question.choices.length)}`}>
        {question.choices.map((choice) => (
          <ChoiceButton key={choice.index} choice={choice} span={question.choices.length === 3 && choice.index === 2} />
        ))}
      </div>
    </div>
  );
}

function Reveal({ state }: { state: HostState }) {
  const question = state.question!;
  const counts = state.counts!;
  const max = Math.max(1, ...counts);
  const correct = question.choices[state.correctIndex!];
  return (
    <div className="mx-auto flex h-full w-full max-w-5xl flex-col justify-center gap-5">
      <p className="text-lg font-bold text-white/70">
        Question {question.index + 1} of {question.total}
      </p>
      <h1 className="text-3xl leading-tight font-black text-balance sm:text-4xl">{question.text}</h1>
      <div
        className="rounded-2xl px-5 py-4 text-2xl font-black sm:text-3xl"
        style={{ background: correct.color, color: correct.ink }}
      >
        Correct: {correct.text}
      </div>
      <ul className="space-y-3">
        {question.choices.map((choice) => {
          const count = counts[choice.index] ?? 0;
          const width = `${Math.max(8, (count / max) * 100)}%`;
          const isCorrect = choice.index === state.correctIndex;
          return (
            <li key={choice.index}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-lg font-bold">
                <span className="truncate">{choice.text}</span>
                <span className="tabular-nums">{count}</span>
              </div>
              <div className="h-9 overflow-hidden rounded-full bg-white/10">
                <div
                  className="flex h-full items-center rounded-full px-3 text-sm font-black"
                  style={{ width, background: choice.color, color: choice.ink, outline: isCorrect ? "3px solid white" : undefined }}
                >
                  {isCorrect ? "Correct" : ""}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Leaderboard({ title, rows, note }: { title: string; rows: Standing[]; note?: string }) {
  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col justify-center">
      <div className="mb-6 flex items-end justify-between">
        <h1 className="text-5xl font-black">{title}</h1>
        {note ? <p className="text-lg font-bold text-white/60">{note}</p> : null}
      </div>
      {rows.length === 0 ? (
        <p className="text-2xl text-white/70">No scores yet.</p>
      ) : (
        <ol className="space-y-3">
          {rows.map((row) => (
            <li
              key={`${row.rank}-${row.nickname}`}
              className="flex items-center gap-4 rounded-2xl bg-white/10 px-5 py-4"
            >
              <span className={`w-12 text-3xl font-black ${medal(row.rank)}`}>{row.rank}</span>
              <span className="flex-1 truncate text-2xl font-extrabold sm:text-3xl">{row.nickname}</span>
              <span className="text-2xl font-black tabular-nums sm:text-3xl">{formatScore(row.score)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Podium({ rows }: { rows: Standing[] }) {
  const first = rows.find((row) => row.rank === 1);
  const second = rows.find((row) => row.rank === 2);
  const third = rows.find((row) => row.rank === 3);
  const rest = rows.filter((row) => row.rank > 3);
  return (
    <div className="flex h-full flex-col justify-center">
      <h1 className="mb-6 text-center text-5xl font-black">Final standings</h1>
      <div className="mx-auto flex w-full max-w-4xl items-end justify-center gap-3 sm:gap-5">
        <Place row={second} height="h-36 sm:h-48" tone="bg-[#c5ccd8] text-[#1c2430]" label="2" />
        <Place row={first} height="h-52 sm:h-72" tone="bg-[#f5c518] text-[#1a1400]" label="1" />
        <Place row={third} height="h-28 sm:h-36" tone="bg-[#e09a5a] text-[#2a1608]" label="3" />
      </div>
      {rest.length > 0 ? (
        <ul className="mx-auto mt-6 flex w-full max-w-xl flex-col gap-2">
          {rest.map((row) => (
            <li key={row.nickname} className="flex justify-between rounded-xl bg-white/10 px-4 py-2 text-lg font-bold">
              <span>
                {row.rank}. {row.nickname}
              </span>
              <span className="tabular-nums">{formatScore(row.score)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Place({
  row,
  height,
  tone,
  label,
}: {
  row: Standing | undefined;
  height: string;
  tone: string;
  label: string;
}) {
  return (
    <div className="flex w-1/3 flex-col items-center">
      <p className="mb-2 max-w-full truncate text-center text-xl font-black sm:text-2xl">{row?.nickname ?? "—"}</p>
      <p className="mb-2 text-lg font-bold tabular-nums">{row ? formatScore(row.score) : ""}</p>
      <div className={`flex w-full items-start justify-center rounded-t-2xl pt-3 text-4xl font-black ${height} ${tone}`}>
        {label}
      </div>
    </div>
  );
}

function medal(rank: number) {
  if (rank === 1) return "text-[#f5c518]";
  if (rank === 2) return "text-[#d5dbe6]";
  if (rank === 3) return "text-[#e09a5a]";
  return "text-white/80";
}
