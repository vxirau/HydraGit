import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

// Exercise the actual TypeScript module with the existing compiler; no extra runtime dependency.
const source = readFileSync(new URL("../src/lib/snapshotLoader.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2021, module: ts.ModuleKind.ESNext },
});
const { createSnapshotLoader } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
const request = { profileId: "personal", repoPath: "/tmp/repo", commitLimit: 120 };
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test("manual refresh joins a pending background read and waits for its result", async () => {
  const read = deferred();
  let calls = 0;
  const load = createSnapshotLoader(() => { calls++; return read.promise; });
  const background = load(request);
  const manual = load({ ...request });
  assert.equal(manual, background);
  const snapshot = { history: ["current"] };
  read.resolve(snapshot);
  assert.equal(await manual, snapshot);
  assert.equal(calls, 1);
});

test("a larger history request follows a smaller pending read and is shared", async () => {
  const first = deferred();
  const limits = [];
  const load = createSnapshotLoader((input) => {
    limits.push(input.commitLimit);
    return limits.length === 1 ? first.promise : Promise.resolve({ count: input.commitLimit });
  });
  const initial = load(request);
  const more = load({ ...request, commitLimit: 240 });
  const sameMore = load({ ...request, commitLimit: 240 });
  first.resolve({ count: 120 });
  assert.deepEqual(await initial, { count: 120 });
  assert.deepEqual(await more, { count: 240 });
  assert.deepEqual(await sameMore, { count: 240 });
  assert.deepEqual(limits, [120, 240]);
});

test("invalidating a pre-mutation read allows a fresh read without old cleanup deleting it", async () => {
  const old = deferred();
  const fresh = deferred();
  let calls = 0;
  const load = createSnapshotLoader(() => ++calls === 1 ? old.promise : fresh.promise);
  const beforeMutation = load(request);
  await Promise.resolve();
  load.invalidate(request.profileId, request.repoPath);
  const afterMutation = load(request);
  old.resolve({ version: "old" });
  await beforeMutation;
  assert.equal(load(request), afterMutation);
  fresh.resolve({ version: "fresh" });
  assert.deepEqual(await afterMutation, { version: "fresh" });
  assert.equal(calls, 2);
});

test("failed reads can be retried", async () => {
  let calls = 0;
  const load = createSnapshotLoader(() => ++calls === 1
    ? Promise.reject(new Error("temporary failure")) : Promise.resolve({ ready: true }));
  await assert.rejects(load(request), /temporary failure/);
  assert.deepEqual(await load(request), { ready: true });
  assert.equal(calls, 2);
});

test("a pending failure does not drop a requested larger history read", async () => {
  const first = deferred();
  let calls = 0;
  const load = createSnapshotLoader(() => ++calls === 1 ? first.promise : Promise.resolve({ count: 240 }));
  const initial = load(request);
  const initialFailure = assert.rejects(initial, /failed/);
  const more = load({ ...request, commitLimit: 240 });
  first.reject(new Error("failed"));
  await initialFailure;
  assert.deepEqual(await more, { count: 240 });
  assert.equal(calls, 2);
});

test("different profiles and repositories have independent pending reads", async () => {
  const load = createSnapshotLoader(async (input) => input);
  const first = load(request);
  const otherProfile = load({ ...request, profileId: "work" });
  const otherRepo = load({ ...request, repoPath: "/tmp/other" });
  assert.notEqual(first, otherProfile);
  assert.notEqual(first, otherRepo);
  const results = await Promise.all([first, otherProfile, otherRepo]);
  assert.deepEqual(results.map((value) => value.profileId), ["personal", "work", "personal"]);
});
