import { useEffect, useMemo, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import type { FileChange } from "../../types";

export type WorkingTreeViewMode = "path" | "tree";

interface WorkingTreePanelProps {
  title: string;
  files: FileChange[];
  actionLabel: string;
  emptyLabel: string;
  viewMode: WorkingTreeViewMode;
  selectedFilePath?: string | null;
  onViewModeChange: (mode: WorkingTreeViewMode) => void;
  onSelectFile?: (file: FileChange) => void;
  onActionAll?: () => void;
  onActionFile: (filePath: string) => void;
  onActionPaths?: (filePaths: string[]) => void;
  onDiscardPaths: (filePaths: string[]) => void;
  onIgnorePath: (filePath: string) => void;
}

interface ContextMenuState {
  x: number;
  y: number;
  node: TreeNode;
}

interface TreeNode {
  id: string;
  name: string;
  path: string;
  kind: "directory" | "file" | "submodule";
  children: TreeNode[];
  change?: FileChange;
  fileCount: number;
  statusSummary: string;
}

export function WorkingTreePanel({
  title,
  files,
  actionLabel,
  emptyLabel,
  viewMode,
  selectedFilePath,
  onViewModeChange,
  onSelectFile,
  onActionAll,
  onActionFile,
  onActionPaths,
  onDiscardPaths,
  onIgnorePath,
}: WorkingTreePanelProps) {
  const [expandedPaths, setExpandedPaths] = useState<Record<string, boolean>>({});
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const tree = useMemo(() => buildTree(files), [files]);
  const canExpandAll = tree.length > 0;

  useEffect(() => {
    if (!contextMenu) {
      return undefined;
    }

    const close = () => setContextMenu(null);
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
      }
    };

    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", handleEscape);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", handleEscape);
      window.removeEventListener("resize", close);
    };
  }, [contextMenu]);

  function toggleNode(path: string) {
    setExpandedPaths((current) => ({
      ...current,
      [path]: !current[path],
    }));
  }

  function setAllExpanded(expanded: boolean) {
    const next: Record<string, boolean> = {};
    walkNodes(tree, (node) => {
      if (node.kind === "directory") {
        next[node.path] = expanded;
      }
    });
    setExpandedPaths(next);
  }

  return (
    <div className="panelSection workingTreePanel">
      <div className="panelSectionHeader workingTreeHeader">
        <div className="workingTreeHeaderMeta">
          <div className="sectionTitle">
            {title} ({files.length})
          </div>
          {viewMode === "tree" ? (
            <button
              className="workingTreeExpandToggle"
              type="button"
              onClick={() => setAllExpanded(true)}
              disabled={!canExpandAll}
            >
              Expand All
            </button>
          ) : null}
        </div>

        <div className="workingTreeHeaderActions">
          <div className="workingTreeViewToggle" role="tablist" aria-label={`${title} view mode`}>
            <button
              className={viewMode === "path" ? "isActive" : ""}
              type="button"
              onClick={() => onViewModeChange("path")}
            >
              Path
            </button>
            <button
              className={viewMode === "tree" ? "isActive" : ""}
              type="button"
              onClick={() => onViewModeChange("tree")}
            >
              Tree
            </button>
          </div>
          {onActionAll ? (
            <button
              className="secondaryButton sidebarActionButton"
              onClick={onActionAll}
              disabled={files.length === 0}
            >
              {actionLabel} All
            </button>
          ) : null}
        </div>
      </div>

      {files.length === 0 ? (
        <div className="emptyList">{emptyLabel}</div>
      ) : viewMode === "path" ? (
        <div className="changeList">
          {files.map((change) => (
            <div
              key={change.path}
              className={`changeRow workingTreePathRow ${selectedFilePath === change.path ? "isSelected" : ""}`}
              role={onSelectFile ? "button" : undefined}
              tabIndex={onSelectFile ? 0 : undefined}
              onClick={() => onSelectFile?.(change)}
              onKeyDown={(event) => {
                if (!onSelectFile || (event.key !== "Enter" && event.key !== " ")) {
                  return;
                }
                event.preventDefault();
                onSelectFile(change);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                setContextMenu({
                  x: event.clientX,
                  y: event.clientY,
                  node: {
                    id: change.path,
                    name: basename(change.path),
                    path: change.path,
                    kind: change.kind === "submodule" ? "submodule" : change.kind === "directory" ? "directory" : "file",
                    children: [],
                    change,
                    fileCount: 1,
                    statusSummary: change.status,
                  },
                });
              }}
            >
              <div className="changeMeta">
                <strong title={change.path}>{basename(change.path)}</strong>
                <span className="changePath">{change.path}</span>
                <span className="workingTreeRowMeta">
                  <span className="workingTreeNodeIcon isLeaf">
                    <NodeIcon nodeKind={change.kind} />
                  </span>
                  <span className={`changeStatusBadge ${statusClassName(change.status)}`}>
                    {change.status}
                  </span>
                </span>
              </div>
              <button
                className="secondaryButton sidebarActionButton"
                onClick={(event) => {
                  event.stopPropagation();
                  onActionFile(change.path);
                }}
              >
                {actionLabel}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="workingTreeTree">
          {tree.map((node) => (
            <TreeRow
              key={node.id}
              node={node}
              depth={0}
              expandedPaths={expandedPaths}
              onToggleNode={toggleNode}
             onActionFile={onActionFile}
              onActionPaths={onActionPaths}
              onDiscardPaths={onDiscardPaths}
              onIgnorePath={onIgnorePath}
              selectedFilePath={selectedFilePath}
              onSelectFile={onSelectFile}
              actionLabel={actionLabel}
              onOpenContextMenu={(event, nextNode) => {
                event.preventDefault();
                setContextMenu({
                  x: event.clientX,
                  y: event.clientY,
                  node: nextNode,
                });
              }}
            />
          ))}
        </div>
      )}

      {contextMenu ? (
        <div
          className="commitContextMenu workingTreeContextMenu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {contextMenu.node.kind === "file" ? (
            <button
              type="button"
              className="commitContextMenuItem"
              onClick={() => {
                onActionFile(contextMenu.node.path);
                setContextMenu(null);
              }}
            >
              {actionLabel} file
            </button>
          ) : contextMenu.node.kind === "submodule" ? (
            <button
              type="button"
              className="commitContextMenuItem"
              onClick={() => {
                onActionFile(contextMenu.node.path);
                setContextMenu(null);
              }}
            >
              {actionLabel} submodule
            </button>
          ) : onActionPaths ? (
            <button
              type="button"
              className="commitContextMenuItem"
              onClick={() => {
                onActionPaths(collectActionPaths(contextMenu.node));
                setContextMenu(null);
              }}
            >
              {actionLabel} folder
            </button>
          ) : (
            <button
              type="button"
              className="commitContextMenuItem"
              onClick={() => {
                toggleNode(contextMenu.node.path);
                setContextMenu(null);
              }}
            >
              {expandedPaths[contextMenu.node.path] ? "Collapse folder" : "Expand folder"}
            </button>
          )}
          <div className="commitContextMenuDivider" />
          <button
            type="button"
            className="commitContextMenuItem"
            onClick={() => {
              const paths = collectActionPaths(contextMenu.node);
              if (window.confirm(`Discard changes for ${paths.length === 1 ? paths[0] : `${paths.length} paths`}?`)) {
                onDiscardPaths(paths);
              }
              setContextMenu(null);
            }}
          >
            Discard changes
          </button>
          <button
            type="button"
            className="commitContextMenuItem"
            onClick={() => {
              onIgnorePath(contextMenu.node.path);
              setContextMenu(null);
            }}
          >
            Add to .gitignore
          </button>
          <div className="commitContextMenuDivider" />
          <button
            type="button"
            className="commitContextMenuItem"
            onClick={() => {
              void navigator.clipboard.writeText(contextMenu.node.path);
              setContextMenu(null);
            }}
          >
            Copy path
          </button>
        </div>
      ) : null}
    </div>
  );
}

