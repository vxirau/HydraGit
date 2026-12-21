import assert from "node:assert/strict";
import test from "node:test";
import { syntaxTokens } from "../src/lib/syntax.ts";

const read = (text, path) => syntaxTokens(text, path).map(({ start, end, kind }) => [kind, text.slice(start, end)]);

test("tokens of a script line", () => {
  assert.deepEqual(read('const a = "x // y"; // 12', "src/a.ts"), [
    ["keyword", "const"], ["string", '"x // y"'], ["comment", "// 12"],
  ]);
  assert.deepEqual(read(" * inside a block comment", "a.js"), [["comment", " * inside a block comment"]]);
});

test("# is a comment in Python only", () => {
  assert.deepEqual(read("x = 1 # note", "a.py"), [["number", "1"], ["comment", "# note"]]);
  for (const path of ["a.js", "a.ts", "a.css", "a.json"]) {
    assert.ok(read("#main { }", path).every(([kind]) => kind !== "comment"), path);
  }
});

test("a file without a known language has no tokens", () => {
  assert.deepEqual(syntaxTokens("return for 1", "notes.txt"), []);
  assert.deepEqual(syntaxTokens("return", "Makefile"), []);
});
