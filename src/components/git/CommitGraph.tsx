import { useEffect, useMemo, useRef, useState } from "react";
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
} from "react";
import type { BranchInfo, HistoryRef } from "../../types";
import { buildGraphLayout, type GraphLayoutRow } from "./graph/layout";

const lanePalette = [
  "#65f4ad",
  "#73d18f",
  "#d8ff62",
  "#ffd166",
  "#ff8d5c",
  "#b48cff",
  "#d8ff62",
  "#ffd166",
];

const graphMetrics = {
  rowHeight: 36,
  laneStep: 22,
  nodeSize: 18,
};

interface CommitGraphProps {
  history: import("../../types").HistoryEntry[];
  branches?: BranchInfo[];
  selectedCommitHash: string | null;
  scrollRequest?: number;
  onSelectCommit: (commitHash: string) => void;
  onCheckoutCommit: (commitHash: string) => void;
  onCreateBranchFromCommit: (commitHash: string) => void;
  onCheckoutBranch?: (branchName: string) => void;
  onLoadMore?: () => void;
  canLoadMore?: boolean;
  loadingMore?: boolean;
}

interface ContextMenuState {
  row: GraphLayoutRow;
  x: number;
  y: number;
}

interface GhostBranchLane {
  id: string;
  branch_name: string;
  color: string;
  lane_slot: number;
  tip_row: number;
  tip_lane: number;
}

