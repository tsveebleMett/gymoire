import { test } from "node:test";
import assert from "node:assert/strict";
import { jimmyFor } from "../src/jimmyMood.ts";

const mood = (state) =>
  jimmyFor({ sets: 0, records: 0, streak: 0, trainingDays: 0, ...state }).mood;

test("Jimmy waits before the first set and is proud after it", () => {
  assert.equal(mood({}), "ready");
  assert.equal(mood({ streak: 3, trainingDays: 2 }), "ready");
  assert.equal(mood({ sets: 1, streak: 1, trainingDays: 1 }), "proud");
});
test("A record beats every other mood", () => {
  assert.equal(
    mood({ sets: 3, records: 1, streak: 5, trainingDays: 4 }),
    "record",
  );
});
test("A long streak earns rest even with the weekly goal reached", () => {
  assert.equal(mood({ streak: 4, trainingDays: 3 }), "sleep");
  assert.equal(mood({ streak: 1, trainingDays: 3 }), "proud");
  assert.equal(mood({ sets: 1, streak: 5, trainingDays: 4 }), "proud");
});
