import { type CSSProperties } from "react";
import type {
  CommitDetails,
  DateFormat,
  Profile,
  RecentRepo,
  RepoSnapshot,
  RepoTab,
  WorkingTreeOperation,
} from "../../types";
import { ChangesSidebar, type SelectedWorkingTreeFile } from "../git/ChangesSidebar";
import { CommitGraph } from "../git/CommitGraph";
import { CommandBar } from "../git/CommandBar";
import { NewTabHub } from "./NewTabHub";
import { RepoSidebar } from "../git/RepoSidebar";
import { WorkingTreeDiff } from "../git/WorkingTreeDiff";
import { ResizeHandle } from "./ResizeHandle";
import { useSidebarResize } from "../../hooks/useSidebarResize";

interface AppWorkspaceProps {
  lastRefreshedAt?: number;
  repositoryBusy: boolean;
  onReviewConflicts: () => void;
  isNewTabActive: boolean;
  activeProfile: Profile | null;
  recentRepos: RecentRepo[];
  newTabSearch: string;
  onNewTabSearchChange: (value: string) => void;
  onOpenRepo: () => void;
  onCreateProfile: () => void;
  onOpenCloneRepo: () => void;
  onOpenCreateRepo: () => void;
  onOpenRecentRepo: (path: string) => void;
  activeTab: RepoTab | null;
  activeSnapshot?: RepoSnapshot;
  snapshotError: string | null;
  commitSearch: string;
  onCommitSearchChange: (value: string) => void;
  onRefresh: () => void;
  onFetch: () => void;
  onPull: () => void;
  onPush: () => void;
  onStash: () => void;
  onPopStash: () => void;
  onStageAll: () => void;
  activeCommandAction: "refresh" | "fetch" | "pull" | "push" | "stash" | "pop" | "stage" | null;
  onCheckoutBranch: (branchName: string) => void;
  onCreateBranch: (branchName: string) => void;
  onCreateBranchAt: (commitHash?: string) => void;
  onDeleteBranch: (branchName: string) => void;
  onAbortOperation: () => void;
  onContinueOperation: () => void;
  onRevealFile: (filePath: string) => void;
  onSelectBranchTip: (commitHash: string) => void;
  sidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  onCollapseSidebar: () => void;
  sidebarFilter: string;
  onSidebarFilterChange: (value: string) => void;
  filteredHistory: RepoSnapshot["history"];
  canLoadMoreHistory: boolean;
  loadingMoreHistory: boolean;
  onLoadMoreHistory: () => void;
  loadingSnapshot: string | null;
  selectedCommitHash: string | null;
  commitScrollRequest: number;
  onSelectCommit: (commitHash: string) => void;
  onCheckoutCommit: (commitHash: string) => void;
  onCherryPickCommit: (commitHash: string) => void;
  onRevertCommit: (commitHash: string) => void;
  onOpenCommitOnRemote: (commitHash: string) => void;
  onUndoLastCommit: () => void;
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
  onCloseWorkingTreeFile: () => void;
  onCommit: () => void;
  onBackFromCommit: () => void;
  onResolveConflictSide: (filePath: string, side: "ours" | "theirs") => void;
  onOpenConflictResolver: (filePath: string) => void;
  onStagePaths: (filePaths: string[]) => void;
  onUnstagePaths: (filePaths: string[]) => void;
  onDiscardPaths: (filePaths: string[], staged: boolean) => void;
  onIgnorePath: (filePath: string) => void;
  isDetachedHead: boolean;
  dateFormat: DateFormat;
  confirmDiscard: boolean;
  leftSidebarWidth: number;
  rightSidebarWidth: number;
  onSidebarResize: (widths: { left: number; right: number }) => void;
}