export function CommitGraph({
  history,
  branches = [],
  selectedCommitHash,
  scrollRequest = 0,
  onSelectCommit,
  onCheckoutCommit,
  onCreateBranchFromCommit,
  onCheckoutBranch,
  onLoadMore,
  canLoadMore = false,
  loadingMore = false,
}: CommitGraphProps) {
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const tableRef = useRef<HTMLDivElement | null>(null);
  const rows = useMemo(() => buildGraphLayout(history, branches), [branches, history]);
  const ghostBranchLanes = useMemo(
    () => buildGhostBranchLanes(rows, branches, history),
    [branches, history, rows],
  );
  const leftGhostLaneCount = ghostBranchLanes.length;
  const graphWidth = useMemo(
    () => Math.max(120, maxLaneCountForRows(rows, leftGhostLaneCount) * graphMetrics.laneStep + 20),
    [leftGhostLaneCount, rows],
  );
  const graphColumnWidth = useMemo(() => graphWidth + 14, [graphWidth]);
  const branchColumnWidth = useMemo(() => estimateBranchColumnWidth(rows), [rows]);
  const treeColumnStyle = useMemo(
    () =>
      ({
        ["--graph-col-width" as string]: `${graphColumnWidth}px`,
        ["--branch-col-width" as string]: `${branchColumnWidth}px`,
      }) as CSSProperties,
    [branchColumnWidth, graphColumnWidth],
  );

  useEffect(() => {
    if (!contextMenu) {
      return undefined;
    }

    const closeMenu = () => setContextMenu(null);
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMenu();
      }
    };

    window.addEventListener("pointerdown", closeMenu);
    window.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", closeMenu);

    return () => {
      window.removeEventListener("pointerdown", closeMenu);
      window.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", closeMenu);
    };
  }, [contextMenu]);

  useEffect(() => {
    if (!selectedCommitHash || !tableRef.current) {
      return;
    }

    const escapedHash = cssEscape(selectedCommitHash);
    const selectedRow = tableRef.current.querySelector<HTMLElement>(
      `[data-commit-hash="${escapedHash}"], [data-commit-full-hash="${escapedHash}"]`,
    );
    selectedRow?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [history, scrollRequest, selectedCommitHash]);

  useEffect(() => {
    if (!contextMenu || !contextMenuRef.current) {
      return;
    }

    const bounds = contextMenuRef.current.getBoundingClientRect();
    const maxX = Math.max(8, window.innerWidth - bounds.width - 8);
    const maxY = Math.max(8, window.innerHeight - bounds.height - 8);
    const clampedX = Math.min(Math.max(8, contextMenu.x), maxX);
    const clampedY = Math.min(Math.max(8, contextMenu.y), maxY);

    if (clampedX === contextMenu.x && clampedY === contextMenu.y) {
      return;
    }

    setContextMenu((current) =>
      current
        ? {
            ...current,
            x: clampedX,
            y: clampedY,
          }
        : current,
    );
  }, [contextMenu]);

  const branchToCheckout = contextMenu?.row.local_ref_names[0] ?? null;

  return (
    <>
      <div
        ref={tableRef}
        className="historyTable historyTreeTable"
        style={treeColumnStyle}
        onScroll={(event) => {
          if (!onLoadMore || !canLoadMore || loadingMore) {
            return;
          }
          const element = event.currentTarget;
          const remaining = element.scrollHeight - element.scrollTop - element.clientHeight;
          if (remaining < 320) {
            onLoadMore();
          }
        }}
      >
        {rows.map((row, rowIndex) => (
          <div
            key={`${row.entry.full_hash}-${row.entry.subject}`}
            className={`historyRow historyRow--tree ${
              selectedCommitHash === row.entry.hash || selectedCommitHash === row.entry.full_hash ? "isSelected" : ""
            } ${row.has_stale_ref ? "hasStaleRef" : ""} ${row.has_live_ref ? "hasLiveRef" : ""}`}
            data-commit-hash={row.entry.hash}
            data-commit-full-hash={row.entry.full_hash}
            style={{
              ["--row-accent" as string]: laneColor(row.node_color_index),
            }}
            role="button"
            tabIndex={0}
            onClick={() => onSelectCommit(row.entry.hash)}
            onKeyDown={(event) => handleRowKey(event, row.entry.hash, onSelectCommit)}
          >
            <div className="graphBranchCell">
              {prioritizedRefs(row.refs).map((ref) => {
                const isStaleRef = row.stale_ref_names.includes(ref.name);
                return (
                  <span
                    key={`${row.entry.full_hash}-branch-${ref.kind}-${ref.name}-${String(ref.current)}`}
                    className={`historyRef historyRef--${ref.kind} ${ref.current ? "isCurrent" : ""} ${
                      isStaleRef ? "isStale" : ""
                    }`}
                    title={isStaleRef ? `${refLabel(ref)} · branch is behind upstream` : refLabel(ref)}
                  >
                    {refLabel(ref)}
                  </span>
                );
              })}
            </div>

            <GraphTreeCell
              row={row}
              rowIndex={rowIndex}
              graphWidth={graphWidth}
              laneOffset={leftGhostLaneCount}
              ghostBranchLanes={ghostBranchLanes}
              onOpenMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setContextMenu({
                  row,
                  x: event.clientX + 6,
                  y: event.clientY + 6,
                });
              }}
            />

            <div className="historyCommit historyCommit--tree">
              <div className="historyCommitMain">
                <strong>
                  <span>{row.entry.subject}</span>
                </strong>
                {row.entry.body_summary ? (
                  <span className="historyCommitDescription">{row.entry.body_summary}</span>
                ) : null}
              </div>
            </div>

            <div className="historyAuthor">
              <AuthorAvatar
                className="historyAvatar"
                author={row.entry.author}
                authorEmail={row.entry.author_email}
              />
              <div className="historyAuthorText">
                <strong>{row.entry.author}</strong>
                <span>{row.entry.author_email}</span>
              </div>
            </div>

            <span className="historyDate">{row.entry.date}</span>
          </div>
        ))}
        {loadingMore ? <div className="historyLoadMore">Loading more history…</div> : null}
      </div>

      {contextMenu ? (
        <div
          ref={contextMenuRef}
          className="commitContextMenu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div className="commitContextMenuTitle">{contextMenu.row.entry.subject}</div>
          <div className="commitContextMenuMeta">{contextMenu.row.entry.hash}</div>
          {branchToCheckout && onCheckoutBranch ? (
            <button
              type="button"
              className="commitContextMenuItem"
              onClick={() => {
                onCheckoutBranch(branchToCheckout);
                setContextMenu(null);
              }}
            >
              Checkout branch {branchToCheckout}
            </button>
          ) : null}
          <button
            type="button"
            className="commitContextMenuItem"
            onClick={() => {
              onCreateBranchFromCommit(contextMenu.row.entry.hash);
              setContextMenu(null);
            }}
          >
            Create branch here
          </button>
          <button
            type="button"
            className="commitContextMenuItem"
            onClick={() => {
              onCheckoutCommit(contextMenu.row.entry.hash);
              setContextMenu(null);
            }}
          >
            Checkout commit (detached)
          </button>
          <button
            type="button"
            className="commitContextMenuItem"
            onClick={() => {
              void navigator.clipboard.writeText(contextMenu.row.entry.full_hash).catch(() => undefined);
              setContextMenu(null);
            }}
          >
            Copy commit SHA
          </button>
          <div className="commitContextMenuDivider" />
          <button type="button" className="commitContextMenuItem" disabled>
            Create worktree from this commit
          </button>
          <button type="button" className="commitContextMenuItem" disabled>
            Cherry-pick commit
          </button>
          <button type="button" className="commitContextMenuItem" disabled>
            Revert commit
          </button>
          <button type="button" className="commitContextMenuItem" disabled>
            Compare against working directory
          </button>
        </div>
      ) : null}
    </>
  );
}

