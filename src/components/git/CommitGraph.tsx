import { Cloud, CloudCheck, GitBranch, GitMerge, Tag } from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import type { BranchInfo, DateFormat, HistoryEntry } from "../../types";
import { ActivityStrip } from "./graph/ActivityStrip";
import { AuthorAvatar } from "./graph/AuthorAvatar";
import { CommitMenu, type CommitActions } from "./graph/CommitMenu";
import {
  branchAt,
  branchStyle,
  GraphLines,
  graphWidth,
  laneColor,
  laneX,
  maxLanesFor,
  NODE_RADIUS,
  ROW_HEIGHT,
} from "./graph/GraphLines";
import { buildGraphLayout, type GraphRow } from "./graph/layout";
import { refLabels, type RefLabel } from "./graph/refs";

/** Rows kept ready above and below the visible part. */
const OVERSCAN = 12;
const LOAD_MORE_ROWS = 12;
/** The backend never sends more commits than this, so a full list has older ones too. */
const HISTORY_CAP = 5000;
const VISIBLE_REFS = 2;
/** Stands for the uncommitted changes where a commit hash is expected. */
const UNCOMMITTED = "";
const NO_BRANCHES: BranchInfo[] = [];

interface CommitListProps {
  history: HistoryEntry[];
  branches?: BranchInfo[];
  selectedCommitHash: string | null;
  scrollRequest?: number;
  canLoadMore?: boolean;
  loadingMore?: boolean;
  dateFormat?: DateFormat;
  uncommittedCount?: number;
}

interface CommitHandlers extends CommitActions {
  onSelectCommit: (commitHash: string) => void;
  onLoadMore?: () => void;
  onSelectUncommitted?: () => void;
}

/**
 * The parent makes new handlers on every render. They travel in a ref, so the
 * list always calls the latest ones without rendering again for them.
 */
export function CommitGraph({
  onSelectCommit,
  onCheckoutCommit,
  onCreateBranchFromCommit,
  onCherryPickCommit,
  onRevertCommit,
  onOpenCommitOnRemote,
  onUndoLastCommit,
  onCheckoutBranch,
  onLoadMore,
  onSelectUncommitted,
  ...list
}: CommitListProps & CommitHandlers) {
  const handlers: CommitHandlers = {
    onSelectCommit,
    onCheckoutCommit,
    onCreateBranchFromCommit,
    onCherryPickCommit,
    onRevertCommit,
    onOpenCommitOnRemote,
    onUndoLastCommit,
    onCheckoutBranch,
    onLoadMore,
    onSelectUncommitted,
  };
  const latest = useRef(handlers);
  useLayoutEffect(() => {
    latest.current = handlers;
  });
  return <CommitList {...list} handlers={latest} />;
}