function TreeRow({
  node,
  depth,
  expandedPaths,
  onToggleNode,
  onActionFile,
  onActionPaths,
  onDiscardPaths,
  onIgnorePath,
  selectedFilePath,
  onSelectFile,
  actionLabel,
  onOpenContextMenu,
}: {
  node: TreeNode;
  depth: number;
  expandedPaths: Record<string, boolean>;
  onToggleNode: (path: string) => void;
  onActionFile: (filePath: string) => void;
  onActionPaths?: (filePaths: string[]) => void;
  onDiscardPaths: (filePaths: string[]) => void;
  onIgnorePath: (filePath: string) => void;
  selectedFilePath?: string | null;
  onSelectFile?: (file: FileChange) => void;
  actionLabel: string;
  onOpenContextMenu: (event: ReactMouseEvent<HTMLDivElement>, node: TreeNode) => void;
}) {
  const isExpanded = expandedPaths[node.path] ?? depth === 0;
  const isDirectory = node.kind === "directory";
  const isSelectableFile = !isDirectory && node.change;
  const fileCountLabel = isDirectory
    ? `${node.fileCount} ${node.fileCount === 1 ? "file" : "files"}`
    : null;

  return (
    <>
      <div
        className={`workingTreeTreeRow ${isDirectory ? "isDirectory" : "isFile"} ${!isDirectory && selectedFilePath === node.path ? "isSelected" : ""}`}
        style={{ paddingLeft: `${depth * 0.85 + 0.35}rem` }}
        role={isSelectableFile && onSelectFile ? "button" : undefined}
        tabIndex={isSelectableFile && onSelectFile ? 0 : undefined}
        onClick={() => {
          if (!isDirectory && node.change) {
            onSelectFile?.(node.change);
          }
        }}
        onKeyDown={(event) => {
          if (isDirectory || !node.change || !onSelectFile || (event.key !== "Enter" && event.key !== " ")) {
            return;
          }
          event.preventDefault();
          onSelectFile(node.change);
        }}
        onContextMenu={(event) => onOpenContextMenu(event, node)}
      >
        {isDirectory ? (
          <button
            className="workingTreeTreeToggle"
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onToggleNode(node.path);
            }}
            aria-label={isExpanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
          >
            <TreeDisclosureIcon isExpanded={isExpanded} />
          </button>
        ) : (
          <span className="workingTreeTreeSpacer" />
        )}
        <span className="workingTreeNodeIcon">
          {isDirectory ? <FolderIcon isExpanded={isExpanded} /> : <NodeIcon nodeKind={node.kind} />}
        </span>
        <span className={`workingTreeTreeName ${isDirectory ? "" : "isLeaf"}`}>{node.name}</span>
        <span className="workingTreeTreeStatus">
          {fileCountLabel ? <span className="workingTreeTreeCount">{fileCountLabel}</span> : null}
          {node.statusSummary ? <span>{node.statusSummary}</span> : null}
        </span>
        {!isDirectory ? (
          <button
            className="secondaryButton sidebarActionButton workingTreeInlineAction"
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onActionFile(node.path);
            }}
          >
            {actionLabel}
          </button>
        ) : onActionPaths ? (
          <button
            className="secondaryButton sidebarActionButton workingTreeInlineAction"
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onActionPaths(collectActionPaths(node));
            }}
          >
            {actionLabel}
          </button>
        ) : null}
      </div>

      {isDirectory && isExpanded
        ? node.children.map((child) => (
            <TreeRow
              key={child.id}
              node={child}
              depth={depth + 1}
              expandedPaths={expandedPaths}
              onToggleNode={onToggleNode}
              onActionFile={onActionFile}
              onActionPaths={onActionPaths}
              onDiscardPaths={onDiscardPaths}
              onIgnorePath={onIgnorePath}
              selectedFilePath={selectedFilePath}
              onSelectFile={onSelectFile}
              actionLabel={actionLabel}
              onOpenContextMenu={onOpenContextMenu}
            />
          ))
        : null}
    </>
  );
}