function GraphTreeCell({
  row,
  rowIndex,
  graphWidth,
  laneOffset,
  ghostBranchLanes,
  onOpenMenu,
}: {
  row: GraphLayoutRow;
  rowIndex: number;
  graphWidth: number;
  laneOffset: number;
  ghostBranchLanes: GhostBranchLane[];
  onOpenMenu: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}) {
  const width = graphWidth;
  const centerY = graphMetrics.rowHeight / 2;
  const nodeX = laneCenter(row.lane, laneOffset);
  const transitions = [...row.transitions].sort(compareTransitions);
  const activeGhostLanes = ghostBranchLanes.filter((lane) => rowIndex <= lane.tip_row);

  return (
    <div className="graphTreeCell" style={{ width }}>
      <svg
        className="graphTreeSvg"
        width={width}
        height={graphMetrics.rowHeight + 4}
        viewBox={`0 -2 ${width} ${graphMetrics.rowHeight + 4}`}
        aria-hidden="true"
      >
        {activeGhostLanes.map((ghostLane) => {
          const ghostX = laneCenter(ghostLane.lane_slot, 0);
          const tipX = laneCenter(ghostLane.tip_lane, laneOffset);
          const isTipRow = rowIndex === ghostLane.tip_row;

          return (
            <g key={`ghost-${ghostLane.id}-${row.entry.full_hash}`}>
              <line
                x1={ghostX}
                x2={ghostX}
                y1={-2}
                y2={graphMetrics.rowHeight + 2}
                className="graphTreeLine isPassive isStale isGhostLane"
                stroke={ghostLane.color}
              />
              {rowIndex === 0 ? (
                <>
                  <circle
                    cx={ghostX}
                    cy={-1}
                    r={3}
                    className="graphTreeTopMarker isStale"
                    stroke={ghostLane.color}
                    fill="rgba(8, 12, 11, 0.95)"
                  />
                  <text
                    x={ghostX + 7}
                    y={8 + ghostLane.lane_slot * 2}
                    className="graphTreeGhostLabel"
                  >
                    {compactBranchLabel(ghostLane.branch_name)}
                  </text>
                </>
              ) : null}
              {isTipRow && Math.abs(tipX - ghostX) > 1 ? (
                <path
                  d={ghostLaneJoinPath(ghostX, tipX, centerY)}
                  className="graphTreeCurve isCarry isStale isGhostLane"
                  stroke={ghostLane.color}
                />
              ) : null}
            </g>
          );
        })}

        {row.has_incoming ? (
          <line
            x1={nodeX}
            x2={nodeX}
            y1={-2}
            y2={centerY}
            className={classNames(
              "graphTreeLine",
              "isActive",
              row.node_line_style === "stale" ? "isStale" : "",
            )}
            stroke={laneColor(row.node_color_index)}
          />
        ) : row.has_stale_ref ? (
          <>
            <line
              x1={nodeX}
              x2={nodeX}
              y1={-2}
              y2={centerY}
              className="graphTreeLine isPassive isStale"
              stroke={laneColor(row.node_color_index)}
            />
            <circle
              cx={nodeX}
              cy={-1}
              r={3}
              className="graphTreeTopMarker isStale"
              stroke={laneColor(row.node_color_index)}
              fill="rgba(8, 12, 11, 0.95)"
            />
          </>
        ) : null}

        {transitions.map((transition) => {
          const startX = laneCenter(transition.from_lane, laneOffset);
          const endX = laneCenter(transition.to_lane, laneOffset);
          const stroke = laneColor(transition.color_index);

          if (transition.kind === "carry") {
            if (transition.from_lane === transition.to_lane) {
              return (
                <line
                  key={`carry-${row.entry.full_hash}-${transition.hash}`}
                  x1={startX}
                  x2={endX}
                  y1={-2}
                  y2={graphMetrics.rowHeight + 2}
                  className={classNames(
                    "graphTreeLine",
                    "isPassive",
                    transition.line_style === "stale" ? "isStale" : "",
                  )}
                  stroke={stroke}
                />
              );
            }

            return (
              <path
                key={`carry-${row.entry.full_hash}-${transition.hash}`}
                d={laneTransitionPath(startX, endX, -2, graphMetrics.rowHeight + 2)}
                className={classNames(
                  "graphTreeCurve",
                  "isCarry",
                  transition.line_style === "stale" ? "isStale" : "",
                )}
                stroke={stroke}
              />
            );
          }

          if (transition.from_lane === transition.to_lane) {
            return (
              <line
                key={`${transition.kind}-${row.entry.full_hash}-${transition.hash}`}
                x1={nodeX}
                x2={nodeX}
                y1={centerY}
                y2={graphMetrics.rowHeight + 2}
                className={classNames(
                  "graphTreeLine",
                  transition.kind === "primary" ? "isActive" : "isMerge",
                  transition.line_style === "stale" ? "isStale" : "",
                )}
                stroke={stroke}
              />
            );
          }

          return (
            <path
              key={`${transition.kind}-${row.entry.full_hash}-${transition.hash}`}
              d={laneTransitionPath(nodeX, endX, centerY, graphMetrics.rowHeight + 2)}
              className={classNames(
                "graphTreeCurve",
                transition.kind === "primary" ? "isPrimary" : "isMerge",
                transition.line_style === "stale" ? "isStale" : "",
              )}
              stroke={stroke}
            />
          );
        })}
      </svg>

      <button
        type="button"
        className={classNames("graphTreeNodeButton", row.has_stale_ref ? "isStale" : "")}
        style={{
          left: nodeX - graphMetrics.nodeSize / 2,
          top: centerY - graphMetrics.nodeSize / 2,
          ["--node-accent" as string]: laneColor(row.node_color_index),
        }}
        onContextMenu={onOpenMenu}
        onClick={(event) => event.stopPropagation()}
        aria-label={nodeTooltip(row)}
        data-tooltip={nodeTooltip(row)}
      >
        <AuthorAvatar
          className="graphTreeNodeAvatar"
          author={row.entry.author}
          authorEmail={row.entry.author_email}
        />
      </button>
    </div>
  );
}

