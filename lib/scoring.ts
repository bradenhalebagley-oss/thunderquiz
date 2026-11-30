/** Kahoot-style speed score: instant correct answers earn 1000, last-moment correct answers earn 500. */
export function pointsFor(responseMs: number, timeLimitSeconds: number, correct: boolean) {
  if (!correct) return 0;
  const limit = Math.max(1, timeLimitSeconds) * 1000;
  const ratio = Math.min(1, Math.max(0, responseMs / limit));
  return Math.round(1000 * (1 - ratio / 2));
}

export function rankPlayers<T extends { id: string; nickname: string; score: number }>(players: T[]) {
  const sorted = [...players].sort(
    (a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname),
  );
  const rankById = new Map<string, number>();
  sorted.forEach((player, index) => {
    const previous = sorted[index - 1];
    const rank =
      previous && previous.score === player.score ? rankById.get(previous.id)! : index + 1;
    rankById.set(player.id, rank);
  });
  return { sorted, rankById };
}
