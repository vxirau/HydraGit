import { useEffect, useMemo, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from "react";
import type { BranchInfo, HistoryRef } from "../../types";
import { buildGraphLayout, type GraphLayoutRow } from "./graph/layout";

const lanePalette = [
  "#36d3ff",
  "#65f4ad",
  "#5f8bff",
  "#ff8d5c",
  "#d8ff62",
  "#b48cff",
  "#ff6fb5",
  "#ffd166",
];

const graphMetrics = {
  rowHeight: 36,
  laneStep: 20,
  nodeSize: 14,
};

interface CommitGraphProps {
  history: import("../../types").HistoryEntry[];
  branches?: BranchInfo[];
  selectedCommitHash: string | null;
  onSelectCommit: (commitHash: string) => void;
  onCheckoutCommit: (commitHash: string) => void;
  onCreateBranchFromCommit: (commitHash: string) => void;
  onLoadMore?: () => void;
  canLoadMore?: boolean;
  loadingMore?: boolean;
}

interface ContextMenuState {
  row: GraphLayoutRow;
  x: number;
  y: number;
}

export function CommitGraph({
  history,
  branches = [],
  selectedCommitHash,
  onSelectCommit,
  onCheckoutCommit,
  onCreateBranchFromCommit,
  onLoadMore,
  canLoadMore = false,
  loadingMore = false,
}: CommitGraphProps) {
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const rows = useMemo(() => buildGraphLayout(history, branches), [branches, history]);
  const maxLaneCount = useMemo(
    () => Math.max(6, ...rows.map((row) => row.lane_count)),
    [rows],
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

  return (
    <>
      <div className="historyTableHeader historyTableHeader--tree">
        <span>Branch / Tag</span>
        <span>Graph</span>
        <span>Commit Message</span>
        <span>Author</span>
        <span>Date</span>
      </div>

      <div
        className="historyTable historyTreeTable"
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
        {rows.map((row) => (
          <div
            key={`${row.entry.full_hash}-${row.entry.subject}`}
            className={`historyRow historyRow--tree ${
              selectedCommitHash === row.entry.hash ? "isSelected" : ""
            }`}
            role="button"
            tabIndex={0}
            onClick={() => onSelectCommit(row.entry.hash)}
            onKeyDown={(event) => handleRowKey(event, row.entry.hash, onSelectCommit)}
          >
            <div className="graphBranchCell">
              {prioritizedRefs(row.refs).map((ref) => (
                <span
                  key={`${row.entry.full_hash}-branch-${ref.kind}-${ref.name}-${String(ref.current)}`}
                  className={`historyRef historyRef--${ref.kind} ${ref.current ? "isCurrent" : ""}`}
                >
                  {refLabel(ref)}
                </span>
              ))}
            </div>

            <GraphTreeCell
              row={row}
              maxLaneCount={maxLaneCount}
              onOpenMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setContextMenu({
                  row,
                  x: event.clientX,
                  y: event.clientY,
                });
              }}
            />

            <div className="historyCommit historyCommit--tree">
              <div className="historyCommitMain">
                <strong>
                  <span>{row.entry.subject}</span>
                </strong>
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
          className="commitContextMenu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onPointerDown={(event) => event.stopPropagation()}
        >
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
              void navigator.clipboard.writeText(contextMenu.row.entry.full_hash);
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
  maxLaneCount,
  onOpenMenu,
}: {
  row: GraphLayoutRow;
  maxLaneCount: number;
  onOpenMenu: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}) {
  const width = maxLaneCount * graphMetrics.laneStep + 20;
  const centerY = graphMetrics.rowHeight / 2;
  const nodeX = laneCenter(row.lane);
  const transitions = [...row.transitions].sort((left, right) => transitionPriority(left) - transitionPriority(right));

  return (
    <div className="graphTreeCell" style={{ width }}>
      <svg
        className="graphTreeSvg"
        width={width}
        height={graphMetrics.rowHeight + 4}
        viewBox={`0 -2 ${width} ${graphMetrics.rowHeight + 4}`}
        aria-hidden="true"
      >
        {row.has_incoming ? (
          <line
            x1={nodeX}
            x2={nodeX}
            y1={-2}
            y2={centerY}
            className="graphTreeLine isActive"
            stroke={laneColor(row.node_color_index)}
          />
        ) : null}

        {transitions.map((transition) => {
          const startX = laneCenter(transition.from_lane);
          const endX = laneCenter(transition.to_lane);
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
                  className="graphTreeLine isPassive"
                  stroke={stroke}
                />
              );
            }

            return (
              <path
                key={`carry-${row.entry.full_hash}-${transition.hash}`}
                d={`M ${startX} -2 L ${startX} ${centerY} L ${endX} ${centerY} L ${endX} ${graphMetrics.rowHeight + 2}`}
                className="graphTreeCurve isCarry"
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
                className={`graphTreeLine ${transition.kind === "primary" ? "isActive" : "isMerge"}`}
                stroke={stroke}
              />
            );
          }

          return (
            <path
              key={`${transition.kind}-${row.entry.full_hash}-${transition.hash}`}
              d={`M ${nodeX} ${centerY} L ${endX} ${centerY} L ${endX} ${graphMetrics.rowHeight + 2}`}
              className={`graphTreeCurve ${transition.kind === "primary" ? "isPrimary" : "isMerge"}`}
              stroke={stroke}
            />
          );
        })}
      </svg>

      <button
        type="button"
        className="graphTreeNodeButton"
        style={{
          left: nodeX - graphMetrics.nodeSize / 2,
          top: centerY - graphMetrics.nodeSize / 2,
          ["--node-accent" as string]: laneColor(row.node_color_index),
          ["--node-accent-soft" as string]: laneColor(row.node_color_index),
          ["--node-fill" as string]: avatarBackground(row.entry.author, row.entry.author_email),
        }}
        onContextMenu={onOpenMenu}
        onClick={(event) => event.stopPropagation()}
        title={`${row.entry.hash} · ${row.entry.subject}`}
      >
        {avatarInitials(row.entry.author).slice(0, 1)}
      </button>
    </div>
  );
}

function laneCenter(index: number) {
  return index * graphMetrics.laneStep + 10;
}

function laneColor(index: number) {
  return lanePalette[index % lanePalette.length];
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