const CommitList = memo(function CommitList({
  history,
  branches = NO_BRANCHES,
  selectedCommitHash,
  scrollRequest = 0,
  canLoadMore = false,
  loadingMore = false,
  dateFormat = "relative",
  uncommittedCount = 0,
  handlers,
}: CommitListProps & { handlers: RefObject<CommitHandlers> }) {
  const openEnded = canLoadMore || loadingMore || history.length >= HISTORY_CAP;
  const layout = useMemo(
    () => buildGraphLayout(history, { head: headHash(history, branches), openEnded }),
    [branches, history, openEnded],
  );
  const { rows, laneCount } = layout;
  // The changes sit on HEAD, so they need HEAD and an unfiltered list.
  const hasUncommitted = uncommittedCount > 0 && layout.headRow >= 0 && layout.complete;
  const listTop = hasUncommitted ? ROW_HEIGHT : 0;
  const indexByHash = useMemo(() => {
    const index = new Map<string, number>();
    history.forEach((entry, position) => index.set(entry.hash, position).set(entry.full_hash, position));
    return index;
  }, [history]);

  // The arrow keys move this at once; the parent follows, and a held key asks it only once at the end.
  const [cursor, setCursor] = useState<string | null>(null);
  const selectTimer = useRef(0);
  const activeHash = cursor ?? selectedCommitHash;
  const activeIndex = activeHash == null ? -1 : indexByHash.get(activeHash) ?? -1;
  const uncommittedActive = hasUncommitted && (activeHash == null || activeHash === UNCOMMITTED);

  const listRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ first: 0, count: 30, maxLanes: 10 });
  const first = Math.max(0, Math.min(viewport.first, rows.length - viewport.count) - OVERSCAN);
  const last = Math.min(rows.length, viewport.first + viewport.count + OVERSCAN);
  const { maxLanes } = viewport;
  const columns = useMemo(() => ({ laneCount, maxLanes }), [laneCount, maxLanes]);
  const graphColumn = graphWidth(columns);

  const [menu, setMenu] = useState<{ entry: HistoryEntry; x: number; y: number } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);

  const scrollTop = useRef(0);
  const measure = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    scrollTop.current = list.scrollTop;
    const next = {
      first: Math.max(0, Math.floor((list.scrollTop - listTop) / ROW_HEIGHT)),
      count: Math.ceil(list.clientHeight / ROW_HEIGHT) + 1,
      maxLanes: maxLanesFor(list.clientWidth),
    };
    setViewport((current) =>
      current.first === next.first && current.count === next.count && current.maxLanes === next.maxLanes ? current : next,
    );
  }, [listTop]);

  const isEmpty = rows.length === 0;
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return undefined;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [isEmpty, measure]);

  const scrollTo = useCallback((top: number) => {
    listRef.current?.scrollTo({ top });
    measure();
  }, [measure]);

  const reveal = useCallback((index: number, center: boolean) => {
    const list = listRef.current;
    if (!list) return;
    const top = listTop + index * ROW_HEIGHT;
    const height = list.clientHeight;
    if (center) scrollTo(top - (height - ROW_HEIGHT) / 2);
    // The first commit brings the changes above it into view.
    else if (top < list.scrollTop) scrollTo(index === 0 ? 0 : top);
    else if (top + ROW_HEIGHT > list.scrollTop + height) scrollTo(top + ROW_HEIGHT - height);
  }, [listTop, scrollTo]);

  const revealNearTop = useCallback(
    (index: number) => scrollTo(listTop + (index - 2) * ROW_HEIGHT),
    [listTop, scrollTo],
  );

  // A scroll request often arrives before the commit it is about: the selection
  // changes in a transition, and a search may have to be cleared first.
  const centerPending = useRef(selectedCommitHash != null);
  const previousRequest = useRef(scrollRequest);
  useEffect(() => {
    if (previousRequest.current === scrollRequest) return undefined;
    previousRequest.current = scrollRequest;
    centerPending.current = true;
    window.clearTimeout(selectTimer.current);
    setCursor(null);
    return undefined;
  }, [scrollRequest]);

  const shown = useRef({ rows, listTop, hash: null as string | null, index: -1 });
  useLayoutEffect(() => {
    const before = shown.current;
    const list = listRef.current;
    shown.current = { rows, listTop, hash: activeHash, index: activeIndex };
    if (!list) return;

    if (before.rows === rows && before.listTop !== listTop && scrollTop.current > 0) {
      scrollTo(scrollTop.current + listTop - before.listTop);
    } else if (before.rows !== rows && before.rows.length > 0) {
      const offset = before.listTop + before.index * ROW_HEIGHT - scrollTop.current;
      const wasVisible = before.index >= 0 && offset > -ROW_HEIGHT && offset < list.clientHeight;
      if (wasVisible && before.hash === activeHash && activeIndex >= 0) {
        // New commits, or a search that ends: the selected row stays where it was.
        scrollTo(listTop + activeIndex * ROW_HEIGHT - offset);
      } else if (rows.length < before.rows.length || !indexByHash.has(before.rows[0].entry.full_hash)) {
        scrollTo(0);
      }
    }
    if (activeIndex < 0) return;
    if (centerPending.current) {
      reveal(activeIndex, true);
      if (before.hash !== activeHash) centerPending.current = false;
    } else if (before.hash !== activeHash) {
      reveal(activeIndex, false);
    }
  }, [activeHash, activeIndex, indexByHash, listTop, reveal, rows, scrollTo]);

  // The same branch tip can be asked for twice: then only the request changes.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const { index } = shown.current;
      if (!centerPending.current || index < 0) return;
      reveal(index, true);
      centerPending.current = false;
    }, 120);
    return () => window.clearTimeout(timer);
  }, [reveal, scrollRequest]);

  useEffect(() => {
    if (selectedCommitHash == null || selectedCommitHash === cursor) {
      window.clearTimeout(selectTimer.current);
      setCursor(null);
    }
    // Only when the parent's selection changes; the cursor is ahead of it on purpose.
  }, [selectedCommitHash]);
  useEffect(() => () => window.clearTimeout(selectTimer.current), []);

  // Not on `canLoadMore`: after a failed load that would ask again without end.
  const nearEnd = last >= rows.length - LOAD_MORE_ROWS + OVERSCAN;
  useEffect(() => {
    if (nearEnd && canLoadMore && !loadingMore) handlers.current.onLoadMore?.();
  }, [nearEnd, viewport.first, rows.length]);

  function select(entry: HistoryEntry, wait = 0) {
    centerPending.current = false;
    window.clearTimeout(selectTimer.current);
    if (entry.hash === selectedCommitHash || entry.full_hash === selectedCommitHash) {
      setCursor(null);
      return;
    }
    setCursor(entry.hash);
    const send = () => handlers.current.onSelectCommit(entry.hash);
    if (wait) selectTimer.current = window.setTimeout(send, wait);
    else send();
  }

  function selectUncommitted() {
    if (!handlers.current.onSelectUncommitted) return;
    centerPending.current = false;
    window.clearTimeout(selectTimer.current);
    setCursor(selectedCommitHash == null ? null : UNCOMMITTED);
    handlers.current.onSelectUncommitted();
  }

  /** Brings one branch forward. Only the style sheet reacts, so no row renders again. */
  function focusBranch(branch: number | null) {
    const list = listRef.current;
    if (!list) return;
    list.classList.toggle("isFocusing", branch != null);
    if (branch != null) list.style.setProperty("--focused-branch", String(branch));
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const row = rowOf(event);
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    if (!row) focusBranch(null);
    else if ((event.target as Element).closest(".commitRef.isBranch")) focusBranch(row.branch);
    else focusBranch(x < graphColumn ? branchAt(row, x, columns) : null);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const top = hasUncommitted && handlers.current.onSelectUncommitted ? -1 : 0;
    const page = Math.max(1, viewport.count - 2);
    const targets: Record<string, number> = {
      ArrowDown: activeIndex + 1,
      ArrowUp: activeIndex < 0 ? top : activeIndex - 1,
      PageDown: activeIndex + page,
      PageUp: activeIndex - page,
      Home: top,
      End: rows.length - 1,
    };
    if (!(event.key in targets)) return;
    event.preventDefault();
    const index = Math.max(top, Math.min(targets[event.key], rows.length - 1));
    if (index < 0) {
      if (!uncommittedActive) selectUncommitted();
      scrollTo(0);
    } else if (index !== activeIndex) select(rows[index].entry, event.repeat ? 120 : 0);
  }

  function rowOf(event: MouseEvent) {
    const element = (event.target as Element).closest<HTMLElement>("[data-index]");
    return element ? rows[Number(element.dataset.index)] : undefined;
  }

  function openMenu(event: MouseEvent<HTMLDivElement>) {
    event.preventDefault();
    const row = rowOf(event);
    if (row) {
      select(row.entry);
      setMenu({ entry: row.entry, x: event.clientX + 2, y: event.clientY + 2 });
    } else if (activeIndex >= 0) {
      // The menu key reports the list itself, so open at the selected row.
      const bounds = event.currentTarget.getBoundingClientRect();
      const y = bounds.top + listTop + (activeIndex + 1) * ROW_HEIGHT - scrollTop.current;
      setMenu({ entry: rows[activeIndex].entry, x: bounds.left + graphColumn, y });
    }
  }

  if (isEmpty) {
    return (
      <div className="placeholder">
        <p>{branches.length === 0 ? "No commits yet" : "No matching commits"}</p>
      </div>
    );
  }

  return (
    <>
      <ActivityStrip
        rows={rows}
        first={viewport.first}
        last={Math.min(rows.length, viewport.first + viewport.count - 1)}
        onReveal={revealNearTop}
      />
      <div
        ref={listRef}
        className="commitList"
        role="listbox"
        aria-label="Commits"
        aria-activedescendant={
          uncommittedActive ? "commit-uncommitted"
            : activeIndex >= first && activeIndex < last ? `commit-${activeIndex}`
            : undefined
        }
        tabIndex={0}
        onScroll={measure}
        onClick={(event) => {
          const row = rowOf(event);
          if (row) select(row.entry);
          else if ((event.target as Element).closest(".isUncommitted")) selectUncommitted();
        }}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => focusBranch(null)}
        onContextMenu={openMenu}
        onKeyDown={handleKeyDown}
      >
        {hasUncommitted ? (
          <div
            id="commit-uncommitted"
            className={`commitRow isUncommitted ${uncommittedActive ? "isSelected" : ""}`}
            style={rowStyle(0, rows[layout.headRow].branch, graphColumn)}
            role="option"
            aria-selected={uncommittedActive}
          >
            <span className="commitNode" style={{ left: laneX(0, columns) - NODE_RADIUS }}>
              <span className="commitFace" />
            </span>
            <span className="commitSubject truncate">
              {uncommittedCount === 1 ? "1 uncommitted change" : `${uncommittedCount} uncommitted changes`}
            </span>
          </div>
        ) : null}
        <div className="commitRows" style={{ height: rows.length * ROW_HEIGHT }}>
          <div className="commitWindow" style={{ top: first * ROW_HEIGHT }}>
            <GraphLines layout={layout} first={first} last={last} columns={columns} uncommitted={hasUncommitted} />
            {rows.slice(first, last).map((row, offset) => (
              <CommitRow
                key={row.entry.full_hash}
                row={row}
                index={first + offset}
                count={rows.length}
                branches={branches}
                nodeX={laneX(row.lane, columns)}
                graphColumn={graphColumn}
                selected={first + offset === activeIndex}
                dateFormat={dateFormat}
              />
            ))}
          </div>
        </div>
        {loadingMore ? <p className="commitsLoading" role="status">Loading older commits…</p> : null}
      </div>

      {menu ? (
        <CommitMenu {...menu} actions={handlers.current} onClose={closeMenu} />
      ) : null}
    </>
  );
});

