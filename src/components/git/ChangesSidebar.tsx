import { LoaderCircle, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { operationName } from "../../types";
import type { CommitDetails, RepoSnapshot, RepoTab, WorkingTreeOperation } from "../../types";
import { ChangeSummary, fileCount, sumChanges } from "./ChangeStats";
import { CommitForm } from "./CommitForm";
import { CommitInspector } from "./CommitInspector";
import { ConflictPanel } from "./ConflictPanel";
import { FileViewControls } from "./FileList";
import { folderPaths, type FileViewMode } from "./fileTree";
import { WorkingTreePanel, type ClosedFolders } from "./WorkingTreePanel";

interface ChangesSidebarProps {
  repositoryBusy: boolean;
  activeTab: RepoTab | null;
  activeSnapshot?: RepoSnapshot;
  selectedCommitHash: string | null;
  selectedCommitDetails?: CommitDetails;
  loadingCommitHash: string | null;
  loadingConflictPath: string | null;
  commitMessage: string;
  commitDescription: string;
  selectedWorkingTreeFile: SelectedWorkingTreeFile | null;
  workingTreeOperation: WorkingTreeOperation | null;
  onCommitMessageChange: (value: string) => void;
  onCommitDescriptionChange: (value: string) => void;
  onSelectWorkingTreeFile: (file: SelectedWorkingTreeFile) => void;
  onCommit: () => void;
  onBackFromCommit: () => void;
  onResolveConflictSide: (filePath: string, side: "ours" | "theirs") => void;
  onOpenConflictResolver: (filePath: string) => void;
  onStageAll: () => void;
  onStagePaths: (filePaths: string[]) => void;
  onUnstagePaths: (filePaths: string[]) => void;
  onDiscardPaths: (filePaths: string[], staged: boolean) => void;
  onIgnorePath: (filePath: string) => void;
  onRevealFile: (filePath: string) => void;
  onAbortOperation: () => void;
  onContinueOperation: () => void;
  isDetachedHead: boolean;
  confirmDiscard: boolean;
}

export interface SelectedWorkingTreeFile {
  path: string;
  status: string;
  staged: boolean;
}

const ALL_OPEN: ClosedFolders = { unstaged: new Set(), staged: new Set() };

export function ChangesSidebar({
  repositoryBusy,
  activeTab,
  activeSnapshot,
  selectedCommitHash,
  selectedCommitDetails,
  loadingCommitHash,
  loadingConflictPath,
  commitMessage,
  commitDescription,
  selectedWorkingTreeFile,
  workingTreeOperation,
  onCommitMessageChange,
  onCommitDescriptionChange,
  onSelectWorkingTreeFile,
  onCommit,
  onBackFromCommit,
  onResolveConflictSide,
  onOpenConflictResolver,
  onStageAll,
  onStagePaths,
  onUnstagePaths,
  onDiscardPaths,
  onIgnorePath,
  onRevealFile,
  onAbortOperation,
  onContinueOperation,
  isDetachedHead,
  confirmDiscard,
}: ChangesSidebarProps) {
  const [viewMode, setViewMode] = useState<FileViewMode>("tree");
  const [closedFolders, setClosedFolders] = useState<ClosedFolders>(ALL_OPEN);
  const files = useMemo(
    () => ({ unstaged: activeSnapshot?.unstaged ?? [], staged: activeSnapshot?.staged ?? [] }),
    [activeSnapshot?.staged, activeSnapshot?.unstaged],
  );

  if (selectedCommitHash) {
    return (
      <CommitInspector
        key={selectedCommitHash}
        details={selectedCommitDetails}
        loading={loadingCommitHash === selectedCommitHash}
        onBack={onBackFromCommit}
        activeTab={activeTab}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
      />
    );
  }

  const conflicted = activeSnapshot?.conflicted ?? [];
  const { staged, unstaged } = files;
  const changed = [...conflicted, ...unstaged, ...staged];
  // A file can be in both lists, but it is one file.
  const changedCount = new Set(changed.map((file) => file.path)).size;
  const merging = activeSnapshot?.merge_in_progress ?? false;
  const operation = activeSnapshot?.operation ?? null;
  const operationLabel = operationName(operation);
  const busy = repositoryBusy || workingTreeOperation !== null;
  // Every other operation finishes with Continue, not with a commit.
  const finishesWithCommit = operation === null || merging;
  const canCommit =
    !!activeTab &&
    !!activeSnapshot &&
    (staged.length > 0 || merging) &&
    (commitMessage.trim().length > 0 || merging) &&
    conflicted.length === 0 &&
    !busy;

  return (
    <>
      <ChangeSummary
        title={changedCount > 0 ? fileCount(changedCount) : activeSnapshot ? "No changes" : "Changes"}
        files={changed}
      >
        <span className="paneProgress" role="status">
          {workingTreeOperation ? (
            <>
              <LoaderCircle size={13} className="spin" />
              <span className="truncate">{workingTreeOperation.label}</span>
            </>
          ) : null}
        </span>
        {staged.length + unstaged.length > 0 ? (
          <FileViewControls
            mode={viewMode}
            onModeChange={setViewMode}
            allOpen={closedFolders.unstaged.size + closedFolders.staged.size === 0}
            onExpandAll={() => setClosedFolders(ALL_OPEN)}
            onCollapseAll={() => setClosedFolders({ unstaged: folderPaths(unstaged), staged: folderPaths(staged) })}
          />
        ) : null}
      </ChangeSummary>

      {operation ? (
        <div className="operationNotice" role="status">
          <TriangleAlert size={15} />
          <p>
            {operation === "other"
              ? "Finish or cancel the current operation from the command line"
              : conflicted.length > 0
                ? `The ${operationLabel} has conflicts`
                : `Ready to finish the ${operationLabel}`}
          </p>
          {operation === "other" ? null : (
            <div className="operationActions">
              <button className="button" type="button" disabled={busy} onClick={onAbortOperation}>
                Abort {operationLabel}
              </button>
              {/* A merge finishes with the commit form below. */}
              {merging ? null : (
                <button
                  className="button primary"
                  type="button"
                  disabled={busy || conflicted.length > 0}
                  onClick={onContinueOperation}
                >
                  Continue {operationLabel}
                </button>
              )}
            </div>
          )}
        </div>
      ) : null}

      {conflicted.length > 0 ? (
        <ConflictPanel
          busy={busy}
          rebasing={operation === "rebase"}
          conflicted={conflicted}
          loadingConflictPath={loadingConflictPath}
          onResolveSide={onResolveConflictSide}
          onMerge={onOpenConflictResolver}
        />
      ) : null}
      <WorkingTreePanel
        files={files}
        viewMode={viewMode}
        closedFolders={closedFolders}
        onClosedFoldersChange={setClosedFolders}
        selectedFile={selectedWorkingTreeFile}
        onSelectFile={onSelectWorkingTreeFile}
        onStageAll={onStageAll}
        onStagePaths={onStagePaths}
        onUnstagePaths={onUnstagePaths}
        onDiscardPaths={onDiscardPaths}
        onIgnorePath={onIgnorePath}
        onRevealFile={onRevealFile}
        busy={busy}
        confirmDiscard={confirmDiscard}
      />

      {!finishesWithCommit ? null : isDetachedHead ? (
        <p className="paneNote commitBlocked">Check out a branch to commit</p>
      ) : (
        <CommitForm
          summary={commitMessage}
          description={commitDescription}
          mergeSummary={merging ? activeSnapshot?.merge_message?.split("\n")[0] || "Merge incoming changes" : null}
          stagedCount={staged.length}
          stagedLines={sumChanges(staged)}
          branch={activeSnapshot?.head_branch}
          blockedReason={conflicted.length > 0 ? "Resolve all conflicts first" : undefined}
          disabled={!canCommit}
          repositoryBusy={repositoryBusy}
          onSummaryChange={onCommitMessageChange}
          onDescriptionChange={onCommitDescriptionChange}
          onCommit={onCommit}
        />
      )}
    </>
  );
}
