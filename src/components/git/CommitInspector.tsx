import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft, Check, Copy, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { CommitDetails, RepoTab } from "../../types";
import { ChangeSummary, fileCount } from "./ChangeStats";
import { DiffView } from "./DiffView";
import { FileList, FileViewControls, moveBetweenRows } from "./FileList";
import { folderPaths, splitPath, type FileViewMode } from "./fileTree";
import { AuthorAvatar } from "./graph/AuthorAvatar";

interface CommitInspectorProps {
  details?: CommitDetails;
  loading: boolean;
  onBack: () => void;
  activeTab: RepoTab | null;
  viewMode: FileViewMode;
  onViewModeChange: (mode: FileViewMode) => void;
}

/** Mount with the commit as `key`: the open file belongs to one commit. */
export function CommitInspector({
  details,
  loading,
  onBack,
  activeTab,
  viewMode,
  onViewModeChange,
}: CommitInspectorProps) {
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [closedFolders, setClosedFolders] = useState<ReadonlySet<string>>(new Set());

  return (
    <>
      <header className="paneHeader">
        <button className="iconButton" type="button" title="Back to changes" aria-label="Back to changes" onClick={onBack}>
          <ArrowLeft size={16} />
        </button>
        <span className="paneProgress" />
        {details ? <CopyHash hash={details.hash} shortHash={details.short_hash} /> : null}
      </header>

      {!details ? (
        <p className="paneNote isLate" role="status">{loading ? "Loading commit…" : "This commit did not load"}</p>
      ) : (
        <>
          <div className="commitText selectable">
            <h2>{details.subject}</h2>
            {details.body.trim() ? <p>{details.body.trim()}</p> : null}
            <div className="commitPerson">
              <AuthorAvatar author={details.author} email={details.author_email} />
              <span>
                <span title={details.author_email}>{details.author}</span>
                {/* Git adds seconds and an offset: 2026-05-04 09:42:10 +0200 */}
                <small title={details.date}>{details.date.replace(/:\d\d [+-]\d{4}$/, "")}</small>
              </span>
              <span className="commitParents">
                {details.parents.length === 0 ? "First commit" : details.parents.length > 1 ? "Parents" : "Parent"}
                {details.parents.map((parent) => <code key={parent} title={parent}>{parent.slice(0, 7)}</code>)}
              </span>
            </div>
          </div>

          <div className="commitFiles" onKeyDown={moveBetweenRows}>
            <ChangeSummary title={fileCount(details.changed_files)} files={[details]}>
              <span className="paneProgress" />
              {details.files.length > 0 ? (
                <FileViewControls
                  mode={viewMode}
                  onModeChange={onViewModeChange}
                  allOpen={closedFolders.size === 0}
                  onExpandAll={() => setClosedFolders(new Set())}
                  onCollapseAll={() => setClosedFolders(folderPaths(details.files))}
                />
              ) : null}
            </ChangeSummary>
            <div className="paneScroll">
              <FileList
                files={details.files}
                viewMode={viewMode}
                closedFolders={closedFolders}
                onClosedFoldersChange={setClosedFolders}
                openPath={selectedFile}
                selection={new Set(selectedFile ? [selectedFile] : [])}
                onOpen={(file) => setSelectedFile(file.path)}
              />
            </div>
          </div>

          {selectedFile && activeTab ? (
            <CommitFileDiff
              details={details}
              filePath={selectedFile}
              repoPath={activeTab.path}
              onClose={() => setSelectedFile(null)}
            />
          ) : null}
        </>
      )}
    </>
  );
}

function CommitFileDiff({ details, filePath, repoPath, onClose }: {
  details: CommitDetails;
  filePath: string;
  repoPath: string;
  onClose: () => void;
}) {
  const [result, setResult] = useState<{ filePath: string; patch: string; error?: string } | null>(null);
  const current = result?.filePath === filePath ? result : null;

  useEffect(() => {
    let cancelled = false;
    invoke<string>("load_commit_file_diff", {
      repoPath,
      commitHash: details.hash,
      filePath,
      oldPath: details.files.find((file) => file.path === filePath)?.old_path ?? null,
    })
      .then((patch) => {
        if (!cancelled) setResult({ filePath, patch });
      })
      .catch((error: unknown) => {
        if (!cancelled) setResult({ filePath, patch: "", error: error instanceof Error ? error.message : String(error) });
      });

    return () => {
      cancelled = true;
    };
    // A commit never changes, so its hash stands for `details`.
  }, [details.hash, filePath, repoPath]);

  return (
    <section className="commitDiff" aria-label={`Changes in ${filePath}`}>
      <div className="paneHeader">
        <span className="truncate" title={filePath}>{splitPath(filePath).name}</span>
        <span className="paneProgress" />
        <button className="iconButton small" type="button" title="Close diff" aria-label="Close diff" onClick={onClose}>
          <X size={15} />
        </button>
      </div>
      {!current ? (
        <p className="paneNote isLate" role="status">Loading diff…</p>
      ) : current.error ? (
        <p className="paneNote isError selectable" role="alert">{current.error}</p>
      ) : current.patch.trim().length === 0 ? (
        <p className="paneNote">No text changes</p>
      ) : (
        <DiffView patch={current.patch} filePath={filePath} />
      )}
    </section>
  );
}

function CopyHash({ hash, shortHash }: { hash: string; shortHash: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <>
      <code title={hash}>{shortHash}</code>
      <button
        className="iconButton small"
        type="button"
        title="Copy commit SHA"
        aria-label={copied ? "Copied" : "Copy commit SHA"}
        onClick={() => void navigator.clipboard.writeText(hash).then(() => setCopied(true)).catch(() => undefined)}
      >
        {copied ? <Check size={14} color="var(--green)" /> : <Copy size={14} />}
      </button>
    </>
  );
}