function nodeTooltip(row: GraphLayoutRow) {
  const author = row.entry.author.trim();
  const email = row.entry.author_email.trim();
  const identity = author && email ? `${author} <${email}>` : author || email;
  const description = row.entry.body_summary.trim();
  const message = description
    ? `${row.entry.hash} · ${row.entry.subject}\n${description}`
    : `${row.entry.hash} · ${row.entry.subject}`;

  return identity ? `${identity}\n${message}` : message;
}

function laneCenter(index: number, laneOffset = 0) {
  return (index + laneOffset) * graphMetrics.laneStep + 10;
}

function laneColor(index: number) {
  return lanePalette[index % lanePalette.length];
}

function classNames(...values: Array<string | undefined | false>) {
  return values.filter(Boolean).join(" ");
}

function laneTransitionPath(startX: number, endX: number, startY: number, endY: number) {
  const midY = startY + (endY - startY) * 0.58;
  return `M ${startX} ${startY} C ${startX} ${midY}, ${endX} ${midY}, ${endX} ${endY}`;
}

function ghostLaneJoinPath(startX: number, endX: number, y: number) {
  const midX = startX + (endX - startX) * 0.5;
  return `M ${startX} ${y} C ${midX} ${y}, ${midX} ${y}, ${endX} ${y}`;
}

