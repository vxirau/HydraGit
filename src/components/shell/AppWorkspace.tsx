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
              →
            </button>
          </aside>
        ) : (
          <aside className="sidebar leftPane">
            <RepoSidebar
              activeSnapshot={activeSnapshot}
              filter={sidebarFilter}
              onFilterChange={onSidebarFilterChange}
              onCheckoutBranch={onCheckoutBranch}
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
