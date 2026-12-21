import assert from "node:assert/strict";
import test from "node:test";
import { changedRanges } from "../src/lib/wordDiff.ts";

const changed = (before, after) => changedRanges(before, after).map(({ start, end }) => after.slice(start, end));

test("only the words that differ are marked", () => {
  assert.deepEqual(changed("retryDelay = 1000;\n", "retryDelay = 2000;\n"), ["2000"]);
  assert.deepEqual(changed("retryDelay = 1000;\n", "retryDelay = backoff(this.attempts);\n"), ["backoff(this.attempts)"]);
  assert.deepEqual(changed("close() {\n", "async close() {\n"), ["async"]);
  assert.deepEqual(changed("same\n", "same\n"), []);
});

test("added lines are marked line by line, without their indentation", () => {
  assert.deepEqual(changed("  a = 1;\n", "  a = 1;\n  b = 2;\n  c = 3;\n"), ["b = 2;", "c = 3;"]);
  assert.deepEqual(changed("", "naïve été\n"), ["naïve été"]);
});

test("removals leave nothing to mark, and huge texts are skipped", () => {
  assert.deepEqual(changed("a b c\n", "a c\n"), []);
  assert.deepEqual(changed("a\n", ""), []);
  const lines = (word) => Array.from({ length: 3000 }, (_, index) => `${word}${index}`).join("\n");
  assert.deepEqual(changedRanges(lines("a"), lines("b")), []);
});
