import type { ReactNode } from "react";
import type { RepoSnapshot, RepoTab } from "../types";

interface CommandBarProps {
  activeTab: RepoTab;
  activeSnapshot?: RepoSnapshot;
  branchDraft: string;
  commitSearch: string;
  onBranchDraftChange: (value: string) => void;
  onCommitSearchChange: (value: string) => void;
  onRefresh: () => void;
  onFetch: () => void;
  onPush: () => void;
  onStageAll: () => void;
  onCreateBranch: () => void;
}

export function CommandBar({
  activeTab,
  activeSnapshot,
  branchDraft,
  commitSearch,
  onBranchDraftChange,
  onCommitSearchChange,
  onRefresh,
  onFetch,
  onPush,
  onStageAll,
  onCreateBranch,
}: CommandBarProps) {
  return (
    <section className="commandBar">
      <div className="commandContext">
        <ContextPill
          label="Repository"
          value={activeTab.name}
          detail={activeTab.path}
          icon={<RepoIcon />}
        />
        <ContextPill
          label="Branch"
          value={activeSnapshot?.head_branch ?? "Loading"}
          detail={`Ahead ${activeSnapshot?.ahead ?? 0} / Behind ${activeSnapshot?.behind ?? 0}`}
          icon={<BranchIcon />}
        />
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
          label="Push"
          hint="Push current branch"
          icon={<PushIcon />}
          onClick={onPush}
        />
        <ActionButton
          label="Stage"
          hint="Stage all changes"
          icon={<StageIcon />}
          onClick={onStageAll}
        />
      </div>

      <div className="commandTools">
        <div className="branchComposer" title="Create a new branch from the current HEAD">
          <BranchIcon />
          <input
            value={branchDraft}
            onChange={(event) => onBranchDraftChange(event.target.value)}
            placeholder="new-branch-name"
          />
          <button className="primaryButton branchCreateButton" onClick={onCreateBranch}>
            Create
          </button>
        </div>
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

function ContextPill({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: string;
  detail: string;
  icon: ReactNode;
}) {
  return (
    <div className="contextPill" title={`${label}: ${value}`}>
      <div className="contextIcon">{icon}</div>
      <div className="contextText">
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{detail}</small>
      </div>
    </div>
  );
}

function ActionButton({
  label,
  hint,
  icon,
  onClick,
}: {
  label: string;
  hint: string;
  icon: ReactNode;
  onClick: () => void;
}) {
  return (
    <button className="commandActionButton" onClick={onClick} title={hint}>
      <span className="commandActionIcon">{icon}</span>
      <span className="commandActionLabel">{label}</span>
    </button>
  );
}

function RepoIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 7.5a2 2 0 0 1 2-2h5l1.8 2H19a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7.5Z" />
    </svg>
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

function StageIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6h12v12H6zM9 12l2 2 4-4" />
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
