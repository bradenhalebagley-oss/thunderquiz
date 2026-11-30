import assert from "node:assert/strict";
import test from "node:test";
import { pointsFor, rankPlayers } from "../lib/scoring.ts";

test("instant correct answers score 1000 and last-moment answers score 500", () => {
  assert.equal(pointsFor(0, 20, true), 1000);
  assert.equal(pointsFor(20_000, 20, true), 500);
  assert.equal(pointsFor(10_000, 20, true), 750);
  assert.equal(pointsFor(0, 20, false), 0);
  assert.equal(pointsFor(100, 20, false), 0);
});

test("faster correct answers outrank slower ones and ties share a rank", () => {
  const ranked = rankPlayers([
    { id: "a", nickname: "Ada", score: 800 },
    { id: "b", nickname: "Bea", score: 1000 },
    { id: "c", nickname: "Cam", score: 800 },
  ]);
  assert.deepEqual(
    ranked.sorted.map((player) => player.nickname),
    ["Bea", "Ada", "Cam"],
  );
  assert.equal(ranked.rankById.get("b"), 1);
  assert.equal(ranked.rankById.get("a"), 2);
  assert.equal(ranked.rankById.get("c"), 2);
});
