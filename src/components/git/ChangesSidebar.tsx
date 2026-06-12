import { useState } from "react";
import { CommitInspector } from "./CommitInspector";
import { ConflictPanel } from "./ConflictPanel";
import { WorkingTreePanel, type WorkingTreeViewMode } from "./WorkingTreePanel";
import type { CommitDetails, RepoSnapshot, RepoTab } from "../../types";

interface ChangesSidebarProps {
  activeTab: RepoTab | null;
  activeProfileId?: string | null;
  activeSnapshot?: RepoSnapshot;
  selectedCommitHash: string | null;
  selectedCommitDetails?: CommitDetails;
  loadingCommitHash: string | null;
  loadingConflictPath: string | null;
  commitMessage: string;
  commitDescription: string;
  selectedWorkingTreeFile: SelectedWorkingTreeFile | null;
  onCommitMessageChange: (value: string) => void;
  onCommitDescriptionChange: (value: string) => void;
  onSelectWorkingTreeFile: (file: SelectedWorkingTreeFile) => void;
  onCommit: () => void;
  onBackFromCommit: () => void;
  onResolveConflictSide: (filePath: string, side: "ours" | "theirs") => void;
  onOpenConflictResolver: (filePath: string) => void;
  onStageAll: () => void;
  onStageFile: (filePath: string) => void;
  onStagePaths: (filePaths: string[]) => void;
  onUnstageFile: (filePath: string) => void;
  onUnstagePaths: (filePaths: string[]) => void;
  onDiscardPaths: (filePaths: string[]) => void;
  onIgnorePath: (filePath: string) => void;
  isDetachedHead: boolean;
}

export interface SelectedWorkingTreeFile {
  path: string;
  status: string;
  staged: boolean;
}

export function ChangesSidebar({
  activeTab,
  activeProfileId,
  activeSnapshot,
  selectedCommitHash,
  selectedCommitDetails,
  loadingCommitHash,
  loadingConflictPath,
  commitMessage,
  commitDescription,
  selectedWorkingTreeFile,
  onCommitMessageChange,
  onCommitDescriptionChange,
  onSelectWorkingTreeFile,
  onCommit,
  onBackFromCommit,
  onResolveConflictSide,
  onOpenConflictResolver,
  onStageAll,
  onStageFile,
  onStagePaths,
  onUnstageFile,
  onUnstagePaths,
  onDiscardPaths,
  onIgnorePath,
  isDetachedHead,
}: ChangesSidebarProps) {
  const [viewMode, setViewMode] = useState<WorkingTreeViewMode>("tree");
  const conflictCount = activeSnapshot?.conflicted.length ?? 0;
  const canCommit =
    !!activeTab &&
    !!activeSnapshot &&
    activeSnapshot.staged.length > 0 &&
    commitMessage.trim().length > 0 &&
    !isDetachedHead;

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
            activeTab={activeTab}
            activeProfileId={activeProfileId ?? null}
          />
        ) : (
          <>
            <div className="changesWorktree">
              {isDetachedHead ? (
                <div className="panelSection detachedHeadBanner">
                  <div className="sectionTitle">Detached HEAD</div>
                  <p>Create or checkout a branch before committing or pushing.</p>
                </div>
              ) : null}

              {conflictCount > 0 ? (
                <ConflictPanel
                  conflicted={activeSnapshot?.conflicted ?? []}
                  loadingConflictPath={loadingConflictPath}
                  onResolveSide={onResolveConflictSide}
                  onMerge={onOpenConflictResolver}
                />
              ) : null}

              <WorkingTreePanel
                title="Unstaged Files"
                files={activeSnapshot?.unstaged ?? []}
                actionLabel="Stage"
                emptyLabel="No unstaged changes"
                viewMode={viewMode}
                selectedFilePath={
                  selectedWorkingTreeFile && !selectedWorkingTreeFile.staged
                    ? selectedWorkingTreeFile.path
                    : null
                }
                onViewModeChange={setViewMode}
                onSelectFile={(file) =>
                  onSelectWorkingTreeFile({
                    path: file.path,
                    status: file.status,
                    staged: false,
                  })
                }
                onActionAll={onStageAll}
                onActionFile={onStageFile}
                onActionPaths={onStagePaths}
                onDiscardPaths={onDiscardPaths}
                onIgnorePath={onIgnorePath}
              />

              <WorkingTreePanel
                title="Staged Files"
                files={activeSnapshot?.staged ?? []}
                actionLabel="Unstage"
                emptyLabel="No staged changes"
                viewMode={viewMode}
                selectedFilePath={
                  selectedWorkingTreeFile?.staged ? selectedWorkingTreeFile.path : null
                }
                onViewModeChange={setViewMode}
                onSelectFile={(file) =>
                  onSelectWorkingTreeFile({
                    path: file.path,
                    status: file.status,
                    staged: true,
                  })
                }
                onActionFile={onUnstageFile}
                onActionPaths={onUnstagePaths}
                onDiscardPaths={onDiscardPaths}
                onIgnorePath={onIgnorePath}
              />
            </div>

            <div className="panelSection commitDock">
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
                disabled={!canCommit}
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
