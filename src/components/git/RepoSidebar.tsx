import type { MouseEvent as ReactMouseEvent, ReactNode, RefObject } from "react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { BranchInfo, RepoSnapshot, RepoTab } from "../../types";

interface RepoSidebarProps {
  activeSnapshot?: RepoSnapshot;
  activeTab: RepoTab | null;
  filter: string;
  onFilterChange: (value: string) => void;
  onCheckoutBranch: (branchName: string) => void;
  onCreateBranch: (branchName: string) => void;
  onSelectBranchTip: (commitHash: string) => void;
  onCollapse: () => void;
}

interface BranchActionTarget {
  name: string;
  kind: "local" | "remote";
  commitHash: string | null;
  upstream?: string | null;
  head?: boolean;
  x: number;
  y: number;
}

export function RepoSidebar({
  activeSnapshot,
  activeTab,
  filter,
  onFilterChange,
  onCheckoutBranch,
  onCreateBranch,
  onSelectBranchTip,
  onCollapse,
}: RepoSidebarProps) {
  const [newBranchName, setNewBranchName] = useState("");
  const [branchMenu, setBranchMenu] = useState<BranchActionTarget | null>(null);
  const branchMenuRef = useRef<HTMLDivElement | null>(null);
  const deferredFilter = useDeferredValue(filter.trim().toLowerCase());
  const filteredLocalBranches = useMemo(
    () => filterBranches(primaryLocalBranches(activeSnapshot?.branches ?? [], activeSnapshot?.remote_branches ?? []), deferredFilter),
    [activeSnapshot?.branches, deferredFilter],
  );
  const filteredOtherLocalBranches = useMemo(
    () => filterBranches(otherLocalBranches(activeSnapshot?.branches ?? [], activeSnapshot?.remote_branches ?? []), deferredFilter),
    [activeSnapshot?.branches, activeSnapshot?.remote_branches, deferredFilter],
  );

  const remoteRefs = useMemo(() => {
    return [...(activeSnapshot?.remote_branches ?? [])].sort((left, right) =>
      left.name.localeCompare(right.name),
    );
  }, [activeSnapshot?.remote_branches]);

  const filteredRemoteRefs = useMemo(() => {
    if (!deferredFilter) {
      return remoteRefs;
    }
    return remoteRefs.filter((ref) => ref.name.toLowerCase().includes(deferredFilter));
  }, [deferredFilter, remoteRefs]);
  const conflictCount = activeSnapshot?.conflicted.length ?? 0;

  useEffect(() => {
    if (!branchMenu) {
      return undefined;
    }

    const closeMenu = () => setBranchMenu(null);
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMenu();
      }
    };

    window.addEventListener("pointerdown", closeMenu);
    window.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", closeMenu);

    return () => {
      window.removeEventListener("pointerdown", closeMenu);
      window.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", closeMenu);
    };
  }, [branchMenu]);

  useEffect(() => {
    if (!branchMenu || !branchMenuRef.current) {
      return;
    }

    const bounds = branchMenuRef.current.getBoundingClientRect();
    const maxX = Math.max(8, window.innerWidth - bounds.width - 8);
    const maxY = Math.max(8, window.innerHeight - bounds.height - 8);
    const clampedX = Math.min(Math.max(8, branchMenu.x), maxX);
    const clampedY = Math.min(Math.max(8, branchMenu.y), maxY);

    if (clampedX === branchMenu.x && clampedY === branchMenu.y) {
      return;
    }

    setBranchMenu((current) =>
      current
        ? {
            ...current,
            x: clampedX,
            y: clampedY,
          }
        : current,
    );
  }, [branchMenu]);

  function tipHashForRef(refName: string, branchHash?: string | null) {
    const matchingHistoryEntry = activeSnapshot?.history.find((entry) => {
      if (branchHash && entry.full_hash === branchHash) {
        return true;
      }
      return entry.refs.some((ref) => ref.name === refName);
    });

    return matchingHistoryEntry?.hash ?? branchHash ?? null;
  }

  function selectBranchTip(refName: string, branchHash?: string | null) {
    const tipHash = tipHashForRef(refName, branchHash);
    if (!tipHash) {
      return;
    }
    onSelectBranchTip(tipHash);
  }

  function openBranchMenu(
    event: ReactMouseEvent<HTMLButtonElement>,
    target: Omit<BranchActionTarget, "x" | "y">,
  ) {
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    setBranchMenu({
      ...target,
      x: rect.right + 6,
      y: rect.top,
    });
  }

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
              <BranchRow
                key={branch.name}
                name={branch.name}
                meta={
                  ((activeSnapshot?.ahead ?? 0) > 0 || (activeSnapshot?.behind ?? 0) > 0)
                    ? `${(activeSnapshot?.ahead ?? 0) > 0 ? `↑${activeSnapshot!.ahead} ` : ""}${
                        (activeSnapshot?.behind ?? 0) > 0 ? `↓${activeSnapshot!.behind}` : ""
                      }`
                    : "Current branch"
                }
                current
                icon={<CurrentBranchIcon />}
                onSelect={() => selectBranchTip(branch.name, branch.hash)}
                onOpenMenu={(event) =>
                  openBranchMenu(event, {
                    name: branch.name,
                    kind: "local",
                    commitHash: tipHashForRef(branch.name, branch.hash),
                    upstream: branch.upstream,
                    head: branch.head,
                  })
                }
              />
            ))}

            {/* Divider if there are other branches */}
            {filteredLocalBranches.some(b => !b.head) && filteredLocalBranches.some(b => b.head) && (
              <div className="branchDivider" />
            )}

            {/* Other Branches */}
            {filteredLocalBranches.filter(b => !b.head).map((branch) => (
              <BranchRow
                key={branch.name}
                name={branch.name}
                meta={branch.upstream ? branch.upstream.replace(/^origin\//, "") : "Local branch"}
                icon={<BranchIcon />}
                onSelect={() => selectBranchTip(branch.name, branch.hash)}
                onOpenMenu={(event) =>
                  openBranchMenu(event, {
                    name: branch.name,
                    kind: "local",
                    commitHash: tipHashForRef(branch.name, branch.hash),
                    upstream: branch.upstream,
                    head: branch.head,
                  })
                }
              />
            ))}

            {filteredLocalBranches.length === 0 ? (
              <div className="repoSidebarEmpty">No matching branches</div>
            ) : null}
          </div>
        </SidebarSection>

        <SidebarSection icon={<BranchIcon />} title="Other local refs" count={filteredOtherLocalBranches.length}>
          <div className="repoSidebarItems">
            {filteredOtherLocalBranches.map((branch) => (
              <BranchRow
                key={branch.name}
                name={branch.name}
                meta="Local-only ref"
                icon={<BranchIcon />}
                onSelect={() => selectBranchTip(branch.name, branch.hash)}
                onOpenMenu={(event) =>
                  openBranchMenu(event, {
                    name: branch.name,
                    kind: "local",
                    commitHash: tipHashForRef(branch.name, branch.hash),
                    upstream: branch.upstream,
                    head: branch.head,
                  })
                }
              />
            ))}
            {filteredOtherLocalBranches.length === 0 ? (
              <div className="repoSidebarEmpty">No other local refs</div>
            ) : null}
          </div>
        </SidebarSection>

        <SidebarSection icon={<RemoteIcon />} title="REMOTE" count={filteredRemoteRefs.length}>
          <div className="repoSidebarItems">
            {filteredRemoteRefs.map((remote) => (
              <BranchRow
                key={remote.name}
                name={remote.name}
                meta="Remote branch"
                icon={<RemoteIcon />}
                remote
                onSelect={() => selectBranchTip(remote.name, remote.hash)}
                onOpenMenu={(event) =>
                  openBranchMenu(event, {
                    name: remote.name,
                    kind: "remote",
                    commitHash: tipHashForRef(remote.name, remote.hash),
                  })
                }
              />
            ))}
            {filteredRemoteRefs.length === 0 ? (
              <div className="repoSidebarEmpty">No tracked remotes</div>
            ) : null}
          </div>
        </SidebarSection>

        <SidebarSection
          icon={<PullRequestIcon />}
          title="PULL REQUESTS"
          count={conflictCount > 0 ? conflictCount : 0}
          alert={conflictCount > 0}
        >
          <div className="repoSidebarItems">
            {conflictCount > 0 ? (
              <div className="repoSidebarPrAlert">
                <div>
                  <strong>{conflictCount} merge conflict{conflictCount === 1 ? "" : "s"}</strong>
                  <span>Current branch is blocked from PR merge readiness.</span>
                </div>
                <span className="repoSidebarPrBadge">Conflicts</span>
              </div>
            ) : (
              <div className="repoSidebarRemote">
                <strong>No blocking conflicts</strong>
                <span>Current branch is clean for local PR review.</span>
              </div>
            )}
          </div>
        </SidebarSection>
      </div>

      {branchMenu
        ? createPortal(
            <BranchActionsMenu
              refElement={branchMenuRef}
              target={branchMenu}
              onClose={() => setBranchMenu(null)}
              onCheckoutBranch={onCheckoutBranch}
              onCreateBranch={onCreateBranch}
              onSelectBranchTip={onSelectBranchTip}
            />,
            document.body,
          )
        : null}
    </aside>
  );
}