const CommitRow = memo(function CommitRow({
  row,
  index,
  count,
  branches,
  nodeX,
  graphColumn,
  selected,
  dateFormat,
}: {
  row: GraphRow;
  index: number;
  count: number;
  branches: BranchInfo[];
  nodeX: number;
  graphColumn: number;
  selected: boolean;
  dateFormat: DateFormat;
}) {
  const { entry } = row;
  const labels = refLabels(entry.refs, branches);
  const hidden = labels.slice(VISIBLE_REFS);
  const body = entry.body_summary.trim().split("\n", 1)[0];

  return (
    <div
      id={`commit-${index}`}
      className={`commitRow ${selected ? "isSelected" : ""} ${row.elsewhere ? "isElsewhere" : ""}`}
      style={rowStyle(row.color, row.branch, graphColumn)}
      role="option"
      aria-selected={selected}
      aria-setsize={count}
      aria-posinset={index + 1}
      data-index={index}
    >
      <span
        className={`commitNode ${row.merge ? "isMerge" : ""}`}
        style={{ left: nodeX - NODE_RADIUS }}
        title={`${entry.author} <${entry.author_email}>`}
      >
        <span className="commitFace">
          {row.merge ? (
            <GitMerge size={11} strokeWidth={2.75} aria-hidden="true" />
          ) : (
            <AuthorAvatar author={entry.author} email={entry.author_email} />
          )}
        </span>
      </span>
      <span className="commitRowText">
        {labels.length > 0 ? (
          <span className="commitRefs">
            {labels.slice(0, VISIBLE_REFS).map((label) => <CommitRef key={`${label.kind}:${label.name}`} label={label} />)}
            {hidden.length > 0 ? (
              <span className="commitRefsMore" title={hidden.map((label) => label.title).join("\n")}>
                +{hidden.length}
              </span>
            ) : null}
          </span>
        ) : null}
        <span className="commitWords">
          <span className="commitSubject truncate" title={entry.subject}>{entry.subject}</span>
          {body ? <span className="commitBody truncate">{body}</span> : null}
        </span>
      </span>
      <span className="commitAuthor truncate" title={`${entry.author} <${entry.author_email}>`}>{entry.author}</span>
      <span className="commitDate" title={entry.date}>{formatCommitDate(entry.date, dateFormat)}</span>
      <span className="commitHash">{entry.hash}</span>
    </div>
  );
});

