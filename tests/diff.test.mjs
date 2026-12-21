import assert from "node:assert/strict";
import test from "node:test";
import { parseUnifiedDiff } from "../src/lib/diff.ts";

test("content that looks like a header is still content", () => {
  const lines = parseUnifiedDiff(
    "diff --git a/q.sql b/q.sql\n--- a/q.sql\n+++ b/q.sql\n@@ -1,3 +1,3 @@ x\n--- old comment\n+++ new counter\n index 1\n \n\\ No newline at end of file\n",
  );
  assert.deepEqual(lines.map((line) => line.kind), [
    "meta", "file", "file", "hunk", "deletion", "addition", "context", "context", "meta",
  ]);
  assert.deepEqual([lines[4].text, lines[4].oldLine], ["-- old comment", 1]);
  assert.deepEqual([lines[5].text, lines[5].newLine], ["++ new counter", 1]);
  assert.deepEqual([lines[7].oldLine, lines[7].newLine], [3, 3]);
});

test("single-line hunks and several files", () => {
  const lines = parseUnifiedDiff("@@ -5 +5 @@\n-a\n+b\ndiff --git a/x b/x\n@@ -0,0 +1 @@\n+c\n");
  assert.deepEqual(lines.map((line) => line.kind), ["hunk", "deletion", "addition", "meta", "hunk", "addition"]);
  assert.equal(lines[5].newLine, 1);
});

test("an empty patch has no lines", () => {
  assert.deepEqual(parseUnifiedDiff(""), []);
});
