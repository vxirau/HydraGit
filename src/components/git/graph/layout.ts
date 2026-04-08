import type { BranchInfo, HistoryEntry, HistoryRef } from "../../../types";

type GraphTransitionKind = "carry" | "primary" | "merge";
export type GraphLineStyle = "active" | "stale";

interface ActiveLane {
  commit: string;
  color_index: number;
  line_style: GraphLineStyle;
}

interface BranchSignals {
  stale_names: Set<string>;
  stale_tip_hashes: Set<string>;
}

export interface GraphLayoutTransition {
  from_lane: number;
  to_lane: number;
  color_index: number;
  kind: GraphTransitionKind;
  hash: string;
  line_style: GraphLineStyle;
}

export interface GraphLayoutRow {
  entry: HistoryEntry;
  lane: number;
  lane_count: number;
  node_color_index: number;
  node_line_style: GraphLineStyle;
  has_incoming: boolean;
  transitions: GraphLayoutTransition[];
  refs: HistoryRef[];
  has_live_ref: boolean;
  has_stale_ref: boolean;
  local_ref_names: string[];
  stale_ref_names: string[];
}

export function buildGraphLayout(history: HistoryEntry[], branches: BranchInfo[] = []): GraphLayoutRow[] {
  const rows: GraphLayoutRow[] = [];
  let nextColorIndex = 0;
  let active: ActiveLane[] = [];
  const branchSignals = buildBranchSignals(history, branches);

  for (const entry of history) {
    const commitId = entry.full_hash || entry.hash;
    let lane = active.findIndex((item) => item.commit === commitId);
    let insertedTip = false;

    if (lane === -1) {
      lane = active.length;
      active = [
        ...active,
        {
          commit: commitId,
          color_index: nextColorIndex,
          line_style: branchSignals.stale_tip_hashes.has(commitId) ? "stale" : "active",
        },
      ];
      nextColorIndex += 1;
      insertedTip = true;
    }

    const before = active.map((item) => ({ ...item }));
    const currentLane = before[lane];
    const localRefs = entry.refs.filter((ref) => ref.kind === "local_branch");
    const remoteRefs = entry.refs.filter((ref) => ref.kind === "remote_branch");
    const staleRefNames = localRefs
      .filter((ref) => branchSignals.stale_names.has(ref.name))
      .map((ref) => ref.name);
    const localRefNames = localRefs.map((ref) => ref.name);
    const hasStaleRef = staleRefNames.length > 0 || currentLane.line_style === "stale";
    const nodeLineStyle: GraphLineStyle = hasStaleRef ? "stale" : currentLane.line_style;
    const hasLiveRef = localRefs.length > 0 || remoteRefs.length > 0;
    const transitions: GraphLayoutTransition[] = [];
    const after = before.filter((_, index) => index !== lane);
    const parents = entry.parents.filter(Boolean);

    if (parents.length > 0) {
      const primaryParentLane = placePrimaryParent(
        after,
        lane,
        parents[0],
        currentLane.color_index,
        nodeLineStyle,
      );
      transitions.push({
        from_lane: lane,
        to_lane: primaryParentLane,
        color_index: currentLane.color_index,
        kind: "primary",
        hash: parents[0],
        line_style: nodeLineStyle,
      });

      let insertCursor = primaryParentLane + 1;
      for (const parent of parents.slice(1)) {
        const existingIndex = after.findIndex((item) => item.commit === parent);
        const parentColor = existingIndex >= 0 ? after[existingIndex].color_index : nextColorIndex++;
        const parentLineStyle: GraphLineStyle = existingIndex >= 0
          ? after[existingIndex].line_style
          : branchSignals.stale_tip_hashes.has(parent)
            ? "stale"
            : "active";
        const transitionLineStyle = mergeLineStyles(nodeLineStyle, parentLineStyle);

        if (existingIndex === -1) {
          after.splice(insertCursor, 0, {
            commit: parent,
            color_index: parentColor,
            line_style: parentLineStyle,
          });
          transitions.push({
            from_lane: lane,
            to_lane: insertCursor,
            color_index: parentColor,
            kind: "merge",
            hash: parent,
            line_style: transitionLineStyle,
          });
          insertCursor += 1;
        } else {
          transitions.push({
            from_lane: lane,
            to_lane: existingIndex,
            color_index: parentColor,
            kind: "merge",
            hash: parent,
            line_style: transitionLineStyle,
          });
        }
      }
    }

    for (let index = 0; index < before.length; index += 1) {
      if (index === lane) {
        continue;
      }
      const laneItem = before[index];
      const nextIndex = after.findIndex((item) => item.commit === laneItem.commit);
      if (nextIndex === -1) {
        continue;
      }
      transitions.push({
        from_lane: index,
        to_lane: nextIndex,
        color_index: laneItem.color_index,
        kind: "carry",
        hash: laneItem.commit,
        line_style: laneItem.line_style,
      });
    }

    rows.push({
      entry,
      lane,
      lane_count: Math.max(before.length, after.length, lane + 1),
      node_color_index: currentLane.color_index,
      node_line_style: nodeLineStyle,
      has_incoming: !insertedTip,
      transitions,
      refs: entry.refs.filter(
        (ref) =>
          ref.kind === "local_branch" ||
          ref.kind === "remote_branch" ||
          ref.kind === "tag" ||
          ref.current,
      ),
      has_live_ref: hasLiveRef,
      has_stale_ref: hasStaleRef,
      local_ref_names: localRefNames,
      stale_ref_names: staleRefNames,
    });

    active = after;
  }

  return rows;
}

function buildBranchSignals(history: HistoryEntry[], branches: BranchInfo[]): BranchSignals {
  const refHashByName = new Map<string, string>();
  for (const entry of history) {
    const commitId = entry.full_hash || entry.hash;
    for (const ref of entry.refs) {
      if (
        (ref.kind === "local_branch" || ref.kind === "remote_branch") &&
        !refHashByName.has(ref.name)
      ) {
        refHashByName.set(ref.name, commitId);
      }
    }
  }

  const staleNames = new Set<string>();
  const staleTipHashes = new Set<string>();

  for (const branch of branches) {
    if (!branch.upstream) {
      continue;
    }
    const upstreamHash = refHashByName.get(branch.upstream);
    if (!upstreamHash) {
      continue;
    }
    if (upstreamHash !== branch.hash) {
      staleNames.add(branch.name);
      staleTipHashes.add(branch.hash);
    }
  }

  return {
    stale_names: staleNames,
    stale_tip_hashes: staleTipHashes,
  };
}

function placePrimaryParent(
  lanes: ActiveLane[],
  preferredIndex: number,
  commit: string,
  colorIndex: number,
  lineStyle: GraphLineStyle,
) {
  const existingIndex = lanes.findIndex((item) => item.commit === commit);
  let targetLineStyle = lineStyle;
  if (existingIndex >= 0) {
    targetLineStyle = mergeLineStyles(lineStyle, lanes[existingIndex].line_style);
    lanes.splice(existingIndex, 1);
  }

  const targetIndex = Math.min(preferredIndex, lanes.length);
  lanes.splice(targetIndex, 0, {
    commit,
    color_index: colorIndex,
    line_style: targetLineStyle,
  });
  return targetIndex;
}

function mergeLineStyles(left: GraphLineStyle, right: GraphLineStyle): GraphLineStyle {
  if (left === "stale" || right === "stale") {
    return "stale";
  }
  return "active";
}
