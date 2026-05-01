import { startTransition } from "react";
import type { CommitDetails, Profile, RecentRepo, RepoSnapshot, RepoTab } from "../../types";
import { ChangesSidebar } from "../git/ChangesSidebar";
import { CommitGraph } from "../git/CommitGraph";
import { CommandBar } from "../git/CommandBar";
import { NewTabHub } from "./NewTabHub";
import { RepoSidebar } from "../git/RepoSidebar";

interface AppWorkspaceProps {
  isNewTabActive: boolean;
  activeProfile: Profile | null;
  recentRepos: RecentRepo[];
  newTabSearch: string;
  onNewTabSearchChange: (value: string) => void;
  onOpenRepo: () => void;
  onOpenCloneRepo: () => void;
  onOpenCreateRepo: () => void;
  onOpenRecentRepo: (path: string) => void;
  activeTab: RepoTab | null;
  activeSnapshot?: RepoSnapshot;
  commitSearch: string;
  onCommitSearchChange: (value: string) => void;
  onRefresh: () => void;
  onFetch: () => void;
  onPull: () => void;
  onPush: () => void;
  onStash: () => void;
  onPopStash: () => void;
  onStageAll: () => void;
  onCheckoutBranch: (branchName: string) => void;
  onCreateBranch: (branchName: string) => void;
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
  onSelectCommit: (commitHash: string) => void;
  onCheckoutCommit: (commitHash: string) => void;
  onCreateBranchFromCommit: (commitHash: string) => void;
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
  onStageFile: (filePath: string) => void;
  onStagePaths: (filePaths: string[]) => void;
  onUnstageFile: (filePath: string) => void;
  onUnstagePaths: (filePaths: string[]) => void;
  isDetachedHead: boolean;
}