function transitionPriority(transition: GraphLayoutRow["transitions"][number]) {
  switch (transition.kind) {
    case "carry":
      return 0;
    case "primary":
      return 1;
    case "merge":
      return 2;
    default:
      return 3;
  }
}

function compareTransitions(
  left: GraphLayoutRow["transitions"][number],
  right: GraphLayoutRow["transitions"][number],
) {
  const priorityDiff = transitionPriority(left) - transitionPriority(right);
  if (priorityDiff !== 0) {
    return priorityDiff;
  }

  const spanDiff =
    Math.abs(right.to_lane - right.from_lane) - Math.abs(left.to_lane - left.from_lane);
  if (spanDiff !== 0) {
    return spanDiff;
  }

  const targetDiff = left.to_lane - right.to_lane;
  if (targetDiff !== 0) {
    return targetDiff;
  }

  return left.from_lane - right.from_lane;
}

function maxLaneCountForRows(rows: GraphLayoutRow[], laneOffset: number) {
  return Math.max(6, ...rows.map((row) => row.lane_count + laneOffset));
}

function estimateBranchColumnWidth(rows: GraphLayoutRow[]) {
  let maxChars = 12;
  for (const row of rows) {
    for (const ref of prioritizedRefs(row.refs)) {
      maxChars = Math.max(maxChars, refLabel(ref).length);
    }
  }

  const estimated = Math.round(maxChars * 7.2 + 52);
  return Math.max(180, Math.min(360, estimated));
}

function buildGhostBranchLanes(
  rows: GraphLayoutRow[],
  branches: BranchInfo[],
  history: import("../../types").HistoryEntry[],
): GhostBranchLane[] {
  if (rows.length === 0 || branches.length === 0 || history.length === 0) {
    return [];
  }

  const rowByHash = new Map<string, { rowIndex: number; lane: number; color: string }>();
  rows.forEach((row, rowIndex) => {
    const full = row.entry.full_hash;
    if (full) {
      rowByHash.set(full, {
        rowIndex,
        lane: row.lane,
        color: laneColor(row.node_color_index),
      });
    }
  });

  const localBranches = branches;
  const ancestryMemo = new Map<string, boolean>();
  const parentsByHash = new Map<string, string[]>();
  const mergedSideParentHashes = new Set<string>();
  history.forEach((entry) => {
    const full = entry.full_hash || entry.hash;
    const parents = entry.parents.filter(Boolean);
    parentsByHash.set(full, parents);
    parents.slice(1).forEach((parent) => mergedSideParentHashes.add(parent));
  });

  const candidates = localBranches
    .map((branch) => {
      const tip = rowByHash.get(branch.hash);
      if (!tip || branch.head || tip.rowIndex <= 0) {
        return null;
      }

      if (mergedSideParentHashes.has(branch.hash)) {
        return null;
      }

      const hasDescendantBranch = localBranches.some((other) => {
        if (other.name === branch.name) {
          return false;
        }
        const otherTip = rowByHash.get(other.hash);
        if (!otherTip || otherTip.rowIndex >= tip.rowIndex) {
          return false;
        }
        return isAncestorOf(branch.hash, other.hash, parentsByHash, ancestryMemo);
      });

      if (!hasDescendantBranch) {
        return null;
      }

      return {
        id: `${branch.name}:${branch.hash}`,
        branch_name: branch.name,
        color: tip.color,
        tip_row: tip.rowIndex,
        tip_lane: tip.lane,
      };
    })
    .filter((lane): lane is Omit<GhostBranchLane, "lane_slot"> => lane != null)
    .sort((left, right) => right.tip_row - left.tip_row);

  return candidates.map((lane, index) => ({
    ...lane,
    lane_slot: index,
  }));
}

