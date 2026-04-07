import type { BranchInfo, HistoryEntry, HistoryRef } from "../../../types";

type GraphTransitionKind = "carry" | "primary" | "merge";

interface ActiveLane {
  commit: string;
  color_index: number;
}

export interface GraphLayoutTransition {
  from_lane: number;
  to_lane: number;
  color_index: number;
  kind: GraphTransitionKind;
  hash: string;
}

export interface GraphLayoutRow {
  entry: HistoryEntry;
  lane: number;
  lane_count: number;
  node_color_index: number;
  has_incoming: boolean;
  transitions: GraphLayoutTransition[];
  refs: HistoryRef[];
}

export function buildGraphLayout(history: HistoryEntry[], _branches: BranchInfo[] = []): GraphLayoutRow[] {
  const rows: GraphLayoutRow[] = [];
  let nextColorIndex = 0;
  let active: ActiveLane[] = [];

  for (const entry of history) {
    const commitId = entry.full_hash || entry.hash;
    let lane = active.findIndex((item) => item.commit === commitId);
    let insertedTip = false;

    if (lane === -1) {
      lane = active.length;
      active = [...active, { commit: commitId, color_index: nextColorIndex }];
      nextColorIndex += 1;
      insertedTip = true;
    }

    const before = active.map((item) => ({ ...item }));
    const currentLane = before[lane];
    const transitions: GraphLayoutTransition[] = [];
    const after = before.filter((_, index) => index !== lane);
    const parents = entry.parents.filter(Boolean);

    if (parents.length > 0) {
      const primaryParentLane = placePrimaryParent(after, lane, parents[0], currentLane.color_index);
      transitions.push({
        from_lane: lane,
        to_lane: primaryParentLane,
        color_index: currentLane.color_index,
        kind: "primary",
        hash: parents[0],
      });

      let insertCursor = primaryParentLane + 1;
      for (const parent of parents.slice(1)) {
        const existingIndex = after.findIndex((item) => item.commit === parent);
        const parentColor =
          existingIndex >= 0 ? after[existingIndex].color_index : nextColorIndex++;

        if (existingIndex === -1) {
          after.splice(insertCursor, 0, {
            commit: parent,
            color_index: parentColor,
          });
          transitions.push({
            from_lane: lane,
            to_lane: insertCursor,
            color_index: parentColor,
            kind: "merge",
            hash: parent,
          });
          insertCursor += 1;
        } else {
          transitions.push({
            from_lane: lane,
            to_lane: existingIndex,
            color_index: parentColor,
            kind: "merge",
            hash: parent,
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
      });
    }

    rows.push({
      entry,
      lane,
      lane_count: Math.max(before.length, after.length, lane + 1),
      node_color_index: currentLane.color_index,
      has_incoming: !insertedTip,
      transitions,
      refs: entry.refs.filter(
        (ref) =>
          ref.kind === "local_branch" ||
          ref.kind === "remote_branch" ||
          ref.kind === "tag" ||
          ref.current,
      ),
    });

    active = after;
  }

  return rows;
}

function placePrimaryParent(
  lanes: ActiveLane[],
  preferredIndex: number,
  commit: string,
  colorIndex: number,
) {
  const existingIndex = lanes.findIndex((item) => item.commit === commit);
  if (existingIndex >= 0) {
    lanes.splice(existingIndex, 1);
  }

  const targetIndex = Math.min(preferredIndex, lanes.length);
  lanes.splice(targetIndex, 0, {
    commit,
    color_index: colorIndex,
  });
  return targetIndex;
}
