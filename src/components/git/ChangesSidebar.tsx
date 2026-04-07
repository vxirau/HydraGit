import { CommitInspector } from "./CommitInspector";
import { ConflictPanel } from "./ConflictPanel";
import type { CommitDetails, RepoSnapshot, RepoTab } from "../../types";

interface ChangesSidebarProps {
  activeTab: RepoTab | null;
  activeSnapshot?: RepoSnapshot;
  selectedCommitHash: string | null;
  selectedCommitDetails?: CommitDetails;
  loadingCommitHash: string | null;
  loadingConflictPath: string | null;
  commitMessage: string;
  commitDescription: string;
  onCommitMessageChange: (value: string) => void;
  onCommitDescriptionChange: (value: string) => void;
  onCommit: () => void;
  onBackFromCommit: () => void;
  onResolveConflictSide: (filePath: string, side: "ours" | "theirs") => void;
  onOpenConflictResolver: (filePath: string) => void;
  onStageAll: () => void;
  onStageFile: (filePath: string) => void;
  onUnstageFile: (filePath: string) => void;
}

export function ChangesSidebar({
  activeTab,
  activeSnapshot,
  selectedCommitHash,
  selectedCommitDetails,
  loadingCommitHash,
  loadingConflictPath,
  commitMessage,
  commitDescription,
  onCommitMessageChange,
  onCommitDescriptionChange,
  onCommit,
  onBackFromCommit,
  onResolveConflictSide,
  onOpenConflictResolver,
  onStageAll,
  onStageFile,
  onUnstageFile,
}: ChangesSidebarProps) {
  return (
    <aside className="sidebar rightPane">
      <div className="panelHeader">
        <h2>{selectedCommitHash ? "Commit" : "Changes"}</h2>
        <span>
          {selectedCommitHash
            ? selectedCommitDetails
              ? `${selectedCommitDetails.changed_files} files`
              : "Loading"
            : `${
                (activeSnapshot?.conflicted.length ?? 0) +
                (activeSnapshot?.unstaged.length ?? 0) +
                (activeSnapshot?.staged.length ?? 0)
              } files`}
        </span>
      </div>
      <div className="rightPaneBody">
        {selectedCommitHash ? (
          <CommitInspector
            details={selectedCommitDetails}
            loading={loadingCommitHash === selectedCommitHash}
            onBack={onBackFromCommit}
          />
        ) : (
          <>
            <ConflictPanel
              conflicted={activeSnapshot?.conflicted ?? []}
              loadingConflictPath={loadingConflictPath}
              onResolveSide={onResolveConflictSide}
              onMerge={onOpenConflictResolver}
            />

            <div className="panelSection">
              <div className="panelSectionHeader">
                <div className="sectionTitle">
                  Unstaged Files ({activeSnapshot?.unstaged.length ?? 0})
                </div>
                <button
                  className="secondaryButton sidebarActionButton"
                  onClick={onStageAll}
                  disabled={(activeSnapshot?.unstaged.length ?? 0) === 0}
                >
                  Stage All
                </button>
              </div>
              <div className="changeList">
                {(activeSnapshot?.unstaged ?? []).map((change) => (
                  <div key={`unstaged-${change.path}`} className="changeRow">
                    <div className="changeMeta">
                      <strong title={change.path}>{change.path}</strong>
                      <span>{change.status}</span>
                    </div>
                    <button
                      className="secondaryButton sidebarActionButton"
                      onClick={() => onStageFile(change.path)}
                    >
                      Stage
                    </button>
                  </div>
                ))}
                {(activeSnapshot?.unstaged.length ?? 0) === 0 ? (
                  <div className="emptyList">No unstaged changes</div>
                ) : null}
              </div>
            </div>

            <div className="panelSection">
              <div className="panelSectionHeader">
                <div className="sectionTitle">
                  Staged Files ({activeSnapshot?.staged.length ?? 0})
                </div>
              </div>
              <div className="changeList">
                {(activeSnapshot?.staged ?? []).map((change) => (
                  <div key={`staged-${change.path}`} className="changeRow">
                    <div className="changeMeta">
                      <strong title={change.path}>{change.path}</strong>
                      <span>{change.status}</span>
                    </div>
                    <button
                      className="secondaryButton sidebarActionButton"
                      onClick={() => onUnstageFile(change.path)}
                    >
                      Unstage
                    </button>
                  </div>
                ))}
                {(activeSnapshot?.staged.length ?? 0) === 0 ? (
                  <div className="emptyList">No staged changes</div>
                ) : null}
              </div>
            </div>

            <div className="panelSection">
              <div className="panelSectionHeader">
                <div className="sectionTitle">Commit</div>
              </div>
              <input
                value={commitMessage}
                onChange={(event) => onCommitMessageChange(event.target.value)}
                placeholder="Commit summary"
              />
              <textarea
                value={commitDescription}
                onChange={(event) => onCommitDescriptionChange(event.target.value)}
                placeholder="Description"
                rows={5}
              />
              <button
                className="primaryButton commitButton"
                disabled={!activeTab || !activeSnapshot || activeSnapshot.staged.length === 0}
                onClick={onCommit}
              >
                Commit Staged Changes
              </button>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