export function AppWorkspace({
  isNewTabActive,
  activeProfile,
  recentRepos,
  newTabSearch,
  onNewTabSearchChange,
  onOpenRepo,
  onOpenCloneRepo,
  onOpenCreateRepo,
  onOpenRecentRepo,
  activeTab,
  activeSnapshot,
  commitSearch,
  onCommitSearchChange,
  onRefresh,
  onFetch,
  onPull,
  onPush,
  onStash,
  onPopStash,
  onStageAll,
  onCheckoutBranch,
  onCreateBranch,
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
  onSelectCommit,
  onCheckoutCommit,
  onCreateBranchFromCommit,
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
  onStageFile,
  onStagePaths,
  onUnstageFile,
  onUnstagePaths,
  isDetachedHead,
}: AppWorkspaceProps) {
  if (isNewTabActive) {
    return (
      <div className="workspaceShell">
        <NewTabHub
          profile={activeProfile}
          recentRepos={recentRepos}
          search={newTabSearch}
          onSearchChange={onNewTabSearchChange}
          onOpenRepo={onOpenRepo}
          onCloneRepo={onOpenCloneRepo}
          onCreateRepo={onOpenCreateRepo}
          onOpenRecent={onOpenRecentRepo}
        />
      </div>
    );
  }

  return (
    <div className="workspaceShell">
      {activeTab ? (
        <CommandBar
          activeSnapshot={activeSnapshot}
          isDetachedHead={isDetachedHead}
          commitSearch={commitSearch}
          onCommitSearchChange={onCommitSearchChange}
          onRefresh={onRefresh}
          onFetch={onFetch}
          onPull={onPull}
          onPush={onPush}
          onStash={onStash}
          onPopStash={onPopStash}
          onStageAll={onStageAll}
          onCheckoutBranch={onCheckoutBranch}
          onCreateBranch={onCreateBranch}
        />
      ) : null}

      <main className={`workspace ${sidebarCollapsed ? "isSidebarCollapsed" : ""}`}>
        {sidebarCollapsed ? (
          <aside className="sidebarRail">
            <button
              className="sidebarRailButton"
              type="button"
              onClick={onExpandSidebar}
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <PanelRightIcon />
            </button>
            <div className="sidebarRailDivider" />
            <div className="sidebarRailSection" title="Local Branches">
              <LocalIcon />
              <span className="sidebarRailSectionTooltip">Local</span>
            </div>
            <div className="sidebarRailSection" title="Remote Branches">
              <RemoteIcon />
              <span className="sidebarRailSectionTooltip">Remote</span>
            </div>
            <div className="sidebarRailSection" title="Worktrees">
              <WorktreeIcon />
              <span className="sidebarRailSectionTooltip">Worktrees</span>
            </div>
            <div className="sidebarRailDivider" />
            <div className="sidebarRailSection" title="Cloud Patches">
              <PatchIcon />
              <span className="sidebarRailSectionTooltip">Patches</span>
            </div>
            <div className="sidebarRailSection" title="Pull Requests">
              <PullRequestIcon />
              <span className="sidebarRailSectionTooltip">Pull Requests</span>
            </div>
          </aside>
        ) : (
          <aside className="sidebar leftPane">
            <RepoSidebar
              activeSnapshot={activeSnapshot}
              activeTab={activeTab}
              filter={sidebarFilter}
              onFilterChange={onSidebarFilterChange}
              onCheckoutBranch={onCheckoutBranch}
              onCreateBranch={onCreateBranch}
              onCollapse={onCollapseSidebar}
            />
          </aside>
        )}

        <section className="centerPane">
          <div className="panelHeader">
            <h2>Commit Graph</h2>
            <div className="headerTools" />
          </div>

          {activeTab == null ? (
            <div className="historyTable">
              <div className="heroState">
                <div className="heroOrb" />
                <div>
                  <h1>HydraGit desktop</h1>
                  <p>
                    Native Rust backend, modern web UI, profile-scoped workspaces, and a Git-first
                    three-pane flow built for daily repository work.
                  </p>
                </div>
              </div>
            </div>
          ) : loadingSnapshot === activeTab.id ? (
            <div className="historyTable">
              <div className="emptyPanel">
                <h3>Refreshing repository</h3>
                <p>Loading history, branches, and working tree state.</p>
              </div>
            </div>
          ) : (
            <CommitGraph
              history={filteredHistory}
              branches={activeSnapshot?.branches}
              selectedCommitHash={selectedCommitHash}
              onSelectCommit={onSelectCommit}
              onCheckoutCommit={onCheckoutCommit}
              onCreateBranchFromCommit={onCreateBranchFromCommit}
              onCheckoutBranch={onCheckoutBranch}
              canLoadMore={canLoadMoreHistory}
              loadingMore={loadingMoreHistory}
              onLoadMore={onLoadMoreHistory}
            />
          )}
        </section>

        <ChangesSidebar
          activeTab={activeTab}
          activeSnapshot={activeSnapshot}
          selectedCommitHash={selectedCommitHash}
          selectedCommitDetails={selectedCommitDetails}
          loadingCommitHash={loadingCommitHash}
          loadingConflictPath={loadingConflictPath}
          commitMessage={commitMessage}
          commitDescription={commitDescription}
          onCommitMessageChange={(value) => {
            startTransition(() => {
              onCommitMessageChange(value);
            });
          }}
          onCommitDescriptionChange={(value) => {
            startTransition(() => {
              onCommitDescriptionChange(value);
            });
          }}
          onCommit={onCommit}
          onBackFromCommit={onBackFromCommit}
          onResolveConflictSide={onResolveConflictSide}
          onOpenConflictResolver={onOpenConflictResolver}
          onStageAll={onStageAll}
          onStageFile={onStageFile}
          onStagePaths={onStagePaths}
          onUnstageFile={onUnstageFile}
          onUnstagePaths={onUnstagePaths}
          isDetachedHead={isDetachedHead}
        />
      </main>
    </div>
  );
}

function PanelRightIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 4h16v16H4V4zm2 2v12h12V6H6z" />
      <path d="M15 4v16" />
    </svg>
  );
}

function LocalIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 7h14v10H5zM8 19h8" />
    </svg>
  );
}

function RemoteIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 18h12a3 3 0 0 0 0-6 4.5 4.5 0 0 0-8.63-1.64A4 4 0 0 0 6 18Z" />
    </svg>
  );
}

function WorktreeIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 20V8m0 0 4 4m-4-4-4 4M8 4h8" />
    </svg>
  );
}

function PatchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M10 4v4M14 4v4M8 8h8l2 4-6 8-6-8 2-4Z" />
    </svg>
  );
}

function PullRequestIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm10 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM7 9v8m10-8-6 6m0-8 6 6" />
    </svg>
  );
}
