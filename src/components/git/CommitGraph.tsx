import { useEffect, useMemo, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import type { HistoryEntry, HistoryRef } from "../../types";

const lanePalette = [
  "#65f4ad",
  "#3dd7ff",
  "#ff8d5c",
  "#d8ff62",
  "#b48cff",
  "#ff6fb5",
  "#8ee7c2",
  "#ffd166",
];

interface CommitGraphProps {
  history: HistoryEntry[];
  selectedCommitHash: string | null;
  onSelectCommit: (commitHash: string) => void;
  onCheckoutCommit: (commitHash: string) => void;
  onCreateBranchFromCommit: (commitHash: string) => void;
}

interface ContextMenuState {
  entry: HistoryEntry;
  x: number;
  y: number;
}

export function CommitGraph({
  history,
  selectedCommitHash,
  onSelectCommit,
  onCheckoutCommit,
  onCreateBranchFromCommit,
}: CommitGraphProps) {
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const maxGraphWidth = useMemo(
    () => Math.max(7, ...history.map((entry) => normalizeGraphColumns(entry.graph).length)),
    [history],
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
      <div className="historyTableHeader">
        <span>Graph</span>
        <span>Commit</span>
        <span>Author</span>
        <span>Date</span>
      </div>

      <div className="historyTable">
        {history.map((entry) => (
          <button
            key={`${entry.hash}-${entry.subject}`}
            type="button"
            className={`historyRow ${selectedCommitHash === entry.hash ? "isSelected" : ""}`}
            onClick={() => onSelectCommit(entry.hash)}
          >
            <GraphCell
              entry={entry}
              maxGraphWidth={maxGraphWidth}
              onOpenMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setContextMenu({
                  entry,
                  x: event.clientX,
                  y: event.clientY,
                });
              }}
            />
            <div className="historyCommit">
              <div className="historyCommitMain">
                <strong>
                  <span className="historyHash">{entry.hash}</span>
                  <span>{entry.subject}</span>
                </strong>
                {entry.refs.length ? (
                  <div className="historyRefList">
                    {entry.refs.map((ref) => (
                      <span
                        key={`${entry.hash}-${ref.kind}-${ref.name}-${String(ref.current)}`}
                        className={`historyRef historyRef--${ref.kind} ${
                          ref.current ? "isCurrent" : ""
                        }`}
                      >
                        {refLabel(ref)}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
            <div className="historyAuthor">
              <div
                className="historyAvatar"
                style={{
                  background: avatarBackground(entry.author, entry.author_email),
                }}
              >
                {avatarInitials(entry.author)}
              </div>
              <div className="historyAuthorText">
                <strong>{entry.author}</strong>
                <span>{entry.author_email}</span>
              </div>
            </div>
            <span className="historyDate">{entry.date}</span>
          </button>
        ))}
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
              onCheckoutCommit(contextMenu.entry.hash);
              setContextMenu(null);
            }}
          >
            Checkout this commit
          </button>
          <button
            type="button"
            className="commitContextMenuItem"
            onClick={() => {
              onCreateBranchFromCommit(contextMenu.entry.hash);
              setContextMenu(null);
            }}
          >
            Create branch here
          </button>
          <button
            type="button"
            className="commitContextMenuItem"
            onClick={() => {
              void navigator.clipboard.writeText(contextMenu.entry.hash);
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
          <div className="commitContextMenuDivider" />
          <button type="button" className="commitContextMenuItem" disabled>
            Create tag here
          </button>
        </div>
      ) : null}
    </>
  );
}

function GraphCell({
  entry,
  maxGraphWidth,
  onOpenMenu,
}: {
  entry: HistoryEntry;
  maxGraphWidth: number;
  onOpenMenu: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}) {
  const columns = normalizeGraphColumns(entry.graph);
  const width = maxGraphWidth * 16;

  return (
    <div className="graphLane" style={{ width }}>
      {Array.from({ length: maxGraphWidth }).map((_, index) => {
        const token = columns[index] ?? " ";
        const color = lanePalette[index % lanePalette.length];
        const left = index * 16 + 5;
        const isNode = token === "*";

        return (
          <span key={`${entry.hash}-${index}`} className="graphToken" style={{ left }}>
            {token === "|" ? (
              <span className="graphLine graphLine--vertical" style={{ background: color }} />
            ) : null}
            {token === "/" ? (
              <span className="graphLine graphLine--slash" style={{ background: color }} />
            ) : null}
            {token === "\\" ? (
              <span className="graphLine graphLine--backslash" style={{ background: color }} />
            ) : null}
            {token === "_" || token === "-" ? (
              <span className="graphLine graphLine--horizontal" style={{ background: color }} />
            ) : null}
            {token === "." ? (
              <span className="graphLine graphLine--dot" style={{ background: color }} />
            ) : null}
            {isNode ? (
              <button
                type="button"
                className="graphNodeButton"
                onContextMenu={onOpenMenu}
                onClick={(event) => event.stopPropagation()}
                title={`${entry.hash} · ${entry.subject}`}
              >
                <span
                  className="graphNodeCore"
                  style={{
                    background: avatarBackground(entry.author, entry.author_email),
                    boxShadow: `0 0 0 2px rgba(7, 10, 9, 0.95), 0 0 0 3px ${color}`,
                  }}
                />
              </button>
            ) : null}
          </span>
        );
      })}
    </div>
  );
}

function normalizeGraphColumns(graph: string) {
  const compact = graph.replace(/[ ]+$/g, "");
  return compact ? [...compact] : ["*"];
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

function refLabel(ref: HistoryRef) {
  switch (ref.kind) {
    case "remote_branch":
      return `Remote ${ref.name}`;
    case "tag":
      return ref.name.replace(/^tag:\s*/, "");
    case "head":
      return "HEAD";
    default:
      return ref.name;
  }
}