function buildTree(files: FileChange[]): TreeNode[] {
  const root: TreeNode[] = [];

  for (const change of files) {
    const segments = change.path.split("/").filter(Boolean);
    let currentLevel = root;
    let currentPath = "";

    segments.forEach((segment, index) => {
      currentPath = currentPath ? `${currentPath}/${segment}` : segment;
      const isLeaf = index === segments.length - 1;
      const nodeKind = isLeaf ? change.kind : "directory";
      let existing = currentLevel.find((node) => node.name === segment);

      if (!existing) {
        existing = {
          id: `${nodeKind}:${currentPath}`,
          name: segment,
          path: currentPath,
          kind: nodeKind,
          children: [],
          change: isLeaf ? change : undefined,
          fileCount: isLeaf ? 1 : 0,
          statusSummary: isLeaf ? change.status : "",
        };
        currentLevel.push(existing);
      }

      if (isLeaf) {
        existing.change = change;
        existing.statusSummary = change.status;
      }

      currentLevel = existing.children;
    });
  }

  return root
    .map(annotateNode)
    .sort(compareNodes);
}

function annotateNode(node: TreeNode): TreeNode {
  if (node.kind === "file") {
    return node;
  }

  const children = node.children.map(annotateNode).sort(compareNodes);
  return {
    ...node,
    children,
    fileCount: children.length === 0 && node.change ? 1 : countLeafFiles(children),
    statusSummary: children.length === 0 && node.change ? node.change.status : summarizeChildren(children),
  };
}

