import { ChevronRight, ChevronsDownUp, ChevronsUpDown, Folder, ListTree, Minus, Plus, Rows3 } from "lucide-react";
import { useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent } from "react";
import type { FileChange } from "../../types";
import { ChangeStats, fileCount, sumChanges } from "./ChangeStats";
import { FileIcon } from "./FileIcon";
import { fileRows, type FileRow, type FileViewMode } from "./fileTree";

interface ListedFile {
  path: string;
  status: string;
  kind?: FileChange["kind"];
  old_path?: string | null;
  additions: number | null;
  deletions: number | null;
}

/** What a list with a Stage or Unstage button on every row needs on top. */
interface FileListActions<T> {
  label: "Stage" | "Unstage";
  busy: boolean;
  /** Paths picked together. The row actions then apply to all of them. */
  onPick: (paths: ReadonlySet<string>) => void;
  onRun: (row: FileRow<T>) => void;
  onContextMenu: (event: MouseEvent<HTMLElement>, row: FileRow<T>) => void;
  onDragStart: (event: DragEvent<HTMLElement>, row: FileRow<T>) => void;
}

interface FileListProps<T> {
  files: T[];
  viewMode: FileViewMode;
  closedFolders: ReadonlySet<string>;
  onClosedFoldersChange: (closed: ReadonlySet<string>) => void;
  openPath: string | null;
  selection: ReadonlySet<string>;
  onOpen: (file: T) => void;
  actions?: FileListActions<T>;
}

const NOTHING: ReadonlySet<string> = new Set();