function compactBranchLabel(name: string) {
  const normalized = name.replace(/^refs\/heads\//, "");
  if (normalized.length <= 18) {
    return normalized;
  }
  return `…${normalized.slice(-17)}`;
}

function isAncestorOf(
  ancestorHash: string,
  descendantHash: string,
  parentsByHash: Map<string, string[]>,
  memo: Map<string, boolean>,
) {
  if (ancestorHash === descendantHash) {
    return true;
  }

  const cacheKey = `${ancestorHash}|${descendantHash}`;
  const cached = memo.get(cacheKey);
  if (cached != null) {
    return cached;
  }

  const visited = new Set<string>();
  const stack = [descendantHash];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || visited.has(current)) {
      continue;
    }
    visited.add(current);

    const parents = parentsByHash.get(current) ?? [];
    for (const parent of parents) {
      if (parent === ancestorHash) {
        memo.set(cacheKey, true);
        return true;
      }
      if (!visited.has(parent)) {
        stack.push(parent);
      }
    }
  }

  memo.set(cacheKey, false);
  return false;
}

function prioritizedRefs(refs: HistoryRef[]) {
  return [...refs]
    .sort((left, right) => {
      if (left.current && !right.current) {
        return -1;
      }
      if (!left.current && right.current) {
        return 1;
      }
      if (left.kind === "local_branch" && right.kind !== "local_branch") {
        return -1;
      }
      if (left.kind !== "local_branch" && right.kind === "local_branch") {
        return 1;
      }
      if (left.kind === "tag" && right.kind !== "tag") {
        return -1;
      }
      if (left.kind !== "tag" && right.kind === "tag") {
        return 1;
      }
      if (left.kind === "remote_branch" && right.kind !== "remote_branch") {
        return 1;
      }
      if (left.kind !== "remote_branch" && right.kind === "remote_branch") {
        return -1;
      }
      return left.name.localeCompare(right.name);
    })
    .filter((ref, _index, all) => {
      if (ref.kind === "remote_branch") {
        const hasLocal = all.some((candidate) => candidate.kind === "local_branch");
        return !hasLocal;
      }
      return true;
    })
    .slice(0, 2);
}

function handleRowKey(
  event: ReactKeyboardEvent<HTMLDivElement>,
  commitHash: string,
  onSelectCommit: (commitHash: string) => void,
) {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    onSelectCommit(commitHash);
  }
}

function cssEscape(value: string) {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, "\\$&");
}

function avatarInitials(author: string) {
  const parts = author
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return "G";
  }
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function AuthorAvatar({
  author,
  authorEmail,
  className,
}: {
  author: string;
  authorEmail: string;
  className: string;
}) {
  const [broken, setBroken] = useState(false);
  const src = useMemo(() => gravatarUrl(authorEmail), [authorEmail]);

  if (!src || broken) {
    return (
      <div
        className={className}
        style={{
          background: avatarBackground(author, authorEmail),
        }}
      >
        {avatarInitials(author)}
      </div>
    );
  }

  return (
    <img
      className={`${className} historyAvatarImage`}
      src={src}
      alt={author}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
    />
  );
}

