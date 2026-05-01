import type { ReactNode } from "react";
import { useDeferredValue, useMemo, useState } from "react";
import type { BranchInfo, RepoSnapshot, RepoTab } from "../../types";

interface RepoSidebarProps {
  activeSnapshot?: RepoSnapshot;
  activeTab: RepoTab | null;
  filter: string;
  onFilterChange: (value: string) => void;
  onCheckoutBranch: (branchName: string) => void;
  onCreateBranch: (branchName: string) => void;
  onCollapse: () => void;
}

export function RepoSidebar({
  activeSnapshot,
  activeTab,
  filter,
  onFilterChange,
  onCheckoutBranch,
  onCreateBranch,
  onCollapse,
}: RepoSidebarProps) {
  const [newBranchName, setNewBranchName] = useState("");
  const deferredFilter = useDeferredValue(filter.trim().toLowerCase());
  const filteredLocalBranches = useMemo(
    () => filterBranches(activeSnapshot?.branches ?? [], deferredFilter),
    [activeSnapshot?.branches, deferredFilter],
  );

  const remoteRefs = useMemo(() => {
    const refs = new Set<string>();
    for (const branch of activeSnapshot?.branches ?? []) {
      if (branch.upstream) {
        refs.add(branch.upstream);
      }
    }
    return Array.from(refs).sort((left, right) => left.localeCompare(right));
  }, [activeSnapshot?.branches]);

  const filteredRemoteRefs = useMemo(() => {
    if (!deferredFilter) {
      return remoteRefs;
    }
    return remoteRefs.filter((ref) => ref.toLowerCase().includes(deferredFilter));
  }, [deferredFilter, remoteRefs]);

  return (
    <aside className="repoSidebarShell">
      <div className="repoSidebarHeader">
        <div className="repoSidebarRepoMeta">
          <span className="repoSidebarLabel">repository</span>
          <strong title={activeTab?.path ?? ""}>{activeTab?.name ?? "No repository"}</strong>
          <span title={activeTab?.path ?? ""}>{activeTab?.path ?? "Open or clone a repository"}</span>
        </div>
        <button
          className="repoSidebarCollapseButton"
          type="button"
          onClick={onCollapse}
          title="Collapse sidebar"
          aria-label="Collapse sidebar"
        >
          <PanelLeftIcon />
        </button>
      </div>

      <label className="repoSidebarFilter">
        <input
          value={filter}
          onChange={(event) => onFilterChange(event.target.value)}
          placeholder="Filter branches and remotes"
        />
        <SearchIcon />
      </label>

      <div className="repoSidebarSections">
        <SidebarSection icon={<LocalIcon />} title="Branches" count={filteredLocalBranches.length} defaultOpen={true}>
          {/* Create Branch Input */}
          <div className="branchCreateRow">
            <input
              type="text"
              className="branchCreateInput"
              placeholder="Create new branch..."
              value={newBranchName}
              onChange={(e) => setNewBranchName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newBranchName.trim()) {
                  onCreateBranch(newBranchName.trim());
                  setNewBranchName("");
                }
              }}
            />
            <button
              className="branchCreateButton"
              onClick={() => {
                if (newBranchName.trim()) {
                  onCreateBranch(newBranchName.trim());
                  setNewBranchName("");
                }
              }}
              disabled={!newBranchName.trim()}
              title="Create branch from HEAD"
            >
              <PlusIcon />
            </button>
          </div>

          <div className="repoSidebarItems">
            {/* Current Branch - Prominent */}
            {filteredLocalBranches.filter(b => b.head).map((branch) => (
              <div key={branch.name} className="repoSidebarBranch isCurrent">
                <div className="branchCurrentIndicator">
                  <CurrentBranchIcon />
                </div>
                <div className="branchInfo">
                  <strong className="branchName">{branch.name}</strong>
                  {((activeSnapshot?.ahead ?? 0) > 0 || (activeSnapshot?.behind ?? 0) > 0) ? (
                    <span className="branchAheadBehind">
                      {(activeSnapshot?.ahead ?? 0) > 0 && `↑${activeSnapshot!.ahead} `}
                      {(activeSnapshot?.behind ?? 0) > 0 && `↓${activeSnapshot!.behind}`}
                    </span>
                  ) : (
                    <span className="branchMeta">Current branch</span>
                  )}
                </div>
              </div>
            ))}

            {/* Divider if there are other branches */}
            {filteredLocalBranches.some(b => !b.head) && filteredLocalBranches.some(b => b.head) && (
              <div className="branchDivider" />
            )}

            {/* Other Branches */}
            {filteredLocalBranches.filter(b => !b.head).map((branch) => (
              <button
                key={branch.name}
                className="repoSidebarBranch"
                onClick={() => onCheckoutBranch(branch.name)}
                title={`Checkout ${branch.name}`}
              >
                <div className="branchIcon">
                  <BranchIcon />
                </div>
                <div className="branchInfo">
                  <strong className="branchName">{branch.name}</strong>
                  {branch.upstream && (
                    <span className="branchMeta">{branch.upstream.replace(/^origin\//, "")}</span>
                  )}
                </div>
              </button>
            ))}

            {filteredLocalBranches.length === 0 ? (
              <div className="repoSidebarEmpty">No matching branches</div>
            ) : null}
          </div>
        </SidebarSection>

        <SidebarSection icon={<RemoteIcon />} title="REMOTE" count={filteredRemoteRefs.length}>
          <div className="repoSidebarItems">
            {filteredRemoteRefs.map((remote) => (
              <div key={remote} className="repoSidebarRemote">
                <strong>{remote}</strong>
                <span>Tracked remote ref</span>
              </div>
            ))}
            {filteredRemoteRefs.length === 0 ? (
              <div className="repoSidebarEmpty">No tracked remotes</div>
            ) : null}
          </div>
        </SidebarSection>

        <SidebarSection icon={<WorktreeIcon />} title="WORKTREES" count={1}>
          <div className="repoSidebarItems">
            <div className="repoSidebarRemote">
              <strong>Current working tree</strong>
              <span>Primary checkout</span>
            </div>
          </div>
        </SidebarSection>

        <SidebarSection icon={<PatchIcon />} title="CLOUD PATCHES" count={0} />
        <SidebarSection icon={<PullRequestIcon />} title="PULL REQUESTS" count={0} />
        <SidebarSection icon={<IssuesIcon />} title="ISSUES" count={0} />
        <SidebarSection icon={<TeamsIcon />} title="TEAMS" count={0} />
      </div>
    </aside>
  );
}