function BranchRow({
  name,
  meta,
  icon,
  current = false,
  remote = false,
  onSelect,
  onOpenMenu,
}: {
  name: string;
  meta: string;
  icon: ReactNode;
  current?: boolean;
  remote?: boolean;
  onSelect: () => void;
  onOpenMenu: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <div className={`repoSidebarBranchRow ${current ? "isCurrent" : ""} ${remote ? "isRemote" : ""}`}>
      <button
        className="repoSidebarBranch"
        type="button"
        onClick={onSelect}
        title={`Show latest commit on ${name}`}
      >
        <div className={current ? "branchCurrentIndicator" : "branchIcon"}>{icon}</div>
        <div className="branchInfo">
          <strong className="branchName">{name}</strong>
          <span className={(current && meta.includes("↑")) || meta.includes("↓") ? "branchAheadBehind" : "branchMeta"}>
            {meta}
          </span>
        </div>
      </button>
      <button
        className="branchActionsButton"
        type="button"
        onClick={onOpenMenu}
        title={`Actions for ${name}`}
        aria-label={`Actions for ${name}`}
      >
        <DotsIcon />
      </button>
    </div>
  );
}

function BranchActionsMenu({
  refElement,
  target,
  onClose,
  onCheckoutBranch,
  onCreateBranch,
  onSelectBranchTip,
}: {
  refElement: RefObject<HTMLDivElement | null>;
  target: BranchActionTarget;
  onClose: () => void;
  onCheckoutBranch: (branchName: string) => void;
  onCreateBranch: (branchName: string) => void;
  onSelectBranchTip: (commitHash: string) => void;
}) {
  const remoteName = target.name.includes("/") ? target.name.split("/")[0] : "origin";
  const branchName = target.name.replace(/^[^/]+\//, "");

  function copy(value: string) {
    void navigator.clipboard.writeText(value).catch(() => undefined);
    onClose();
  }

  function createBranchHere() {
    const nextName = window.prompt("Create branch here", `${branchName}-branch`);
    if (!nextName?.trim()) {
      return;
    }
    onCreateBranch(nextName.trim());
    onClose();
  }

  return (
    <div
      ref={refElement}
      className="branchActionsMenu"
      style={{ left: target.x, top: target.y }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="branchActionsMenuHeader">
        <strong>{target.name}</strong>
        <span>{target.commitHash ?? "Tip outside loaded history"}</span>
      </div>
      <BranchMenuItem
        label={`Checkout ${target.name}`}
        onClick={() => {
          onCheckoutBranch(target.name);
          onClose();
        }}
      />
      <BranchMenuItem label={`Create worktree from ${target.name}`} disabled />
      <BranchMenuItem label="Create branch here" onClick={createBranchHere} disabled={!target.commitHash} />
      <BranchMenuItem label={`Reset ${branchName} to this commit`} disabled />
      <BranchMenuItem label="Edit commit message" disabled />
      <BranchMenuItem label="Revert commit" disabled />
      <BranchMenuItem label="Recompose commit with AI (Preview)" disabled />
      <BranchMenuItem label="Drop commit" disabled destructive />
      <BranchMenuItem label="Move commit down" disabled />
      <BranchMenuItem label={`Start a pull request to ${target.name} from ${target.name}`} disabled />
      <BranchMenuItem label="Explain Branch Changes (Preview)" disabled />
      <BranchMenuItem label={`Delete ${target.name}`} disabled destructive />
      <div className="branchActionsDivider" />
      <BranchMenuItem label="Copy branch name" onClick={() => copy(target.name)} />
      <BranchMenuItem
        label="Copy commit sha"
        onClick={() => target.commitHash && copy(target.commitHash)}
        disabled={!target.commitHash}
      />
      <BranchMenuItem label={`Copy link to branch: ${target.name}`} onClick={() => copy(target.name)} />
      <BranchMenuItem
        label={`Copy link to this commit on remote: ${remoteName}`}
        onClick={() => target.commitHash && copy(`${remoteName}:${target.commitHash}`)}
        disabled={!target.commitHash}
      />
      <div className="branchActionsDivider" />
      <BranchMenuItem label="Hide" disabled />
      <BranchMenuItem label="Pin to Left" disabled />
      <BranchMenuItem label="Solo" disabled />
      <BranchMenuItem
        label="Compare commit against working directory"
        onClick={() => {
          if (target.commitHash) {
            onSelectBranchTip(target.commitHash);
          }
          onClose();
        }}
        disabled={!target.commitHash}
      />
      <BranchMenuItem label="Create tag here" disabled />
      <BranchMenuItem label="Create annotated tag here" disabled />
    </div>
  );
}

function BranchMenuItem({
  label,
  onClick,
  disabled = false,
  destructive = false,
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  return (
    <button
      className={`branchActionsMenuItem ${destructive ? "isDestructive" : ""}`}
      type="button"
      onClick={onClick}
      disabled={disabled}
    >
      {label}
    </button>
  );
}

function SidebarSection({
  icon,
  title,
  count,
  children,
  defaultOpen = false,
  alert = false,
}: {
  icon: ReactNode;
  title: string;
  count: number;
  children?: ReactNode;
  defaultOpen?: boolean;
  alert?: boolean;
}) {
  return (
    <details className={`repoSidebarSection ${alert ? "hasAlert" : ""}`} open={defaultOpen || alert}>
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

function primaryLocalBranches(branches: BranchInfo[], remotes: BranchInfo[]) {
  const remoteNames = new Set(remotes.map((branch) => branch.name));
  return branches.filter((branch) => branch.head || (branch.upstream && remoteNames.has(branch.upstream)));
}

function otherLocalBranches(branches: BranchInfo[], remotes: BranchInfo[]) {
  const primary = new Set(primaryLocalBranches(branches, remotes).map((branch) => branch.name));
  return branches.filter((branch) => !primary.has(branch.name));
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

function PullRequestIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm10 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM7 9v8m10-8-6 6m0-8 6 6" />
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

function DotsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="5" cy="12" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="19" cy="12" r="1.6" />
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
