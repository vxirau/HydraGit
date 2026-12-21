import { ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent } from "react";
import { revealLabel } from "../../lib/platform";
import type { FileChange } from "../../types";
import { useDialogs } from "../shared/Dialogs";
import { ChangeStats, fileCount, sumChanges } from "./ChangeStats";
import type { SelectedWorkingTreeFile } from "./ChangesSidebar";
import { ContextMenu, menuPoint, type MenuPoint } from "./ContextMenu";
import { FileList, moveBetweenRows } from "./FileList";
import { splitPath, type FileRow, type FileViewMode } from "./fileTree";

export type Side = "unstaged" | "staged";
export type ClosedFolders = Record<Side, ReadonlySet<string>>;

interface WorkingTreePanelProps {
  files: Record<Side, FileChange[]>;
  viewMode: FileViewMode;
  closedFolders: ClosedFolders;
  onClosedFoldersChange: (closed: ClosedFolders) => void;
  selectedFile: SelectedWorkingTreeFile | null;
  onSelectFile: (file: SelectedWorkingTreeFile) => void;
  onStageAll: () => void;
  onStagePaths: (filePaths: string[]) => void;
  onUnstagePaths: (filePaths: string[]) => void;
  onDiscardPaths: (filePaths: string[], staged: boolean) => void;
  onIgnorePath: (filePath: string) => void;
  onRevealFile: (filePath: string) => void;
  busy: boolean;
  confirmDiscard: boolean;
}

const fileDragType = "application/x-hydragit-files";
const labels = {
  unstaged: { title: "Unstaged", action: "Stage", all: "Stage all", empty: "No unstaged changes" },
  staged: { title: "Staged", action: "Unstage", all: "Unstage all", empty: "Nothing staged yet" },
} as const;

// Outlives the panel, which is gone while a commit is shown.
let sessionSplit = 0.5;

