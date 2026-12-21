import { memo, type CSSProperties } from "react";
import type { GraphBranch, GraphLayout, GraphRow } from "./layout";

export const ROW_HEIGHT = 34;
/** Half a commit node with its ring. */
export const NODE_RADIUS = 13;
const LANE_WIDTH = 22;
const PADDING = 22;

/** Lanes past the last column share it in gray, so that every commit keeps its node. */
export interface GraphColumns {
  laneCount: number;
  maxLanes: number;
}

export const laneX = (lane: number, { maxLanes }: GraphColumns) => PADDING + Math.min(lane, maxLanes - 1) * LANE_WIDTH;
export const graphWidth = (columns: GraphColumns) => laneX(columns.laneCount - 1, columns) + PADDING;
export const maxLanesFor = (width: number) =>
  Math.max(4, Math.min(10, Math.floor((width * 0.33 - PADDING * 2) / LANE_WIDTH) + 1));
export const laneColor = (color: number) => `var(--lane-${color})`;
/** The stylesheet compares `--branch` with the one in focus and dims the rest. */
export const branchStyle = (branch: number) => ({ "--branch": branch }) as CSSProperties;

const isShared = (lane: number, { laneCount, maxLanes }: GraphColumns) => laneCount > maxLanes && lane >= maxLanes - 1;
const centerY = (row: number) => (row + 0.5) * ROW_HEIGHT;

/** The branch whose node or line is under the pointer, or null. */
export function branchAt(row: GraphRow, x: number, columns: GraphColumns) {
  const commitX = laneX(row.lane, columns);
  if (Math.abs(x - commitX) <= NODE_RADIUS) return row.branch;
  const near = row.lines.find((line) => Math.abs(x - laneX(line.lane, columns)) <= 7 && !isShared(line.lane, columns));
  if (near) return near.branch;
  // Between lanes there can still be a curve on its way to the commit.
  const curve = row.lines.find(
    (line) => line.kind !== "pass" && (x - commitX) * (x - laneX(line.lane, columns)) < 0,
  );
  return curve?.branch ?? null;
}

/**
 * One drawing for all rows on screen, branch by branch: lines cut at every row
 * would show their seams. Coordinates are those of the whole list.
 */
export const GraphLines = memo(function GraphLines({
  layout,
  first,
  last,
  columns,
  uncommitted,
}: {
  layout: GraphLayout;
  first: number;
  last: number;
  columns: GraphColumns;
  uncommitted: boolean;
}) {
  const { rows, branches, joins, headRow } = layout;
  const width = graphWidth(columns);
  const height = (last - first) * ROW_HEIGHT;
  const x = (lane: number) => laneX(lane, columns);
  const stroke = (branch: GraphBranch) =>
    isShared(branch.lane, columns) ? "var(--line-strong)" : laneColor(branch.color);

  const visible = branches
    .map((branch, id) => ({ branch, id }))
    .filter(({ branch }) => branch.from < last && branch.to >= first)
    // The checked-out branch lies on top, then the lanes nearest to it.
    .sort((left, right) => right.branch.lane - left.branch.lane)
    .map((item) => ({ ...item, ...branchPath(item.branch, x) }));
  const merges = [
    ...visible.flatMap(({ branch, id, start }) => (start ? [{ branch, id, row: branch.from, path: start }] : [])),
    ...joins
      .filter(({ row }) => row >= first - 1 && row < last)
      .map(({ row, branch: id }) => {
        const branch = branches[id];
        // Meets the lane before it bends away itself.
        const bendsNext = branch.to === row + 1 && branch.toLane !== branch.lane;
        const path = curve(x(rows[row].lane), centerY(row), x(branch.lane), centerY(row + (bendsNext ? 0.5 : 1)));
        return { branch, id, row, path };
      }),
  ];

  return (
    <svg
      className="graphLines"
      width={width}
      height={height}
      viewBox={`0 ${first * ROW_HEIGHT} ${width} ${height}`}
      aria-hidden="true"
    >
      <defs>
        {merges.map(({ branch, id, row }) => (
          <linearGradient
            key={`${row}-${id}`}
            id={`merge-${row}-${id}`}
            gradientUnits="userSpaceOnUse"
            x1={x(rows[row].lane)}
            y1={centerY(row)}
            x2={x(branch.lane)}
            y2={centerY(row + 1)}
          >
            <stop offset="0.2" stopColor={laneColor(rows[row].color)} />
            <stop offset="0.9" stopColor={stroke(branch)} />
          </linearGradient>
        ))}
      </defs>

      {rows.slice(first, last).map((row, index) =>
        row.entry.refs.some((ref) => ref.kind !== "other" || ref.current) ? (
          <path
            key={first + index}
            className="graphConnector"
            style={branchStyle(row.branch)}
            d={`M${x(row.lane)} ${centerY(first + index)}H${width}`}
            stroke={laneColor(row.color)}
          />
        ) : null,
      )}
      {visible.map(({ branch, id, body }) => (
        <path
          key={id}
          className={branch.color === 0 ? "isTrunk" : undefined}
          style={branchStyle(id)}
          d={body}
          stroke={stroke(branch)}
        />
      ))}
      {merges.map(({ id, row, path }) => (
        <path key={`${row}-${id}`} style={branchStyle(id)} d={path} stroke={`url(#merge-${row}-${id})`} />
      ))}
      {uncommitted && first <= headRow ? (
        <path
          className="graphUncommitted"
          style={branchStyle(rows[headRow].branch)}
          d={`M${x(0)} ${centerY(headRow)}V${centerY(-1) + NODE_RADIUS}`}
          stroke={laneColor(0)}
        />
      ) : null}
    </svg>
  );
});

/** The curve out of the merge commit, if any, and the lane down to where it ends. */
function branchPath({ lane, from, fromLane, to, toLane }: GraphBranch, x: (lane: number) => number) {
  const own = x(lane);
  const isMerged = x(fromLane) !== own;
  const returns = x(toLane) !== own;
  // A curve takes a whole row; a lane of a single row shares it between two.
  const reach = isMerged && returns && to === from + 1 ? 0.5 : 1;
  const startY = centerY(isMerged ? from + reach : from);
  const endY = centerY(returns ? to - reach : to);
  return {
    start: isMerged ? curve(x(fromLane), centerY(from), own, startY) : null,
    body: `M${own} ${startY}V${endY}${returns ? curveBack(x(toLane), centerY(to), own, endY) : ""}`,
  };
}

/** Leaves the commit sideways and settles into the lane, like a neck from a body. */
function controls(commitX: number, commitY: number, x: number, y: number) {
  return [`${commitX + (x - commitX) * 0.62} ${commitY}`, `${x} ${y - (y - commitY) * 0.7}`];
}

function curve(commitX: number, commitY: number, x: number, y: number) {
  const [nearCommit, nearLane] = controls(commitX, commitY, x, y);
  return `M${commitX} ${commitY}C${nearCommit} ${nearLane} ${x} ${y}`;
}

function curveBack(commitX: number, commitY: number, x: number, y: number) {
  const [nearCommit, nearLane] = controls(commitX, commitY, x, y);
  return `C${nearLane} ${nearCommit} ${commitX} ${commitY}`;
}
