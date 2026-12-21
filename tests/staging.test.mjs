import assert from "node:assert/strict";
import test from "node:test";
import { moveBetweenLists } from "../src/lib/staging.ts";

const file = (path, status, additions = 1, deletions = 0) => ({ path, status, kind: "file", additions, deletions });
const snapshot = {
  staged: [file("b", "Modified", 2, 1)],
  unstaged: [file("a", "Untracked"), file("b", "Modified", 3, 4), file("c", "Modified")],
};
const names = (files) => files.map((item) => `${item.path}:${item.status}`);

test("staging moves only the chosen files", () => {
  const next = moveBetweenLists(snapshot, ["a"], "stage");
  assert.deepEqual(names(next.staged), ["a:Added", "b:Modified"]);
  assert.deepEqual(names(next.unstaged), ["b:Modified", "c:Modified"]);
  assert.equal(snapshot.staged.length, 1);
});

test("a file in both lists becomes one with its lines added up", () => {
  const next = moveBetweenLists(snapshot, ["b"], "stage");
  assert.deepEqual(next.staged, [file("b", "Modified", 5, 5)]);
});

test("unstaging an added file makes it untracked again", () => {
  const staged = moveBetweenLists(snapshot, ["a", "c"], "stage");
  const next = moveBetweenLists(staged, ["a", "missing"], "unstage");
  assert.deepEqual(names(next.unstaged), ["a:Untracked", "b:Modified"]);
  assert.deepEqual(names(next.staged), ["b:Modified", "c:Modified"]);
});