function SidebarSection({
  icon,
  title,
  count,
  children,
  defaultOpen = false,
}: {
  icon: ReactNode;
  title: string;
  count: number;
  children?: ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details className="repoSidebarSection" open={defaultOpen}>
      <summary className="repoSidebarSectionSummary">
        <div className="repoSidebarSectionTitle">
          <span className="repoSidebarChevron">›</span>
          <span className="repoSidebarSectionIcon">{icon}</span>
          <span>{title}</span>
        </div>
        <span className="repoSidebarCount">{count}</span>
      </summary>
      {children ? <div className="repoSidebarSectionBody">{children}</div> : null}
    </details>
  );
}

function filterBranches(branches: BranchInfo[], filter: string) {
  if (!filter) {
    return branches;
  }

  return branches.filter((branch) => {
    const haystack = `${branch.name} ${branch.upstream ?? ""}`.toLowerCase();
    return haystack.includes(filter);
  });
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14Zm9 16-4.35-4.35" />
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

function IssuesIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
    </svg>
  );
}

function TeamsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M16 21v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1m17 0v-1a4 4 0 0 0-3-3.87M14 3.13a4 4 0 0 1 0 7.75M10 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm10 4a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" />
    </svg>
  );
}

function PanelLeftIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 4h16v16H4V4zm14 2H6v12h12V6z" />
      <path d="M9 4v16" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function CurrentBranchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M12 8V5M8 12H5M12 16v3M16 12h3" />
    </svg>
  );
}

function BranchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="6" cy="6" r="3" />
      <circle cx="18" cy="18" r="3" />
      <path d="M6 9v3a3 3 0 0 0 3 3h6a3 3 0 0 1 3 3v3" />
    </svg>
  );
}