/** Changed files, flat or as a tree. Put `moveBetweenRows` on an element around it. */
export function FileList<T extends ListedFile>({
  files,
  viewMode,
  closedFolders,
  onClosedFoldersChange,
  openPath,
  selection,
  onOpen,
  actions,
}: FileListProps<T>) {
  const [focusedKey, setFocusedKey] = useState("");
  const anchorRef = useRef("");
  const rows = useMemo(() => fileRows(files, viewMode, closedFolders), [files, viewMode, closedFolders]);
  // One tab stop per list, so the commit form is not a hundred tabs away.
  const tabStop = rows.some((row) => row.key === focusedKey) ? focusedKey : rows[0]?.key;
  const isPicked = (row: FileRow<T>) => row.files.every((file) => selection.has(file.path));

  function click(event: MouseEvent, row: FileRow<T>) {
    if (actions && event.shiftKey) {
      const end = rows.indexOf(row);
      const anchor = rows.findIndex((item) => item.key === (anchorRef.current || `file:${openPath}`));
      const start = anchor < 0 ? end : anchor;
      const range = rows.slice(Math.min(start, end), Math.max(start, end) + 1)
        // An open folder at the edge of the range is only passed over, not picked whole.
        .filter((item) => !item.isFolder || closedFolders.has(item.path));
      actions.onPick(new Set(range.flatMap((item) => item.files.map((file) => file.path))));
      return;
    }
    anchorRef.current = row.key;
    if (actions && (event.metaKey || event.ctrlKey)) {
      const next = new Set(selection);
      const remove = isPicked(row);
      for (const { path } of row.files) {
        if (remove) next.delete(path);
        else next.add(path);
      }
      actions.onPick(next);
    } else if (row.isFolder) {
      const next = new Set(closedFolders);
      if (!next.delete(row.path)) next.add(row.path);
      onClosedFoldersChange(next);
    } else {
      actions?.onPick(NOTHING);
      onOpen(row.files[0]);
    }
  }

  function handleKey(event: KeyboardEvent, row: FileRow<T>) {
    if (!actions) return;
    // A range made with Shift and the arrows starts where the arrows had come to.
    if (event.key.startsWith("Arrow")) {
      if (!event.shiftKey) anchorRef.current = "";
      else anchorRef.current ||= row.key;
      return;
    }
    if (event.key === " " && !row.isFolder) {
      if (!actions.busy && !event.repeat) actions.onRun(row);
    } else if (event.key === "a" && (event.metaKey || event.ctrlKey)) {
      actions.onPick(new Set(files.map((file) => file.path)));
    } else if (event.key === "Escape" && selection.size > 1) {
      actions.onPick(NOTHING);
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <ul className={`fileList ${viewMode === "tree" ? "isTree" : ""}`}>
      {rows.map((row) => {
        const file = row.isFolder ? null : row.files[0];
        const picked = isPicked(row);
        const folded = closedFolders.has(row.path);
        const tabIndex = row.key === tabStop ? 0 : -1;
        const target = actions && picked && selection.size > row.files.length ? fileCount(selection.size) : row.name;

        return (
          <li
            key={row.key}
            className={`paneRow ${picked ? "isSelected" : ""}`}
            draggable={actions ? true : undefined}
            onDragStart={actions && ((event) => actions.onDragStart(event, row))}
            onContextMenu={actions && ((event) => actions.onContextMenu(event, row))}
          >
            <button
              className="rowMain"
              type="button"
              data-row={row.key}
              style={row.depth > 0 ? { paddingLeft: `calc(var(--row-inset) + ${row.depth * 12}px)` } : undefined}
              tabIndex={tabIndex}
              title={file?.old_path && file.old_path !== file.path ? `${file.old_path} → ${file.path}` : row.path}
              aria-label={file ? describe(file) : `${row.path}, ${fileCount(row.files.length)}`}
              aria-expanded={file ? undefined : !folded}
              aria-current={(file !== null && file.path === openPath) || undefined}
              onFocus={() => setFocusedKey(row.key)}
              onClick={(event) => click(event, row)}
              onKeyDown={(event) => handleKey(event, row)}
            >
              {file ? (
                <FileIcon name={row.name} kind={file.kind} />
              ) : (
                <>
                  <ChevronRight size={14} className={`foldIcon ${folded ? "" : "isOpen"}`} />
                  <Folder size={14} className="rowIcon" />
                </>
              )}
              <span className="rowName">{file?.kind === "directory" ? `${row.name}/` : row.name}</span>
              <span className="rowDetail">
                {file ? (viewMode === "path" ? row.directory : null) : fileCount(row.files.length)}
              </span>
              <ChangeStats {...(file ?? sumChanges(row.files))} />
              {file ? <StatusLetter status={file.status} /> : <span className="rowStatus" />}
            </button>
            {actions ? (
              <button
                className="button compact stageButton"
                type="button"
                tabIndex={tabIndex}
                title={`${actions.label} ${target}`}
                aria-label={`${actions.label} ${target}`}
                disabled={actions.busy}
                onClick={() => actions.onRun(row)}
              >
                <span>{actions.label}</span>
                {actions.label === "Stage" ? <Plus size={14} /> : <Minus size={14} />}
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function FileViewControls({ mode, onModeChange, allOpen, onExpandAll, onCollapseAll }: {
  mode: FileViewMode;
  onModeChange: (mode: FileViewMode) => void;
  allOpen: boolean;
  onExpandAll: () => void;
  onCollapseAll: () => void;
}) {
  const foldLabel = allOpen ? "Collapse all" : "Expand all";
  const modeLabel = mode === "path" ? "Show as tree" : "Show as list";
  return (
    <span className="viewControls">
      {mode === "tree" ? (
        <button className="iconButton small" type="button" title={foldLabel} aria-label={foldLabel}
          onClick={allOpen ? onCollapseAll : onExpandAll}>
          {allOpen ? <ChevronsDownUp size={15} /> : <ChevronsUpDown size={15} />}
        </button>
      ) : null}
      <button className="iconButton small" type="button" title={modeLabel} aria-label={modeLabel}
        onClick={() => onModeChange(mode === "path" ? "tree" : "path")}>
        {mode === "path" ? <ListTree size={15} /> : <Rows3 size={15} />}
      </button>
    </span>
  );
}

/** Up and down walk every row in the element, with Shift they pick. An open diff follows the focus. */
export function moveBetweenRows(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  const rows = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-row]")];
  const index = rows.indexOf(document.activeElement as HTMLButtonElement);
  const next = rows[index + step];
  if (index < 0 || !next) return;
  event.preventDefault();
  next.focus();
  if (event.shiftKey) {
    // A range stays inside one list.
    if (next.closest("ul") === rows[index].closest("ul")) {
      next.dispatchEvent(new window.MouseEvent("click", { bubbles: true, shiftKey: true }));
    }
  } else if (next.dataset.row?.startsWith("file:") && rows.some((row) => row.hasAttribute("aria-current"))) {
    next.click();
  }
}

function describe(file: ListedFile) {
  const lines = file.additions === null ? "" : `, ${file.additions} added, ${file.deletions ?? 0} deleted`;
  return `${file.path}, ${file.status}${file.kind === "submodule" ? " submodule" : ""}${lines}`;
}

function StatusLetter({ status }: { status: string }) {
  const letter = status === "Untracked" ? "U" : status[0];
  return <span className={`rowStatus is${letter}`} title={status}>{letter}</span>;
}
