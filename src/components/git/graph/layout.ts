import type { HistoryEntry } from "../../../types";

/** Color 0 is the checked-out branch, 1 to 6 the others, 7 the gray of an unknown branch. */
const BRANCH_COLORS = 6;
const UNKNOWN_COLOR = 7;

/** A line in one row. `in` ends at the commit, `out` starts there, `pass` runs through. */
export interface GraphLine {
  kind: "pass" | "in" | "out";
  lane: number;
  color: number;
  branch: number;
}

/**
 * One lane from its first row to the commit it leads to. When it does not start
 * or end at a commit of its own, `fromLane` or `toLane` is the lane it comes
 * from (a merge) or returns to.
 */
export interface GraphBranch {
  lane: number;
  color: number;
  from: number;
  fromLane: number;
  /** The row after the last one when the branch goes on beyond the list. */
  to: number;
  toLane: number;
}

/** A merge that takes in a branch which already has a lane. */
export interface GraphJoin {
  row: number;
  branch: number;
}

export interface GraphRow {
  entry: HistoryEntry;
  lane: number;
  color: number;
  /** Index in `GraphLayout.branches`. */
  branch: number;
  merge: boolean;
  /** Known not to be part of the checked-out branch. */
  elsewhere: boolean;
  lines: GraphLine[];
}

export interface GraphLayout {
  rows: GraphRow[];
  branches: GraphBranch[];
  joins: GraphJoin[];
  laneCount: number;
  /** The row of the checked-out commit, or -1. */
  headRow: number;
  /** False for a search result: commits between the rows are missing. */
  complete: boolean;
}

interface Lane {
  /** The commit this lane runs down to. */
  target: string;
  color: number;
  branch: number;
}

const commitId = (entry: HistoryEntry) => entry.full_hash || entry.hash;

/**
 * Gives every commit a lane. A lane keeps its column until the commit it leads
 * to, so rows join without any lane shifting sideways, and a color picked
 * against its neighbours stays different from them.
 *
 * `openEnded` says that older commits exist beyond the list. Lanes to a missing
 * parent then run off the end; otherwise (a search result) they are not drawn.
 */
export function buildGraphLayout(
  history: HistoryEntry[],
  { head, openEnded = false }: { head?: string | null; openEnded?: boolean } = {},
): GraphLayout {
  const byId = new Map(history.map((entry) => [commitId(entry), entry]));
  const trunk = firstParentChain(byId, head);
  const hasHoles = !openEnded && history.some((entry) => entry.parents.some((parent) => parent && !byId.has(parent)));
  const reachable = hasHoles ? null : reachableFrom(byId, head);
  const lanes: Array<Lane | null> = [];
  const rows: GraphRow[] = [];
  const branches: GraphBranch[] = [];
  const joins: GraphJoin[] = [];
  let headRow = -1;
  let trunkLeft = trunk.size;
  let laneCount = 1;

  const open = (lane: number, target: string, color: number, from: number, fromLane = lane) => {
    lanes[lane] = { target, color, branch: branches.length };
    branches.push({ lane, color, from, fromLane, to: history.length, toLane: lane });
  };

  /** Column 0 belongs to the checked-out branch, also above its first commit. */
  const claim = (target: string, row: number, fromLane?: number) => {
    let index = trunkLeft > 0 ? 1 : 0;
    while (lanes[index]) index += 1;
    while (lanes.length < index) lanes.push(null);
    const seed = branchSeed(byId.get(target)) ?? (hasHoles ? null : target);
    open(index, target, pickColor(lanes, index, seed), row, fromLane);
    return index;
  };

  for (const [index, entry] of history.entries()) {
    const id = commitId(entry);
    const [firstParent, ...mergedParents] = [...new Set(entry.parents.filter(Boolean))];
    const isDrawn = (parent?: string) => parent != null && (openEnded || byId.has(parent));
    const lines: GraphLine[] = [];
    const incoming: number[] = [];
    lanes.forEach((item, position) => {
      if (!item) return;
      const ends = item.target === id;
      if (ends) incoming.push(position);
      lines.push({ kind: ends ? "in" : "pass", lane: position, color: item.color, branch: item.branch });
    });

    let lane: number;
    if (trunk.has(id)) {
      lane = 0;
      trunkLeft -= 1;
      if (headRow < 0) {
        headRow = index;
        open(0, id, 0, index);
      }
    } else {
      lane = incoming[0] ?? claim(id, index);
    }
    const { color, branch } = lanes[lane]!;
    let widest = Math.max(lane, ...lines.map((line) => line.lane));

    // Lanes that end here still hold their column, so no new lane reuses it in this row.
    for (const parent of mergedParents.filter(isDrawn)) {
      const existing = lanes.findIndex((item) => item?.target === parent);
      const target = existing >= 0 ? existing : claim(parent, index, lane);
      const merged = lanes[target]!;
      if (existing >= 0) joins.push({ row: index, branch: merged.branch });
      lines.push({ kind: "out", lane: target, color: merged.color, branch: merged.branch });
      widest = Math.max(widest, target);
    }
    const goesOn = isDrawn(firstParent);
    for (const position of new Set([...incoming, lane])) {
      if (position === lane && goesOn) continue;
      Object.assign(branches[lanes[position]!.branch], { to: index, toLane: lane });
      lanes[position] = null;
    }
    if (goesOn) {
      lanes[lane] = { target: firstParent, color, branch };
      lines.push({ kind: "out", lane, color, branch });
    }

    rows.push({
      entry,
      lane,
      color,
      branch,
      merge: mergedParents.length > 0,
      elsewhere: reachable != null && !reachable.has(id),
      lines,
    });
    laneCount = Math.max(laneCount, widest + 1);
  }

  return { rows, branches, joins, laneCount, headRow, complete: !hasHoles };
}

function firstParentChain(byId: Map<string, HistoryEntry>, head?: string | null) {
  const chain = new Set<string>();
  let entry = head ? byId.get(head) : undefined;
  while (entry) {
    chain.add(commitId(entry));
    entry = byId.get(entry.parents[0]);
  }
  return chain;
}

function reachableFrom(byId: Map<string, HistoryEntry>, head?: string | null) {
  if (!head || !byId.has(head)) return null;
  const seen = new Set([head]);
  // A Set visits the values added while it is being read.
  for (const id of seen) {
    for (const parent of byId.get(id)!.parents) {
      if (byId.has(parent)) seen.add(parent);
    }
  }
  return seen;
}

function branchSeed(entry?: HistoryEntry) {
  const ref =
    entry?.refs.find((item) => item.kind === "local_branch") ??
    entry?.refs.find((item) => item.kind === "remote_branch");
  // A branch and its remote get the same color.
  return ref?.name.slice(ref.kind === "remote_branch" ? ref.name.indexOf("/") + 1 : 0);
}

/**
 * The branch's own color, unless another open lane has it; never that of a
 * neighbour. Without a seed the branch is unknown.
 */
function pickColor(lanes: Array<Lane | null>, index: number, seed: string | null) {
  if (seed == null) return UNKNOWN_COLOR;
  let hash = 2166136261;
  for (const character of seed) {
    hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), 16777619);
  }
  const choices = Array.from({ length: BRANCH_COLORS }, (_, step) => 1 + (((hash >>> 0) + step) % BRANCH_COLORS));
  const inUse = new Set(lanes.map((item) => item?.color));
  return (
    choices.find((color) => !inUse.has(color)) ??
    choices.find((color) => color !== lanes[index - 1]?.color && color !== lanes[index + 1]?.color) ??
    choices[0]
  );
}