/** What is left out of the next commit, and below it what goes in. */
export function WorkingTreePanel({
  files,
  viewMode,
  closedFolders,
  onClosedFoldersChange,
  selectedFile,
  onSelectFile,
  onStageAll,
  onStagePaths,
  onUnstagePaths,
  onDiscardPaths,
  onIgnorePath,
  onRevealFile,
  busy,
  confirmDiscard,
}: WorkingTreePanelProps) {
  const { confirm } = useDialogs();
  const { staged, unstaged } = files;
  const [folded, setFolded] = useState<Record<Side, boolean>>({ unstaged: false, staged: false });
  const [split, setSplit] = useState(sessionSplit);
  const [picked, setPicked] = useState<{ side: Side; paths: ReadonlySet<string> } | null>(null);
  const [menu, setMenu] = useState<{ at: MenuPoint; side: Side; row: FileRow<FileChange> } | null>(null);
  const [drag, setDrag] = useState<{ from: Side; paths: string[] } | null>(null);
  const [overTarget, setOverTarget] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const nextFocusRef = useRef<{ side: Side; key?: string } | null>(null);

  // Several picked files, or else the one whose diff is open.
  const selection = useMemo(() => {
    const pickedIn = (side: Side) =>
      files[side].filter((file) => picked?.side === side && picked.paths.has(file.path)).map((file) => file.path);
    const result = { unstaged: new Set(pickedIn("unstaged")), staged: new Set(pickedIn("staged")) };
    if (selectedFile && result.unstaged.size + result.staged.size === 0) {
      result[selectedFile.staged ? "staged" : "unstaged"].add(selectedFile.path);
    }
    return result;
  }, [files, picked, selectedFile]);

  // Staging removes the focused row. Continue on its neighbour, so a run of
  // files can be staged with Space alone.
  useEffect(() => {
    const target = nextFocusRef.current;
    const panel = panelRef.current;
    if (!target || !panel) return;
    nextFocusRef.current = null;
    if (panel.contains(document.activeElement)) return;
    const rows = rowsOf(target.side);
    (rows.find((row) => row.dataset.row === target.key) ?? rows[0] ?? panel.querySelector<HTMLElement>("[data-row]"))?.focus();
  }, [staged, unstaged]);

  const moveRef = useRef(move);
  moveRef.current = move;
  useEffect(() => {
    if (!drag) return undefined;
    const isOver = (event: Event) =>
      event.target instanceof Element && event.target.closest(`[data-side="${otherSide(drag.from)}"]`) !== null;
    const handleOver = (event: globalThis.DragEvent) => {
      const over = isOver(event);
      if (over && event.dataTransfer) {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      }
      setOverTarget(over);
    };
    const end = () => {
      setDrag(null);
      setOverTarget(false);
    };
    const handleDrop = (event: globalThis.DragEvent) => {
      if (isOver(event)) {
        event.preventDefault();
        moveRef.current(drag.from, drag.paths);
      }
      end();
    };
    window.addEventListener("dragover", handleOver);
    window.addEventListener("drop", handleDrop);
    window.addEventListener("dragend", end);
    return () => {
      window.removeEventListener("dragover", handleOver);
      window.removeEventListener("drop", handleDrop);
      window.removeEventListener("dragend", end);
    };
  }, [drag]);

  function rowsOf(side: Side) {
    return [...(panelRef.current?.querySelectorAll<HTMLElement>(`[data-side="${side}"] [data-row]`) ?? [])];
  }

  /** Acting on one of several picked rows acts on all of them. */
  function targetsOf(side: Side, row: FileRow<FileChange>) {
    const paths = row.files.map((file) => file.path);
    return paths.every((path) => selection[side].has(path)) ? [...selection[side]] : paths;
  }

  function move(from: Side, paths: string[]) {
    if (busy || paths.length === 0) return;
    if (panelRef.current?.contains(document.activeElement)) {
      const rows = rowsOf(from);
      const moving = new Set(paths.map((path) => `file:${path}`));
      const stays = (row: HTMLElement) => row.dataset.row?.startsWith("file:") && !moving.has(row.dataset.row);
      const index = rows.findIndex((row) => row.closest("li")?.contains(document.activeElement));
      const next = rows.slice(index + 1).find(stays) ?? rows.slice(0, Math.max(index, 0)).reverse().find(stays);
      nextFocusRef.current = { side: from, key: next?.dataset.row };
    }
    setPicked(null);
    (from === "unstaged" ? onStagePaths : onUnstagePaths)(paths);
  }

  async function discard(side: Side, paths: string[]) {
    const target = paths.length === 1 ? splitPath(paths[0]).name : fileCount(paths.length);
    if (confirmDiscard) {
      const confirmed = await confirm({
        title: `Discard changes in ${target}?`,
        message: "This cannot be undone. New files are deleted.",
        confirmLabel: "Discard changes",
        destructive: true,
      });
      if (!confirmed) return;
    }
    setPicked(null);
    onDiscardPaths(paths, side === "staged");
  }

  function startDrag(event: DragEvent<HTMLElement>, side: Side, row: FileRow<FileChange>) {
    const paths = targetsOf(side, row);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(fileDragType, side);
    event.dataTransfer.setData("text/plain", paths.join("\n"));
    // WebKit cancels the drag if the DOM mutates during dragstart, so the
    // re-rendering state update must wait one frame.
    requestAnimationFrame(() => setDrag({ from: side, paths }));
  }

  function changeSplit(value: number) {
    sessionSplit = Math.min(0.85, Math.max(0.15, value));
    setSplit(sessionSplit);
  }

  function dragDivider(event: PointerEvent<HTMLElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const panel = panelRef.current?.getBoundingClientRect();
    if (panel) changeSplit((event.clientY - panel.top) / panel.height);
  }

  function list(side: Side) {
    const { title, action, all, empty } = labels[side];
    const open = !folded[side];
    const isTarget = drag !== null && drag.from !== side;
    const share = side === "unstaged" ? split : 1 - split;

    return (
      <section
        className={["stageList", open ? "" : "isFolded", isTarget && overTarget ? "isDropTarget" : ""].filter(Boolean).join(" ")}
        style={open ? { flexGrow: share } : undefined}
        aria-label={title}
        data-side={side}
      >
        <div className="groupHeader">
          <button className="groupToggle" type="button" aria-expanded={open}
            onClick={() => setFolded((current) => ({ ...current, [side]: open }))}>
            <ChevronRight size={14} className={`foldIcon ${open ? "isOpen" : ""}`} />
            <span className="groupTitle">{title}</span>
            <span className="groupCount">{files[side].length}</span>
          </button>
          <ChangeStats {...sumChanges(files[side])} />
          <button
            className="button compact"
            type="button"
            disabled={busy || files[side].length === 0}
            onClick={side === "unstaged" ? onStageAll : () => move(side, staged.map((file) => file.path))}
          >
            {all}
          </button>
        </div>
        {open ? (
          <div className="paneScroll">
            {files[side].length === 0 ? <p className="paneNote">{empty}</p> : (
              <FileList
                files={files[side]}
                viewMode={viewMode}
                closedFolders={closedFolders[side]}
                onClosedFoldersChange={(closed) => onClosedFoldersChange({ ...closedFolders, [side]: closed })}
                openPath={selectedFile?.staged === (side === "staged") ? selectedFile.path : null}
                selection={selection[side]}
                onOpen={(file) => onSelectFile({ path: file.path, status: file.status, staged: side === "staged" })}
                actions={{
                  label: action,
                  busy,
                  onPick: (paths) => setPicked({ side, paths }),
                  onRun: (row) => move(side, targetsOf(side, row)),
                  onContextMenu: (event, row) => setMenu({ at: menuPoint(event), side, row }),
                  onDragStart: (event, row) => startDrag(event, side, row),
                }}
              />
            )}
          </div>
        ) : null}
      </section>
    );
  }

  function menuGroups(side: Side, row: FileRow<FileChange>) {
    const paths = targetsOf(side, row);
    const several = paths.length > row.files.length;
    const what = several ? fileCount(paths.length) : row.isFolder ? "folder" : row.files[0].kind;
    const copied = several ? paths.join("\n") : row.path;
    return [
      [{ label: `${labels[side].action} ${what}`, disabled: busy, run: () => move(side, paths) }],
      [
        {
          label: `Discard changes${confirmDiscard ? "…" : ""}`,
          disabled: busy,
          danger: true,
          run: () => void discard(side, paths),
        },
        ...(several ? [] : [{ label: "Add to .gitignore", disabled: busy, run: () => onIgnorePath(row.path) }]),
      ],
      [
        {
          label: several ? "Copy paths" : "Copy path",
          run: () => void navigator.clipboard.writeText(copied).catch(() => undefined),
        },
        ...(several ? [] : [{ label: revealLabel, run: () => onRevealFile(row.path) }]),
      ],
    ];
  }

  return (
    <>
      <div
        ref={panelRef}
        className={`stageLists ${drag ? "isDragging" : ""}`}
        aria-busy={busy}
        onKeyDown={moveBetweenRows}
      >
        {list("unstaged")}
        {folded.unstaged || folded.staged ? null : (
          <div
            className="stageDivider"
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize the lists"
            aria-valuemin={15}
            aria-valuemax={85}
            aria-valuenow={Math.round(split * 100)}
            tabIndex={0}
            onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
            onPointerMove={dragDivider}
            onDoubleClick={() => changeSplit(0.5)}
            onKeyDown={(event) => {
              const step = { ArrowDown: 0.05, ArrowUp: -0.05 }[event.key];
              if (!step) return;
              event.preventDefault();
              changeSplit(split + step);
            }}
          />
        )}
        {list("staged")}
      </div>
      {menu ? <ContextMenu at={menu.at} groups={menuGroups(menu.side, menu.row)} onClose={() => setMenu(null)} /> : null}
    </>
  );
}

function otherSide(side: Side): Side {
  return side === "staged" ? "unstaged" : "staged";
}
