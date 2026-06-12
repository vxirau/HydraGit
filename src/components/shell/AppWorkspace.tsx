import { startTransition, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { CommitDetails, Profile, RecentRepo, RepoSnapshot, RepoTab } from "../../types";
import { ChangesSidebar, type SelectedWorkingTreeFile } from "../git/ChangesSidebar";
import { CommitGraph } from "../git/CommitGraph";
import { CommandBar } from "../git/CommandBar";
import { DiffView } from "../git/DiffView";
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
  onCreateBranchFromCommit: (commitHash: string) => void;
  selectedCommitDetails?: CommitDetails;
  loadingCommitHash: string | null;
  loadingConflictPath: string | null;
  commitMessage: string;
  commitDescription: string;
  selectedWorkingTreeFile: SelectedWorkingTreeFile | null;
  onCommitMessageChange: (value: string) => void;
  onCommitDescriptionChange: (value: string) => void;
  onSelectWorkingTreeFile: (file: SelectedWorkingTreeFile) => void;
  onCloseWorkingTreeFile: () => void;
  onCommit: () => void;
  onBackFromCommit: () => void;
  onResolveConflictSide: (filePath: string, side: "ours" | "theirs") => void;
  onOpenConflictResolver: (filePath: string) => void;
  onStageFile: (filePath: string) => void;
  onStagePaths: (filePaths: string[]) => void;
  onUnstageFile: (filePath: string) => void;
  onUnstagePaths: (filePaths: string[]) => void;
  onDiscardPaths: (filePaths: string[]) => void;
  onIgnorePath: (filePath: string) => void;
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
  onCreateBranchFromCommit,
  selectedCommitDetails,
  loadingCommitHash,
  loadingConflictPath,
  commitMessage,
  commitDescription,
  selectedWorkingTreeFile,
  onCommitMessageChange,
  onCommitDescriptionChange,
  onSelectWorkingTreeFile,
  onCloseWorkingTreeFile,
  onCommit,
  onBackFromCommit,
  onResolveConflictSide,
  onOpenConflictResolver,
  onStageFile,
  onStagePaths,
  onUnstageFile,
  onUnstagePaths,
  onDiscardPaths,
  onIgnorePath,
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
          activeCommandAction={activeCommandAction}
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
            <div className="sidebarRailDivider" />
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
              onSelectBranchTip={onSelectBranchTip}
              onCollapse={onCollapseSidebar}
            />
          </aside>
        )}

        <section className="centerPane">
          <div className="panelHeader">
            <h2>Commit Graph</h2>
            <div className="headerTools" />
          </div>

          {selectedWorkingTreeFile && activeTab && activeProfile ? (
            <WorkingTreeDiffView
              key={`${activeTab.id}:${selectedWorkingTreeFile.staged ? "staged" : "unstaged"}:${selectedWorkingTreeFile.path}`}
              activeProfileId={activeProfile.id}
              activeTab={activeTab}
              file={selectedWorkingTreeFile}
              onClose={onCloseWorkingTreeFile}
            />
          ) : activeTab == null ? (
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
          ) : !activeSnapshot && loadingSnapshot === activeTab.id ? (
            <div className="historyTable">
              <div className="emptyPanel">
                <h3>Refreshing repository</h3>
                <p>Loading history, branches, and working tree state.</p>
              </div>
            </div>
          ) : !activeSnapshot ? (
            <div className="historyTable">
              <div className="emptyPanel">
                <h3>Repository did not load</h3>
                <p>{snapshotError ?? "HydraGit has not loaded history for this tab yet."}</p>
                <button className="primaryButton" type="button" onClick={onRefresh}>
                  Retry
                </button>
              </div>
            </div>
          ) : (
            <CommitGraph
              history={filteredHistory}
              branches={activeSnapshot?.branches}
              selectedCommitHash={selectedCommitHash}
              scrollRequest={commitScrollRequest}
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
          activeProfileId={activeProfile?.id ?? null}
          activeSnapshot={activeSnapshot}
          selectedCommitHash={selectedCommitHash}
          selectedCommitDetails={selectedCommitDetails}
          loadingCommitHash={loadingCommitHash}
          loadingConflictPath={loadingConflictPath}
          commitMessage={commitMessage}
          commitDescription={commitDescription}
          selectedWorkingTreeFile={selectedWorkingTreeFile}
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
          onSelectWorkingTreeFile={onSelectWorkingTreeFile}
          onCommit={onCommit}
          onBackFromCommit={onBackFromCommit}
          onResolveConflictSide={onResolveConflictSide}
          onOpenConflictResolver={onOpenConflictResolver}
          onStageAll={onStageAll}
          onStageFile={onStageFile}
          onStagePaths={onStagePaths}
          onUnstageFile={onUnstageFile}
          onUnstagePaths={onUnstagePaths}
          onDiscardPaths={onDiscardPaths}
          onIgnorePath={onIgnorePath}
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

function PullRequestIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm10 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM7 9v8m10-8-6 6m0-8 6 6" />
    </svg>
  );
}

function WorkingTreeDiffView({
  activeProfileId,
  activeTab,
  file,
  onClose,
}: {
  activeProfileId: string;
  activeTab: RepoTab;
  file: SelectedWorkingTreeFile;
  onClose: () => void;
}) {
  const [patch, setPatch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const untracked = !file.staged && file.status.toLowerCase().includes("untracked");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPatch("");

    invoke<string>("load_working_tree_file_diff", {
      profileId: activeProfileId,
      repoPath: activeTab.path,
      filePath: file.path,
      staged: file.staged,
      untracked,
    })
      .then((nextPatch) => {
        if (!cancelled) {
          setPatch(nextPatch);
        }
      })
      .catch((nextError: unknown) => {
        if (!cancelled) {
          setError(nextError instanceof Error ? nextError.message : String(nextError));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeProfileId, activeTab.path, file.path, file.staged, untracked]);

  return (
    <div className="workingTreeDiffPane">
      <div className="workingTreeDiffHeader">
        <div>
          <span className="sectionTitle">{file.staged ? "Staged Diff" : "Unstaged Diff"}</span>
          <h3 title={file.path}>{file.path}</h3>
        </div>
        <div className="workingTreeDiffHeaderActions">
          <span className={`changeStatusBadge ${statusClassName(file.status)}`}>{file.status}</span>
          <button
            type="button"
            className="diffCloseButton"
            onClick={onClose}
            aria-label="Close diff"
            title="Close diff"
          >
            <CloseIcon />
          </button>
        </div>
      </div>
      {loading ? (
        <p className="commitInspectorDiffMessage">Loading diff...</p>
      ) : error ? (
        <p className="commitInspectorDiffMessage isError">{error}</p>
      ) : patch.trim().length === 0 ? (
        <p className="commitInspectorDiffMessage">No textual diff for this file.</p>
      ) : (
        <DiffView patch={patch} filePath={file.path} />
      )}
    </div>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="m4.5 4.5 7 7m0-7-7 7" />
    </svg>
  );
}

function statusClassName(status: string) {
  const normalized = status.toLowerCase();
  if (normalized.includes("add") || normalized.includes("untracked")) return "isAdded";
  if (normalized.includes("delete")) return "isDeleted";
  if (normalized.includes("rename")) return "isRenamed";
  return "isModified";
}