export function AppWorkspace({
  lastRefreshedAt,
  repositoryBusy,
  onReviewConflicts,
  isNewTabActive,
  activeProfile,
  recentRepos,
  newTabSearch,
  onNewTabSearchChange,
  onOpenRepo,
  onCreateProfile,
  onOpenCloneRepo,
  onOpenCreateRepo,
  onOpenRecentRepo,
  activeTab,
  activeSnapshot,
  snapshotError,
  commitSearch,
  onCommitSearchChange,
  onRefresh,
  onFetch,
  onPull,
  onPush,
  onStash,
  onPopStash,
  onStageAll,
  activeCommandAction,
  onCheckoutBranch,
  onCreateBranch,
  onCreateBranchAt,
  onDeleteBranch,
  onAbortOperation,
  onContinueOperation,
  onRevealFile,
  onSelectBranchTip,
  sidebarCollapsed,
  onExpandSidebar,
  onCollapseSidebar,
  sidebarFilter,
  onSidebarFilterChange,
  filteredHistory,
  canLoadMoreHistory,
  loadingMoreHistory,
  onLoadMoreHistory,
  loadingSnapshot,
  selectedCommitHash,
  commitScrollRequest,
  onSelectCommit,
  onCheckoutCommit,
  onCherryPickCommit,
  onRevertCommit,
  onOpenCommitOnRemote,
  onUndoLastCommit,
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
  onCloseWorkingTreeFile,
  onCommit,
  onBackFromCommit,
  onResolveConflictSide,
  onOpenConflictResolver,
  onStagePaths,
  onUnstagePaths,
  onDiscardPaths,
  onIgnorePath,
  isDetachedHead,
  dateFormat,
  confirmDiscard,
  leftSidebarWidth,
  rightSidebarWidth,
  onSidebarResize,
}: AppWorkspaceProps) {
  const { draftLeft, draftRight, dragging, startDrag, nudge } = useSidebarResize({
    leftWidth: leftSidebarWidth,
    rightWidth: rightSidebarWidth,
    onCommit: onSidebarResize,
  });

  // A file can be in both lists, so count paths.
  const uncommittedCount = new Set(
    [activeSnapshot?.staged, activeSnapshot?.unstaged, activeSnapshot?.conflicted]
      .flatMap((files) => files?.map((file) => file.path) ?? []),
  ).size;

  if (isNewTabActive) {
    return (
      <NewTabHub
          profile={activeProfile}
          recentRepos={recentRepos}
          search={newTabSearch}
          onSearchChange={onNewTabSearchChange}
          onCreateProfile={onCreateProfile}
          onOpenRepo={onOpenRepo}
          onCloneRepo={onOpenCloneRepo}
          onCreateRepo={onOpenCreateRepo}
          onOpenRecent={onOpenRecentRepo}
        />
    );
  }

  return (
    <div className="view">
      <CommandBar
        lastRefreshedAt={lastRefreshedAt}
        refreshError={snapshotError}
        repositoryBusy={repositoryBusy}
        onReviewConflicts={onReviewConflicts}
        activeSnapshot={activeSnapshot}
        isDetachedHead={isDetachedHead}
        commitSearch={commitSearch}
        onCommitSearchChange={onCommitSearchChange}
        sidebarHidden={sidebarCollapsed}
        onToggleSidebar={sidebarCollapsed ? onExpandSidebar : onCollapseSidebar}
        onRefresh={onRefresh}
        onFetch={onFetch}
        onPull={onPull}
        onPush={onPush}
        onStash={onStash}
        onPopStash={onPopStash}
        onUndoLastCommit={onUndoLastCommit}
        activeCommandAction={activeCommandAction}
        onCheckoutBranch={onCheckoutBranch}
        onCreateBranch={onCreateBranch}
      />

      <main
        className={`workspace ${sidebarCollapsed ? "isSidebarHidden" : ""}`}
        style={{ "--left-width": `${draftLeft}px`, "--right-width": `${draftRight}px` } as CSSProperties}
      >
        <aside className="pane" aria-label="Branches" inert={sidebarCollapsed}>
          <RepoSidebar
            activeSnapshot={activeSnapshot}
            filter={sidebarFilter}
            onFilterChange={onSidebarFilterChange}
            onCheckoutBranch={onCheckoutBranch}
            onCreateBranchAt={onCreateBranchAt}
            onDeleteBranch={onDeleteBranch}
            onSelectBranchTip={onSelectBranchTip}
          />
        </aside>

        {/* Always rendered: the grid has a column for it in both states. */}
        <ResizeHandle
          side="left"
          width={draftLeft}
          isDragging={dragging === "left"}
          disabled={sidebarCollapsed}
          onStart={startDrag}
          onNudge={nudge}
        />

        <section className="pane centerPane" aria-label="History">
          {selectedWorkingTreeFile && activeTab ? (
            <WorkingTreeDiff
              refreshToken={lastRefreshedAt}
              key={`${activeTab.id}:${selectedWorkingTreeFile.staged ? "staged" : "unstaged"}:${selectedWorkingTreeFile.path}`}
              activeTab={activeTab}
              file={selectedWorkingTreeFile}
              onClose={onCloseWorkingTreeFile}
            />
          ) : !activeSnapshot ? (
            <div className="placeholder">
              {snapshotError && loadingSnapshot !== activeTab?.id ? (
                <>
                  <h2>This repository did not open</h2>
                  <p className="selectable">{snapshotError}</p>
                  <button className="button" type="button" onClick={onRefresh}>Try again</button>
                </>
              ) : (
                <p>Reading history…</p>
              )}
            </div>
          ) : (
            <CommitGraph
              history={filteredHistory}
              branches={activeSnapshot?.branches}
              selectedCommitHash={selectedCommitHash}
              scrollRequest={commitScrollRequest}
              uncommittedCount={uncommittedCount}
              onSelectUncommitted={onBackFromCommit}
              onSelectCommit={onSelectCommit}
              onCheckoutCommit={onCheckoutCommit}
              onCreateBranchFromCommit={onCreateBranchAt}
              onCherryPickCommit={onCherryPickCommit}
              onRevertCommit={onRevertCommit}
              onOpenCommitOnRemote={onOpenCommitOnRemote}
              onUndoLastCommit={onUndoLastCommit}
              onCheckoutBranch={onCheckoutBranch}
              canLoadMore={canLoadMoreHistory}
              loadingMore={loadingMoreHistory}
              onLoadMore={onLoadMoreHistory}
              dateFormat={dateFormat}
            />
          )}
        </section>

        <ResizeHandle
          side="right"
          width={draftRight}
          isDragging={dragging === "right"}
          onStart={startDrag}
          onNudge={nudge}
        />

        <aside className="pane" aria-label={selectedCommitHash ? "Commit" : "Changes"}>
          <ChangesSidebar
          repositoryBusy={repositoryBusy}
          activeTab={activeTab}
          activeSnapshot={activeSnapshot}
          selectedCommitHash={selectedCommitHash}
          selectedCommitDetails={selectedCommitDetails}
          loadingCommitHash={loadingCommitHash}
          loadingConflictPath={loadingConflictPath}
          commitMessage={commitMessage}
          commitDescription={commitDescription}
          selectedWorkingTreeFile={selectedWorkingTreeFile}
          workingTreeOperation={workingTreeOperation}
          onCommitMessageChange={onCommitMessageChange}
          onCommitDescriptionChange={onCommitDescriptionChange}
          onSelectWorkingTreeFile={onSelectWorkingTreeFile}
          onCommit={onCommit}
          onBackFromCommit={onBackFromCommit}
          onResolveConflictSide={onResolveConflictSide}
          onOpenConflictResolver={onOpenConflictResolver}
          onStageAll={onStageAll}
          onStagePaths={onStagePaths}
          onUnstagePaths={onUnstagePaths}
          onDiscardPaths={onDiscardPaths}
          onIgnorePath={onIgnorePath}
          onRevealFile={onRevealFile}
          onAbortOperation={onAbortOperation}
          onContinueOperation={onContinueOperation}
          isDetachedHead={isDetachedHead}
          confirmDiscard={confirmDiscard}
        />
        </aside>
      </main>
    </div>
  );
}
