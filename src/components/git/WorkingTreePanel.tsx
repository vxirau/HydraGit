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
  onViewModeChange: (mode: WorkingTreeViewMode) => void;
  onActionAll?: () => void;
  onActionFile: (filePath: string) => void;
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
  kind: "directory" | "file";
  children: TreeNode[];
  change?: FileChange;
  statusSummary: string;
}

export function WorkingTreePanel({
  title,
  files,
  actionLabel,
  emptyLabel,
  viewMode,
  onViewModeChange,
  onActionAll,
  onActionFile,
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
              className="changeRow workingTreePathRow"
              onContextMenu={(event) => {
                event.preventDefault();
                setContextMenu({
                  x: event.clientX,
                  y: event.clientY,
                  node: {
                    id: change.path,
                    name: basename(change.path),
                    path: change.path,
                    kind: "file",
                    children: [],
                    change,
                    statusSummary: change.status,
                  },
                });
              }}
            >
              <div className="changeMeta">
                <strong title={change.path}>{basename(change.path)}</strong>
                <span className="changePath">{change.path}</span>
                <span className={`changeStatusBadge ${statusClassName(change.status)}`}>
                  {change.status}
                </span>
              </div>
              <button
                className="secondaryButton sidebarActionButton"
                onClick={() => onActionFile(change.path)}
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
  actionLabel,
  onOpenContextMenu,
}: {
  node: TreeNode;
  depth: number;
  expandedPaths: Record<string, boolean>;
  onToggleNode: (path: string) => void;
  onActionFile: (filePath: string) => void;
  actionLabel: string;
  onOpenContextMenu: (event: ReactMouseEvent<HTMLDivElement>, node: TreeNode) => void;
}) {
  const isExpanded = expandedPaths[node.path] ?? depth === 0;
  const isDirectory = node.kind === "directory";

  return (
    <>
      <div
        className={`workingTreeTreeRow ${isDirectory ? "isDirectory" : "isFile"}`}
        style={{ paddingLeft: `${depth * 0.85 + 0.35}rem` }}
        onContextMenu={(event) => onOpenContextMenu(event, node)}
      >
        {isDirectory ? (
          <button
            className="workingTreeTreeToggle"
            type="button"
            onClick={() => onToggleNode(node.path)}
            aria-label={isExpanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
          >
            {isExpanded ? "▾" : "▸"}
          </button>
        ) : (
          <span className="workingTreeTreeSpacer" />
        )}
        <span className={`workingTreeTreeName ${isDirectory ? "" : "isLeaf"}`}>{node.name}</span>
        <span className="workingTreeTreeStatus">{node.statusSummary}</span>
        {!isDirectory ? (
          <button
            className="secondaryButton sidebarActionButton workingTreeInlineAction"
            type="button"
            onClick={() => onActionFile(node.path)}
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
      let existing = currentLevel.find((node) => node.name === segment);

      if (!existing) {
        existing = {
          id: `${isLeaf ? "file" : "dir"}:${currentPath}`,
          name: segment,
          path: currentPath,
          kind: isLeaf ? "file" : "directory",
          children: [],
          change: isLeaf ? change : undefined,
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
    statusSummary: summarizeChildren(children),
  };
}

function summarizeChildren(children: TreeNode[]) {
  const counts = new Map<string, number>();
  walkNodes(children, (node) => {
    if (node.kind === "file" && node.change) {
      counts.set(node.change.status, (counts.get(node.change.status) ?? 0) + 1);
    }
  });

  return Array.from(counts.entries())
    .slice(0, 2)
    .map(([status, count]) => `${status.toLowerCase()} ${count}`)
    .join(" · ");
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