function countLeafFiles(children: TreeNode[]) {
  let count = 0;
  walkNodes(children, (node) => {
    if (node.kind !== "directory") {
      count += 1;
    }
  });
  return count;
}

function summarizeChildren(children: TreeNode[]) {
  const counts = new Map<string, number>();
  walkNodes(children, (node) => {
    if (node.kind !== "directory" && node.change) {
      counts.set(node.change.status, (counts.get(node.change.status) ?? 0) + 1);
    }
  });

  return Array.from(counts.entries())
    .sort((left, right) => right[1] - left[1])
    .slice(0, 3)
    .map(([status, count]) => `${count} ${status.toLowerCase()}`)
    .join(" · ");
}

function collectLeafPaths(node: TreeNode) {
  const paths: string[] = [];
  walkNodes(node, (entry) => {
    if (entry.kind !== "directory" || entry.children.length === 0) {
      paths.push(entry.path);
    }
  });
  return paths;
}

function collectActionPaths(node: TreeNode) {
  if (node.change || node.children.length === 0) {
    return [node.path];
  }
  return collectLeafPaths(node);
}

function walkNodes(nodes: TreeNode[] | TreeNode, visit: (node: TreeNode) => void) {
  const queue = Array.isArray(nodes) ? nodes : [nodes];
  for (const node of queue) {
    visit(node);
    if (node.children.length > 0) {
      walkNodes(node.children, visit);
    }
  }
}

function compareNodes(left: TreeNode, right: TreeNode) {
  if (left.kind !== right.kind) {
    return left.kind === "directory" ? -1 : 1;
  }
  return left.name.localeCompare(right.name);
}

function basename(path: string) {
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
}

function statusClassName(status: string) {
  const normalized = status.toLowerCase();
  if (normalized.includes("add")) return "isAdded";
  if (normalized.includes("delete")) return "isDeleted";
  if (normalized.includes("rename")) return "isRenamed";
  return "isModified";
}

function FolderIcon({ isExpanded }: { isExpanded: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d={
          isExpanded
            ? "M3 7h7l2 2h9v8.5A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5z"
            : "M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2h6.5A2.5 2.5 0 0 1 21 9.5v8A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5z"
        }
      />
    </svg>
  );
}

function TreeDisclosureIcon({ isExpanded }: { isExpanded: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d={isExpanded ? "M4 6.25 8 10l4-3.75" : "M6.25 4 10 8l-3.75 4"} />
    </svg>
  );
}

function NodeIcon({ nodeKind }: { nodeKind: FileChange["kind"] | TreeNode["kind"] }) {
  if (nodeKind === "submodule") {
    return <SubmoduleIcon />;
  }
  if (nodeKind === "directory") {
    return <FolderIcon isExpanded={false} />;
  }
  return <FileIcon />;
}

function FileIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 3.5h7l4.5 4.5v11A1.5 1.5 0 0 1 17 20.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5Zm6.5 1.8V9H17" />
    </svg>
  );
}

function SubmoduleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3.25 19.25 7.3v8.1L12 19.75 4.75 15.4V7.3L12 3.25Z" />
      <path d="M12 11.5 19 7.5M12 11.5 5 7.5M12 11.5v8" />
    </svg>
  );
}
