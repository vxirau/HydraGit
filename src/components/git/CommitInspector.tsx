import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { CommitDetails, CommitFileChange, RepoTab } from "../../types";

interface CommitInspectorProps {
  details?: CommitDetails;
  loading: boolean;
  onBack: () => void;
  activeTab?: RepoTab | null;
  activeProfileId?: string | null;
}

type CommitInspectorViewMode = "path" | "tree";

interface CommitTreeNode {
  id: string;
  name: string;
  path: string;
  kind: "directory" | "file";
  children: CommitTreeNode[];
  file?: CommitFileChange;
  statusSummary: string;
}

export function CommitInspector({
  details,
  loading,
  onBack,
  activeTab,
  activeProfileId,
}: CommitInspectorProps) {
  const [viewMode, setViewMode] = useState<CommitInspectorViewMode>("tree");
  const [expandedPaths, setExpandedPaths] = useState<Record<string, boolean>>({});
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileDiff, setFileDiff] = useState<string>("");
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffError, setDiffError] = useState<string | null>(null);
  const tree = useMemo(() => buildCommitTree(details?.files ?? []), [details?.files]);

  useEffect(() => {
    setSelectedFile(null);
    setFileDiff("");
    setDiffError(null);
  }, [details?.hash]);

  useEffect(() => {
    if (!selectedFile || !details || !activeTab || !activeProfileId) {
      return;
    }

    let cancelled = false;
    setDiffLoading(true);
    setDiffError(null);

    invoke<string>("load_commit_file_diff", {
      profileId: activeProfileId,
      repoPath: activeTab.path,
      commitHash: details.hash,
      filePath: selectedFile,
    })
      .then((patch) => {
        if (!cancelled) {
          setFileDiff(patch);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setDiffError(error instanceof Error ? error.message : String(error));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setDiffLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedFile, details?.hash, activeTab?.path, activeProfileId]);

  if (loading) {
    return (
      <div className="panelSection commitInspectorState">
        <div className="sectionTitle">Commit</div>
        <h3>Loading commit details</h3>
        <p>Gathering metadata and changed files for the selected revision.</p>
      </div>
    );
  }

  if (!details) {
    return (
      <div className="panelSection commitInspectorState">
        <div className="sectionTitle">Commit</div>
        <h3>No commit selected</h3>
        <p>Select a commit in the graph to inspect its metadata and changed files here.</p>
      </div>
    );
  }

  return (
    <div className="commitInspector">
      <div className="panelSection commitInspectorHeader">
        <div className="commitInspectorTopline">
          <span className="sectionTitle">Commit {details.short_hash}</span>
          <button className="secondaryButton" type="button" onClick={onBack}>
            Back To Changes
          </button>
        </div>
        <div className="commitInspectorTitleBlock">
          <h3>{details.subject}</h3>
          {details.body ? <p>{details.body}</p> : null}
        </div>
        <div className="commitInspectorMeta">
          <div className="historyAvatar commitInspectorAvatar">
            {avatarInitials(details.author)}
          </div>
          <div className="commitInspectorAuthor">
            <strong>{details.author}</strong>
            <span title={details.author_email}>{details.author_email}</span>
            <span>authored {details.date}</span>
          </div>
        </div>
        <div className="commitInspectorParents">
          <span className="commitInspectorParentLabel">Parents</span>
          <span className="commitInspectorParentList" title={details.parents.join(", ")}>
            {details.parents.length
              ? details.parents.map((parent) => parent.slice(0, 8)).join(" · ")
              : "Initial commit"}
          </span>
        </div>
        <div className="commitInspectorStats">
          <span>{details.changed_files} files</span>
          <span className="commitFileAdditions">+{details.additions}</span>
          <span className="commitFileDeletions">-{details.deletions}</span>
        </div>
      </div>

      <div className="panelSection commitInspectorFiles">
        <div className="commitInspectorFilesHeader">
          <div className="sectionTitle">Changed Files</div>
          <div className="workingTreeHeaderActions">
            <div className="workingTreeViewToggle" role="tablist" aria-label="Commit file view mode">
              <button
                className={viewMode === "path" ? "isActive" : ""}
                type="button"
                onClick={() => setViewMode("path")}
              >
                Path
              </button>
              <button
                className={viewMode === "tree" ? "isActive" : ""}
                type="button"
                onClick={() => setViewMode("tree")}
              >
                Tree
              </button>
            </div>
            <span>{details.changed_files} total</span>
          </div>
        </div>
        {viewMode === "path" ? (
          <div className="changeList">
            {details.files.map((file) => (
              <button
                key={`${details.hash}-${file.path}`}
                type="button"
                className={`changeRow commitFileRow ${selectedFile === file.path ? "isSelected" : ""}`}
                onClick={() => setSelectedFile(file.path)}
              >
                <div className="changeMeta">
                  <strong title={file.path}>{basename(file.path)}</strong>
                  <span className="changePath">{file.path}</span>
                  <span className="workingTreeRowMeta">
                    <span className="workingTreeNodeIcon isLeaf">
                      <FileIcon />
                    </span>
                    <span className={`changeStatusBadge ${statusClassName(file.status)}`}>
                      {file.status}
                    </span>
                  </span>
                </div>
                <div className="commitFileStats">
                  <span className="commitFileAdditions">+{file.additions}</span>
                  <span className="commitFileDeletions">-{file.deletions}</span>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="workingTreeTree commitInspectorTree">
            {tree.map((node) => (
              <CommitTreeRow
                key={node.id}
                node={node}
                depth={0}
                expandedPaths={expandedPaths}
                selectedFile={selectedFile}
                onSelectFile={setSelectedFile}
                onToggleNode={(path) =>
                  setExpandedPaths((current) => ({
                    ...current,
                    [path]: !current[path],
                  }))
                }
              />
            ))}
          </div>
        )}
      </div>

      {selectedFile ? (
        <div className="panelSection commitInspectorDiff">
          <div className="commitInspectorDiffHeader">
            <div className="commitInspectorDiffTitle">
              <span className="sectionTitle">Diff</span>
              <strong title={selectedFile}>{selectedFile}</strong>
            </div>
            <button
              type="button"
              className="secondaryButton commitInspectorDiffClose"
              onClick={() => setSelectedFile(null)}
            >
              Close
            </button>
          </div>
          {diffLoading ? (
            <p className="commitInspectorDiffMessage">Loading diff…</p>
          ) : diffError ? (
            <p className="commitInspectorDiffMessage isError">{diffError}</p>
          ) : fileDiff.trim().length === 0 ? (
            <p className="commitInspectorDiffMessage">
              No textual diff (binary file or unchanged).
            </p>
          ) : (
            <DiffView patch={fileDiff} />
          )}
        </div>
      ) : null}
    </div>
  );
}

function DiffView({ patch }: { patch: string }) {
  const lines = patch.split("\n");
  return (
    <pre className="commitDiffView">
      {lines.map((line, index) => {
        const cls = diffLineClass(line);
        return (
          <div key={index} className={`commitDiffLine ${cls}`}>
            <span className="commitDiffLineText">{line || " "}</span>
          </div>
        );
      })}
    </pre>
  );
}

function diffLineClass(line: string) {
  if (line.startsWith("+++") || line.startsWith("---")) return "isFileMarker";
  if (line.startsWith("@@")) return "isHunk";
  if (line.startsWith("+")) return "isAddition";
  if (line.startsWith("-")) return "isDeletion";
  if (line.startsWith("diff ") || line.startsWith("index ")) return "isMeta";
  return "";
}

function CommitTreeRow({
  node,
  depth,
  expandedPaths,
  selectedFile,
  onSelectFile,
  onToggleNode,
}: {
  node: CommitTreeNode;
  depth: number;
  expandedPaths: Record<string, boolean>;
  selectedFile: string | null;
  onSelectFile: (path: string) => void;
  onToggleNode: (path: string) => void;
}) {
  const isExpanded = expandedPaths[node.path] ?? depth === 0;
  const isDirectory = node.kind === "directory";
  const isSelected = !isDirectory && selectedFile === node.path;

  return (
    <>
      <div
        className={`workingTreeTreeRow commitInspectorTreeRow ${isDirectory ? "isDirectory" : "isFile"} ${isSelected ? "isSelected" : ""}`}
        style={{ paddingLeft: `${depth * 0.85 + 0.35}rem` }}
        role={isDirectory ? undefined : "button"}
        tabIndex={isDirectory ? undefined : 0}
        onClick={() => {
          if (isDirectory) {
            onToggleNode(node.path);
          } else if (node.file) {
            onSelectFile(node.path);
          }
        }}
        onKeyDown={(event) => {
          if (!isDirectory && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            onSelectFile(node.path);
          }
        }}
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
            {isExpanded ? "▾" : "▸"}
          </button>
        ) : (
          <span className="workingTreeTreeSpacer" />
        )}
        <span className="workingTreeNodeIcon">
          {isDirectory ? <FolderIcon isExpanded={isExpanded} /> : <FileIcon />}
        </span>
        <span className={`workingTreeTreeName ${isDirectory ? "" : "isLeaf"}`}>{node.name}</span>
        <span className="workingTreeTreeStatus">{node.statusSummary}</span>
        {node.file ? (
          <div className="commitFileStats">
            <span className="commitFileAdditions">+{node.file.additions}</span>
            <span className="commitFileDeletions">-{node.file.deletions}</span>
          </div>
        ) : null}
      </div>

      {isDirectory && isExpanded
        ? node.children.map((child) => (
            <CommitTreeRow
              key={child.id}
              node={child}
              depth={depth + 1}
              expandedPaths={expandedPaths}
              selectedFile={selectedFile}
              onSelectFile={onSelectFile}
              onToggleNode={onToggleNode}
            />
          ))
        : null}
    </>
  );
}

function buildCommitTree(files: CommitFileChange[]): CommitTreeNode[] {
  const root: CommitTreeNode[] = [];

  for (const file of files) {
    const segments = file.path.split("/").filter(Boolean);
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
          file: isLeaf ? file : undefined,
          statusSummary: isLeaf ? file.status : "",
        };
        currentLevel.push(existing);
      }

      if (isLeaf) {
        existing.file = file;
        existing.statusSummary = file.status;
      }

      currentLevel = existing.children;
    });
  }

  return root.map(annotateCommitNode).sort(compareCommitNodes);
}

