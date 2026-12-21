import assert from "node:assert/strict";
import test from "node:test";
import { buildGraphLayout } from "../src/components/git/graph/layout.ts";

const commit = (id, parents = [], branch) => ({
  graph: "*", hash: id.slice(0, 7), full_hash: id, parents, author: "", author_email: "", date: "", subject: id,
  body_summary: "", decorations: "", refs: branch ? [{ name: branch, kind: "local_branch", current: false }] : [],
});
const tops = (row) => row.lines.filter((line) => line.kind !== "out");
const bottoms = (row) => row.lines.filter((line) => line.kind !== "in");
const ends = (lines) => [...new Set(lines.map((line) => `${line.lane}:${line.color}`))].sort();

/** The lines of every row must be the ones the drawing gets from `branches` and `joins`. */
function checkBranches(rows, branches, joins) {
  const expected = rows.map(() => new Set());
  const add = (row, kind, branch) => {
    const { lane, color } = branches[branch];
    expected[row].add([kind, lane, color, branch].join());
  };
  branches.forEach(({ lane, from, fromLane, to, toLane }, branch) => {
    assert.equal(rows[from].lane, fromLane);
    if (to < rows.length) assert.equal(rows[to].lane, toLane);
    else assert.equal(toLane, lane);
    for (let row = from; row <= Math.min(to, rows.length - 1); row += 1) {
      const touches = row === from || row === to || rows[row].branch === branch;
      if (!touches) add(row, "pass", branch);
      if (touches && row > from) add(row, "in", branch);
      if (touches && row < to) add(row, "out", branch);
    }
  });
  joins.forEach(({ row, branch }) => add(row, "out", branch));
  rows.forEach((row, index) => {
    const lines = row.lines.map((line) => [line.kind, line.lane, line.color, line.branch].join());
    assert.deepEqual([...new Set(lines)].sort(), [...expected[index]].sort(), `row ${index}`);
  });
}

/** What must hold for any history. */
function check({ rows, branches, joins, laneCount }, { trunk = [], openEnded = false } = {}) {
  checkBranches(rows, branches, joins);
  assert.deepEqual(ends(tops(rows[0])), []);
  if (!openEnded) assert.deepEqual(ends(bottoms(rows.at(-1))), []);
  rows.forEach((row, index) => {
    const next = rows[index + 1];
    if (next) assert.deepEqual(ends(bottoms(row)), ends(tops(next)), `row ${index} joins the next one`);
    for (const lines of [tops(row), bottoms(row)]) {
      const colors = new Map(lines.map((line) => [line.lane, line.color]));
      for (const [lane, color] of colors) {
        assert.notEqual(color, colors.get(lane + 1), `row ${index}: lanes ${lane} and ${lane + 1}`);
        assert.ok(lane < laneCount);
      }
    }
    const isTrunk = trunk.includes(row.entry.full_hash);
    if (isTrunk) assert.deepEqual([row.lane, row.color], [0, 0], row.entry.full_hash);
    else if (trunk.length) assert.notEqual(row.color, 0, row.entry.full_hash);
  });
}

test("linear history is one lane", () => {
  const layout = buildGraphLayout([commit("c", ["b"]), commit("b", ["a"]), commit("a")], { head: "c" });
  check(layout, { trunk: ["c", "b", "a"] });
  assert.equal(layout.laneCount, 1);
  assert.deepEqual(layout.rows.map((row) => row.lines.map((line) => line.kind)), [["out"], ["in", "out"], ["in"]]);
});

test("a branch leaves at its merge and returns at the commit it started from", () => {
  const layout = buildGraphLayout(
    [commit("m", ["b", "x"]), commit("x", ["a"], "topic"), commit("b", ["a"]), commit("a")],
    { head: "m" },
  );
  check(layout, { trunk: ["m", "b", "a"] });
  const [merge, topic, , base] = layout.rows;
  assert.equal(merge.merge, true);
  assert.equal(topic.lane, 1);
  assert.deepEqual(merge.lines.map((line) => [line.kind, line.lane]), [["out", 1], ["out", 0]]);
  assert.deepEqual(base.lines.map((line) => [line.kind, line.lane]), [["in", 0], ["in", 1]]);
  assert.ok(layout.rows.every((row) => !row.elsewhere));
});

test("the checked-out branch keeps lane 0 when other branches are ahead of it", () => {
  const history = [
    commit("n2", ["n1"], "next"), commit("t", ["h2"], "topic"), commit("n1", ["h2", "h1"]),
    commit("h2", ["h1"], "main"), commit("h1", ["h0"]), commit("h0"),
  ];
  const layout = buildGraphLayout(history, { head: "h2" });
  check(layout, { trunk: ["h2", "h1", "h0"] });
  assert.deepEqual(layout.rows.map((row) => row.elsewhere), [true, true, true, false, false, false]);
});

test("lanes to commits that are not loaded run off the end", () => {
  const layout = buildGraphLayout(
    [commit("m", ["b", "x"]), commit("b", ["a"]), commit("t", ["old"], "topic")],
    { head: "m", openEnded: true },
  );
  check(layout, { trunk: ["m", "b"], openEnded: true });
  assert.equal(new Set(bottoms(layout.rows[2]).map((line) => line.lane)).size, 3);
});

test("search results do not grow a lane per missing parent", () => {
  const history = Array.from({ length: 40 }, (_, index) => commit(`c${index}`, [`missing${index}`]));
  const layout = buildGraphLayout(history, { head: "c0" });
  check(layout);
  assert.equal(layout.laneCount, 1);
  assert.ok(layout.rows.every((row) => !row.elsewhere));
});

test("a search result with only the merged side of a merge does not call it the main line", () => {
  const { rows } = buildGraphLayout([commit("m", ["gone", "x"]), commit("x", ["gone2"], "topic")], { head: "m" });
  assert.deepEqual([rows[0].color, rows[1].lane > 0 || rows[1].color > 0], [0, true]);
  assert.deepEqual(rows[0].lines.map((line) => line.kind), ["out"]);
});

test("5000 commits on 15 branches", () => {
  let seed = 7;
  const random = (limit) => (seed = (seed * 48271) % 2147483647) % limit;
  const tips = Array.from({ length: 15 }, () => "c0");
  const history = [commit("c0")];
  for (let index = 1; index < 5000; index += 1) {
    const branch = random(15);
    const parents = [tips[branch]];
    const action = random(8);
    if (action === 0) parents.push(tips[random(15)]);
    if (action === 1) parents[0] = tips[random(15)];
    tips[branch] = `c${index}`;
    history.unshift(commit(`c${index}`, [...new Set(parents)]));
  }
  const byId = new Map(history.map((entry) => [entry.full_hash, entry]));
  const trunk = [];
  for (let id = tips[0]; id; id = byId.get(id).parents[0]) trunk.push(id);

  const started = performance.now();
  const layout = buildGraphLayout(history, { head: tips[0] });
  assert.ok(performance.now() - started < 1000);
  check(layout, { trunk });

  const loaded = history.slice(0, 2000);
  check(buildGraphLayout(loaded, { head: tips[0], openEnded: true }), {
    trunk: trunk.filter((id) => loaded.some((entry) => entry.full_hash === id)),
    openEnded: true,
  });
});
