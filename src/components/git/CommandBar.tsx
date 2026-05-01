import { useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { RepoSnapshot } from "../../types";
import { useDismissibleDetails } from "../../hooks/useDismissibleDetails";

interface CommandBarProps {
  activeSnapshot?: RepoSnapshot;
  isDetachedHead: boolean;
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
}

export function CommandBar({
  activeSnapshot,
  isDetachedHead,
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
}: CommandBarProps) {
  const [branchDraft, setBranchDraft] = useState("");
  const branchMenuRef = useRef<HTMLDetailsElement>(null);
  useDismissibleDetails(branchMenuRef, () => setBranchDraft(""));
  const sortedBranches = useMemo(
    () =>
      [...(activeSnapshot?.branches ?? [])].sort((left, right) => {
        if (left.head && !right.head) {
          return -1;
        }
        if (!left.head && right.head) {
          return 1;
        }
        return left.name.localeCompare(right.name);
      }),
    [activeSnapshot?.branches],
  );

  function closeBranchMenu() {
    if (branchMenuRef.current) {
      branchMenuRef.current.open = false;
    }
    setBranchDraft("");
  }

  return (
    <section className="commandBar">
      <div className="commandContext">
        <details ref={branchMenuRef} className="branchMenu">
          <summary className="contextPill branchMenuTrigger">
            <div className="contextIcon">
              <BranchIcon />
            </div>
            <div className="contextText">
              <span>Branch</span>
              <strong>{isDetachedHead ? "Detached HEAD" : (activeSnapshot?.head_branch ?? "Loading")}</strong>
              <small>
                Ahead {activeSnapshot?.ahead ?? 0} / Behind {activeSnapshot?.behind ?? 0}
              </small>
            </div>
            <span className="branchMenuChevron">▾</span>
          </summary>

          <div className="branchMenuCard">
            <div className="branchMenuCurrent">
              <span className="sectionTitle">Current Branch</span>
              <strong>{isDetachedHead ? "Detached HEAD" : (activeSnapshot?.head_branch ?? "Loading")}</strong>
              <small>
                Ahead {activeSnapshot?.ahead ?? 0} / Behind {activeSnapshot?.behind ?? 0}
              </small>
            </div>

            <div className="branchMenuCreate">
              <input
                value={branchDraft}
                onChange={(event) => setBranchDraft(event.target.value)}
                placeholder="Create branch from HEAD"
              />
              <button
                className="primaryButton branchMenuCreateButton"
                type="button"
                onClick={() => {
                  const nextBranch = branchDraft.trim();
                  if (!nextBranch) {
                    return;
                  }
                  onCreateBranch(nextBranch);
                  closeBranchMenu();
                }}
              >
                Create
              </button>
            </div>

            <div className="branchMenuList">
              {sortedBranches.map((branch) => (
                <button
                  key={branch.name}
                  className={`branchMenuItem ${branch.head ? "isCurrent" : ""}`}
                  type="button"
                  onClick={() => {
                    onCheckoutBranch(branch.name);
                    closeBranchMenu();
                  }}
                >
                  <div>
                    <strong>{branch.name}</strong>
                    <span>{branch.upstream ?? (branch.head ? "Checked out" : "Local branch")}</span>
                  </div>
                  {branch.head ? <span className="branchBadge">Current</span> : null}
                </button>
              ))}
            </div>
          </div>
        </details>
      </div>

      <div className="commandActions">
        <ActionButton
          label="Refresh"
          hint="Reload repository state"
          icon={<RefreshIcon />}
          onClick={onRefresh}
        />
        <ActionButton
          label="Fetch"
          hint="Fetch from all remotes"
          icon={<FetchIcon />}
          onClick={onFetch}
        />
        <ActionButton
          label="Pull"
          hint={
            isDetachedHead
              ? "Pull is disabled while HEAD is detached"
              : "Fetch and integrate upstream changes"
          }
          icon={<PullIcon />}
          onClick={onPull}
          disabled={isDetachedHead}
        />
        <ActionButton
          label="Push"
          hint={
            isDetachedHead
              ? "Push is disabled while HEAD is detached"
              : "Push current branch"
          }
          icon={<PushIcon />}
          onClick={onPush}
          disabled={isDetachedHead}
        />
        <ActionButton
          label="Stash"
          hint="Stash tracked and untracked working tree changes"
          icon={<StashIcon />}
          onClick={onStash}
        />
        <ActionButton
          label="Pop"
          hint="Apply the latest stash"
          icon={<PopIcon />}
          onClick={onPopStash}
        />
        <ActionButton
          label="Stage"
          hint="Stage all changes"
          icon={<StageIcon />}
          onClick={onStageAll}
        />
      </div>

      <div className="commandTools">
        <label className="commandSearch" title="Search commits, authors, and refs">
          <SearchIcon />
          <input
            value={commitSearch}
            onChange={(event) => onCommitSearchChange(event.target.value)}
            placeholder="Search history"
          />
        </label>
      </div>
    </section>
  );
}

function ActionButton({
  label,
  hint,
  icon,
  onClick,
  disabled = false,
}: {
  label: string;
  hint: string;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button className="commandActionButton" onClick={onClick} title={hint} disabled={disabled}>
      <span className="commandActionIcon">{icon}</span>
      <span className="commandActionLabel">{label}</span>
    </button>
  );
}

function BranchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm0 8a3 3 0 0 1 2.83 2H14a3 3 0 1 1 0 2h-4.17A3 3 0 1 1 7 13Zm10-8a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm-9 6v2m8-2v2M10 8h4" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 6v5h-5m4.2 3A7 7 0 1 1 17 6.8L20 11" />
    </svg>
  );
}

function FetchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4v11m0 0 4-4m-4 4-4-4M5 19h14" />
    </svg>
  );
}

function PushIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 20V9m0 0 4 4m-4-4-4 4M5 5h14" />
    </svg>
  );
}

function PullIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 20V9m0 0 4 4m-4-4-4 4M5 5h14M7 19h10" />
    </svg>
  );
}

function StageIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6h12v12H6zM9 12l2 2 4-4" />
    </svg>
  );
}

function StashIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 8h12l2 4-2 4H6l-2-4 2-4Z" />
      <path d="M9 12h6M12 9v6" />
    </svg>
  );
}

function PopIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 16h12l2-4-2-4H6l-2 4 2 4Z" />
      <path d="m12 7-3 3h6l-3-3Zm0 3v7" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14Zm9 16-4.35-4.35" />
    </svg>
  );
}
