import assert from "node:assert/strict";
import test from "node:test";
import { reconcileSelection } from "../src/lib/selection.ts";

const file = (path, status = "Modified") => ({ path, status, kind: "file" });
const selected = { path: "a", status: "Modified", staged: false };

test("the open file follows a move between lists and closes when it is gone", () => {
  assert.deepEqual(
    reconcileSelection(selected, { staged: [file("a", "Added")], unstaged: [] }),
    { path: "a", status: "Added", staged: true },
  );
  assert.deepEqual(
    reconcileSelection(selected, { staged: [file("a")], unstaged: [file("a")] }),
    selected,
  );
  assert.equal(reconcileSelection(selected, { staged: [], unstaged: [file("b")] }), null);
  assert.equal(reconcileSelection(null, { staged: [], unstaged: [] }), null);
});