function CommitRef({ label: { kind, name, title, synced } }: { label: RefLabel }) {
  const Icon = kind === "tag" ? Tag : kind === "remote" ? Cloud : GitBranch;
  return (
    <span className={`commitRef ${kind} ${kind === "tag" ? "" : "isBranch"}`} title={title}>
      <Icon size={12} aria-hidden="true" />
      <span className="truncate">{name}</span>
      {synced ? <CloudCheck size={13} aria-label="In sync" /> : null}
    </span>
  );
}

const rowStyle = (color: number, branch: number, graphColumn: number) =>
  ({ "--lane": laneColor(color), "--wash": color === 0 ? "0%" : "4%", "--graph-width": `${graphColumn}px`, ...branchStyle(branch) }) as CSSProperties;

function headHash(history: HistoryEntry[], branches: BranchInfo[]) {
  const entry = history.find((item) => item.refs.some((ref) => ref.current || ref.kind === "head"));
  return entry ? entry.full_hash || entry.hash : branches.find((branch) => branch.head)?.hash;
}

function formatCommitDate(value: string, format: DateFormat) {
  const timestamp = Date.parse(`${value}T00:00:00`);
  // The backend sends `--date=short` (YYYY-MM-DD), which is already the
  // absolute form we want to show.
  if (format === "absolute" || !Number.isFinite(timestamp)) return value;

  const days = Math.max(0, Math.floor((Date.now() - timestamp) / 86_400_000));
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return ago(days, "day");
  if (days < 30) return ago(Math.floor(days / 7), "week");
  if (days < 365) return ago(Math.floor(days / 30), "month");
  return ago(Math.floor(days / 365), "year");
}

const ago = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"} ago`;
