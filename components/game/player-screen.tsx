"use client";

import { ChoiceButton, choiceGridClass } from "@/components/game/choice-button";
import { useRemaining } from "@/components/game/timer-ring";
import { formatScore } from "@/lib/format";
import type { PlayerState } from "@/lib/types";

export function PlayerScreen({
  state,
  connected,
  onAnswer,
}: {
  state: PlayerState;
  connected: boolean;
  onAnswer: (choiceIndex: number) => void;
}) {
  const remaining = useRemaining(
    state.question?.startedAt ?? null,
    state.question?.timeLimitSeconds ?? 20,
    state.serverNow,
  );

  return (
    <div className="tq-stage flex h-dvh flex-col text-white">
      <header className="flex items-center justify-between gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
        <div>
          <p className="text-xs font-bold tracking-wide text-white/60 uppercase">ThunderQuiz</p>
          <p className="text-lg leading-none font-black">{state.nickname}</p>
        </div>
        <div className="text-right">
          <p className="text-xs font-bold text-white/60">Score</p>
          <p className="text-lg leading-none font-black tabular-nums">{formatScore(state.score)}</p>
        </div>
        <span className={`size-3 rounded-full ${connected ? "bg-[#7ddea2]" : "bg-[#f5c518]"}`} aria-label={connected ? "Connected" : "Reconnecting"} />
      </header>
      {!connected ? (
        <p className="mx-4 rounded-xl bg-[#f5c518] px-3 py-2 text-sm font-bold text-[#1a1400]">
          Reconnecting… your spot in this game is saved.
        </p>
      ) : null}
      <div className="min-h-0 flex-1">
        {state.phase === "lobby" ? <Waiting state={state} /> : null}
        {state.phase === "question" && state.question ? (
          <Answering state={state} remaining={remaining} onAnswer={onAnswer} />
        ) : null}
        {state.phase === "reveal" && state.reveal ? <Result state={state} /> : null}
        {state.phase === "leaderboard" || state.phase === "podium" ? <Board state={state} /> : null}
      </div>
    </div>
  );
}

function Waiting({ state }: { state: PlayerState }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
      <p className="text-sm font-bold tracking-[0.2em] text-white/60 uppercase">You&apos;re in</p>
      <h1 className="mt-2 text-5xl font-black">{state.nickname}</h1>
      <p className="mt-4 max-w-xs text-lg text-white/75">Look at the projector. The quiz starts when your professor says go.</p>
      <p className="mt-8 text-sm font-bold text-white/50">{state.playerCount} joined</p>
    </div>
  );
}

function Answering({
  state,
  remaining,
  onAnswer,
}: {
  state: PlayerState;
  remaining: number;
  onAnswer: (choiceIndex: number) => void;
}) {
  const question = state.question!;
  const locked = state.lockedChoice != null;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3 px-4 pb-2">
        <p className="line-clamp-3 text-sm font-semibold text-white/80">{question.text}</p>
        <p className={`shrink-0 text-2xl font-black tabular-nums ${remaining <= 5 ? "text-[#ff8b96]" : ""}`}>
          {Math.max(0, Math.ceil(remaining - 0.001))}
        </p>
      </div>
      <div
        className={`grid min-h-0 flex-1 gap-3 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] ${choiceGridClass(question.choices.length)}`}
      >
        {question.choices.map((choice) => (
          <ChoiceButton
            key={choice.index}
            choice={choice}
            span={question.choices.length === 3 && choice.index === 2}
            selected={state.lockedChoice === choice.index}
            dimmed={locked && state.lockedChoice !== choice.index}
            disabled={locked}
            onPick={onAnswer}
          />
        ))}
      </div>
      {locked ? <p className="px-4 pb-3 text-center text-sm font-bold text-white/70">Locked in</p> : null}
    </div>
  );
}

function Result({ state }: { state: PlayerState }) {
  const reveal = state.reveal!;
  const correctChoice = reveal.choices[reveal.correctIndex];
  const right = reveal.answered && reveal.correct;
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
      <div
        className={`flex size-28 items-center justify-center rounded-full text-5xl font-black ${
          right ? "bg-[#26890c]" : "bg-[#e21b3c]"
        }`}
      >
        {right ? "✓" : "✕"}
      </div>
      <h1 className="mt-5 text-4xl font-black">
        {right ? "Correct" : reveal.answered ? "Not this time" : "Time's up"}
      </h1>
      <p className="mt-2 text-3xl font-black tabular-nums">{right ? `+${formatScore(reveal.points)}` : "+0"}</p>
      <p className="mt-4 text-lg text-white/75">
        Total {formatScore(state.score)} · {ordinal(state.rank)}
      </p>
      <p
        className="mt-6 max-w-sm rounded-2xl px-4 py-3 text-lg font-extrabold"
        style={{ background: correctChoice.color, color: correctChoice.ink }}
      >
        Answer: {correctChoice.text}
      </p>
    </div>
  );
}

function Board({ state }: { state: PlayerState }) {
  const title = state.phase === "podium" ? "Final standings" : "Leaderboard";
  return (
    <div className="flex h-full flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <h1 className="pt-2 text-3xl font-black">{title}</h1>
      <p className="mt-1 text-lg font-bold text-white/75">
        You are {ordinal(state.rank)} · {formatScore(state.score)}
      </p>
      <ol className="mt-4 space-y-2 overflow-y-auto">
        {state.leaderboard.map((row) => (
          <li
            key={`${row.rank}-${row.nickname}`}
            className={`flex items-center justify-between rounded-2xl px-4 py-3 ${
              row.nickname === state.nickname ? "bg-white text-[#10131a]" : "bg-white/10"
            }`}
          >
            <span className="font-extrabold">
              {row.rank}. {row.nickname}
            </span>
            <span className="font-black tabular-nums">{formatScore(row.score)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ordinal(rank: number) {
  const mod = rank % 100;
  if (mod >= 11 && mod <= 13) return `${rank}th`;
  switch (rank % 10) {
    case 1:
      return `${rank}st`;
    case 2:
      return `${rank}nd`;
    case 3:
      return `${rank}rd`;
    default:
      return `${rank}th`;
  }
}
