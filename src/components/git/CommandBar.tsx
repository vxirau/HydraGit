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
  activeCommandAction: "refresh" | "fetch" | "pull" | "push" | "stash" | "pop" | "stage" | null;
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
  activeCommandAction,
  onCheckoutBranch,
  onCreateBranch,
}: CommandBarProps) {
  const [branchDraft, setBranchDraft] = useState("");
  const branchMenuRef = useRef<HTMLDetailsElement>(null);
  useDismissibleDetails(branchMenuRef, () => setBranchDraft(""));
  const currentBranchLabel = isDetachedHead ? "Detached HEAD" : (activeSnapshot?.head_branch ?? "Loading");
  const aheadCount = activeSnapshot?.ahead ?? 0;
  const behindCount = activeSnapshot?.behind ?? 0;
  const hasSyncDelta = aheadCount > 0 || behindCount > 0;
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
          <summary
            className="contextPill branchMenuTrigger"
            title={`Current branch: ${currentBranchLabel}. Ahead ${aheadCount}, behind ${behindCount}.`}
          >
            <div className="contextIcon">
              <BranchIcon />
            </div>
            <div className="contextText contextTextCompact">
              <strong>{currentBranchLabel}</strong>
            </div>
            {hasSyncDelta ? (
              <span className="branchSyncBadge" aria-label={`Ahead ${aheadCount}, behind ${behindCount}`}>
                {aheadCount > 0 ? <span>↑{aheadCount}</span> : null}
                {behindCount > 0 ? <span>↓{behindCount}</span> : null}
              </span>
            ) : null}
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
          loading={activeCommandAction === "refresh"}
          onClick={onRefresh}
        />
        <ActionButton
          label="Fetch"
          hint="Fetch from all remotes"
          icon={<FetchIcon />}
          loading={activeCommandAction === "fetch"}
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
          loading={activeCommandAction === "pull"}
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
          loading={activeCommandAction === "push"}
          onClick={onPush}
          disabled={isDetachedHead}
        />
        <ActionButton
          label="Stash"
          hint="Stash tracked and untracked working tree changes"
          icon={<StashIcon />}
          loading={activeCommandAction === "stash"}
          onClick={onStash}
        />
        <ActionButton
          label="Pop"
          hint="Apply the latest stash"
          icon={<PopIcon />}
          loading={activeCommandAction === "pop"}
          onClick={onPopStash}
        />
        <ActionButton
          label="Stage"
          hint="Stage all changes"
          icon={<StageIcon />}
          loading={activeCommandAction === "stage"}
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
  loading = false,
}: {
  label: string;
  hint: string;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <button className="commandActionButton" onClick={onClick} title={hint} disabled={disabled || loading}>
      <span className={`commandActionIcon ${loading ? "isSpinning" : ""}`}>
        {loading ? <SpinnerIcon /> : icon}
      </span>
      <span className="commandActionLabel">{label}</span>
    </button>
  );
}

function SpinnerIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8" opacity="0.25" />
      <path d="M12 4a8 8 0 0 1 8 8" />
    </svg>
  );
}

function BranchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="6" r="3" />
      <circle cx="6" cy="6" r="3" />
      <path d="M6 9v6" />
      <path d="M9 18h1a8 8 0 0 0 8-8V9" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21 12a9 9 0 0 0-15.5-6.2L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 15.5 6.2L21 16" />
      <path d="M16 16h5v5" />
    </svg>
  );
}

function FetchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 21h14" />
    </svg>
  );
}

function PushIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21V9" />
      <path d="m17 14-5-5-5 5" />
      <path d="M5 3h14" />
    </svg>
  );
}

function PullIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 21h14" />
      <path d="M8 18h8" />
    </svg>
  );
}

function StageIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <path d="M12 8v8" />
      <path d="M8 12h8" />
    </svg>
  );
}

function StashIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21 8a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2" />
      <path d="M3 8v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8" />
      <path d="M10 12h4" />
    </svg>
  );
}

function PopIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21 8a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2" />
      <path d="M3 8v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8" />
      <path d="m9 14 3-3 3 3" />
      <path d="M12 11v6" />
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