function avatarBackground(author: string, authorEmail: string) {
  const seed = `${author}|${authorEmail}`;
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  }
  const hue = hash % 360;
  return `linear-gradient(135deg, hsla(${hue}, 76%, 56%, 0.94), hsla(${
    (hue + 42) % 360
  }, 72%, 48%, 0.94))`;
}

function gravatarUrl(authorEmail: string) {
  const normalized = authorEmail.trim().toLowerCase();
  if (!normalized) {
    return "";
  }
  return `https://www.gravatar.com/avatar/${md5(normalized)}?d=404&s=72`;
}

function md5(value: string) {
  return hex(md51(value));
}

function md51(value: string) {
  let state = [1732584193, -271733879, -1732584194, 271733878];
  let index = 0;

  for (; index + 64 <= value.length; index += 64) {
    md5cycle(state, md5blk(value.substring(index, index + 64)));
  }

  const tail = Array<number>(16).fill(0);
  let remainder = value.substring(index);
  for (let i = 0; i < remainder.length; i += 1) {
    tail[i >> 2] |= remainder.charCodeAt(i) << ((i % 4) << 3);
  }
  tail[remainder.length >> 2] |= 0x80 << ((remainder.length % 4) << 3);
  if (remainder.length > 55) {
    md5cycle(state, tail);
    tail.fill(0);
  }
  tail[14] = value.length * 8;
  md5cycle(state, tail);
  return state;
}

function md5blk(value: string) {
  const blocks = Array<number>(16);
  for (let i = 0; i < 64; i += 4) {
    blocks[i >> 2] =
      value.charCodeAt(i) +
      (value.charCodeAt(i + 1) << 8) +
      (value.charCodeAt(i + 2) << 16) +
      (value.charCodeAt(i + 3) << 24);
  }
  return blocks;
}

