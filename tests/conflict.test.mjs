import assert from "node:assert/strict";
import test from "node:test";
import { matchLineEndings, serializeConflict } from "../src/lib/conflict.ts";

const conflict = {
  path: "a.txt",
  chunks: [
    { kind: "context", text: "top\n", start_line: 1 },
    { kind: "conflict", start_line: 2, ours: "a\n", theirs: "b\n", base: null, result: "a\n" },
    { kind: "context", text: "mid\n", start_line: 7 },
    { kind: "conflict", start_line: 8, ours: "c\r\n", theirs: "d\r\n", base: "0\r\n", result: "d\r\n" },
    { kind: "context", text: "end", start_line: 15 },
  ],
};

test("a resolved file is the context plus the chosen results", () => {
  assert.equal(serializeConflict(conflict), "top\na\nmid\nd\r\nend");
});

test("a draft keeps markers around what is still unresolved", () => {
  assert.equal(
    serializeConflict(conflict, new Set([1])),
    "top\n<<<<<<< ours\na\n=======\nb\n>>>>>>> theirs\nmid\nd\r\nend",
  );
  assert.match(
    serializeConflict(conflict, new Set([3])),
    /<<<<<<< ours\r\nc\r\n\|\|\|\|\|\|\| base\r\n0\r\n=======\r\nd\r\n>>>>>>> theirs\r\nend$/,
  );
});

test("edits keep the line endings of the file", () => {
  assert.equal(matchLineEndings("x\ny\n", "a\r\n"), "x\r\ny\r\n");
  assert.equal(matchLineEndings("x\r\ny\n", "a\r\n"), "x\r\ny\r\n");
  assert.equal(matchLineEndings("x\ny\n", "a\n"), "x\ny\n");
});