function annotateCommitNode(node: CommitTreeNode): CommitTreeNode {
  if (node.kind === "file") {
    return node;
  }

  const children = node.children.map(annotateCommitNode).sort(compareCommitNodes);
  return {
    ...node,
    children,
    statusSummary: summarizeCommitChildren(children),
  };
}

function summarizeCommitChildren(children: CommitTreeNode[]) {
  const counts = new Map<string, number>();
  walkCommitNodes(children, (node) => {
    if (node.kind === "file" && node.file) {
      counts.set(node.file.status, (counts.get(node.file.status) ?? 0) + 1);
    }
  });

  return Array.from(counts.entries())
    .sort((left, right) => right[1] - left[1])
    .slice(0, 3)
    .map(([status, count]) => `${count} ${status.toLowerCase()}`)
    .join(" · ");
}

function walkCommitNodes(nodes: CommitTreeNode[] | CommitTreeNode, visit: (node: CommitTreeNode) => void) {
  const queue = Array.isArray(nodes) ? nodes : [nodes];
  for (const node of queue) {
    visit(node);
    if (node.children.length > 0) {
      walkCommitNodes(node.children, visit);
    }
  }
}

function compareCommitNodes(left: CommitTreeNode, right: CommitTreeNode) {
  if (left.kind !== right.kind) {
    return left.kind === "directory" ? -1 : 1;
  }
  return left.name.localeCompare(right.name);
}

function basename(path: string) {
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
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

function FileIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 3.5h7l4.5 4.5v11A1.5 1.5 0 0 1 17 20.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5Zm6.5 1.8V9H17" />
    </svg>
  );
}