function md5cycle(state: number[], block: number[]) {
  let [a, b, c, d] = state;

  a = ff(a, b, c, d, block[0], 7, -680876936);
  d = ff(d, a, b, c, block[1], 12, -389564586);
  c = ff(c, d, a, b, block[2], 17, 606105819);
  b = ff(b, c, d, a, block[3], 22, -1044525330);
  a = ff(a, b, c, d, block[4], 7, -176418897);
  d = ff(d, a, b, c, block[5], 12, 1200080426);
  c = ff(c, d, a, b, block[6], 17, -1473231341);
  b = ff(b, c, d, a, block[7], 22, -45705983);
  a = ff(a, b, c, d, block[8], 7, 1770035416);
  d = ff(d, a, b, c, block[9], 12, -1958414417);
  c = ff(c, d, a, b, block[10], 17, -42063);
  b = ff(b, c, d, a, block[11], 22, -1990404162);
  a = ff(a, b, c, d, block[12], 7, 1804603682);
  d = ff(d, a, b, c, block[13], 12, -40341101);
  c = ff(c, d, a, b, block[14], 17, -1502002290);
  b = ff(b, c, d, a, block[15], 22, 1236535329);

  a = gg(a, b, c, d, block[1], 5, -165796510);
  d = gg(d, a, b, c, block[6], 9, -1069501632);
  c = gg(c, d, a, b, block[11], 14, 643717713);
  b = gg(b, c, d, a, block[0], 20, -373897302);
  a = gg(a, b, c, d, block[5], 5, -701558691);
  d = gg(d, a, b, c, block[10], 9, 38016083);
  c = gg(c, d, a, b, block[15], 14, -660478335);
  b = gg(b, c, d, a, block[4], 20, -405537848);
  a = gg(a, b, c, d, block[9], 5, 568446438);
  d = gg(d, a, b, c, block[14], 9, -1019803690);
  c = gg(c, d, a, b, block[3], 14, -187363961);
  b = gg(b, c, d, a, block[8], 20, 1163531501);
  a = gg(a, b, c, d, block[13], 5, -1444681467);
  d = gg(d, a, b, c, block[2], 9, -51403784);
  c = gg(c, d, a, b, block[7], 14, 1735328473);
  b = gg(b, c, d, a, block[12], 20, -1926607734);

  a = hh(a, b, c, d, block[5], 4, -378558);
  d = hh(d, a, b, c, block[8], 11, -2022574463);
  c = hh(c, d, a, b, block[11], 16, 1839030562);
  b = hh(b, c, d, a, block[14], 23, -35309556);
  a = hh(a, b, c, d, block[1], 4, -1530992060);
  d = hh(d, a, b, c, block[4], 11, 1272893353);
  c = hh(c, d, a, b, block[7], 16, -155497632);
  b = hh(b, c, d, a, block[10], 23, -1094730640);
  a = hh(a, b, c, d, block[13], 4, 681279174);
  d = hh(d, a, b, c, block[0], 11, -358537222);
  c = hh(c, d, a, b, block[3], 16, -722521979);
  b = hh(b, c, d, a, block[6], 23, 76029189);
  a = hh(a, b, c, d, block[9], 4, -640364487);
  d = hh(d, a, b, c, block[12], 11, -421815835);
  c = hh(c, d, a, b, block[15], 16, 530742520);
  b = hh(b, c, d, a, block[2], 23, -995338651);

  a = ii(a, b, c, d, block[0], 6, -198630844);
  d = ii(d, a, b, c, block[7], 10, 1126891415);
  c = ii(c, d, a, b, block[14], 15, -1416354905);
  b = ii(b, c, d, a, block[5], 21, -57434055);
  a = ii(a, b, c, d, block[12], 6, 1700485571);
  d = ii(d, a, b, c, block[3], 10, -1894986606);
  c = ii(c, d, a, b, block[10], 15, -1051523);
  b = ii(b, c, d, a, block[1], 21, -2054922799);
  a = ii(a, b, c, d, block[8], 6, 1873313359);
  d = ii(d, a, b, c, block[15], 10, -30611744);
  c = ii(c, d, a, b, block[6], 15, -1560198380);
  b = ii(b, c, d, a, block[13], 21, 1309151649);
  a = ii(a, b, c, d, block[4], 6, -145523070);
  d = ii(d, a, b, c, block[11], 10, -1120210379);
  c = ii(c, d, a, b, block[2], 15, 718787259);
  b = ii(b, c, d, a, block[9], 21, -343485551);

  state[0] = add32(a, state[0]);
  state[1] = add32(b, state[1]);
  state[2] = add32(c, state[2]);
  state[3] = add32(d, state[3]);
}

function cmn(q: number, a: number, b: number, x: number, s: number, t: number) {
  return add32(((add32(add32(a, q), add32(x, t)) << s) | ((add32(add32(a, q), add32(x, t)) >>> (32 - s)))) as number, b);
}

function ff(a: number, b: number, c: number, d: number, x: number, s: number, t: number) {
  return cmn((b & c) | (~b & d), a, b, x, s, t);
}

function gg(a: number, b: number, c: number, d: number, x: number, s: number, t: number) {
  return cmn((b & d) | (c & ~d), a, b, x, s, t);
}

function hh(a: number, b: number, c: number, d: number, x: number, s: number, t: number) {
  return cmn(b ^ c ^ d, a, b, x, s, t);
}

function ii(a: number, b: number, c: number, d: number, x: number, s: number, t: number) {
  return cmn(c ^ (b | ~d), a, b, x, s, t);
}

function hex(values: number[]) {
  return values
    .map((value) => {
      const normalized = (value >>> 0).toString(16);
      return normalized.padStart(8, "0").match(/../g)?.reverse().join("") ?? normalized;
    })
    .join("");
}

function add32(a: number, b: number) {
  return (a + b) & 0xffffffff;
}

function refLabel(ref: HistoryRef) {
  switch (ref.kind) {
    case "tag":
      return ref.name.replace(/^tag:\s*/, "");
    default:
      return ref.name;
  }
}
