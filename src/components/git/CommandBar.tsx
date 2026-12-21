import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  Archive,
  ArchiveRestore,
  Check,
  ChevronDown,
  GitBranch,
  LoaderCircle,
  PanelLeft,
  RefreshCw,
  Search,
  TriangleAlert,
  Undo2,
} from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { useDismissibleDetails } from "../../hooks/useDismissibleDetails";
import { operationName } from "../../types";
import type { BranchInfo, RepoSnapshot } from "../../types";
import { matchesBranchQuery, splitLocalBranches } from "./branchGroups";

type CommandAction = "refresh" | "fetch" | "pull" | "push" | "stash" | "pop" | "stage";

interface CommandBarProps {
  lastRefreshedAt?: number;
  refreshError: string | null;
  repositoryBusy: boolean;
  onReviewConflicts: () => void;
  activeSnapshot?: RepoSnapshot;
  isDetachedHead: boolean;
  commitSearch: string;
  onCommitSearchChange: (value: string) => void;
  sidebarHidden: boolean;
  onToggleSidebar: () => void;
  onRefresh: () => void;
  onFetch: () => void;
  onPull: () => void;
  onPush: () => void;
  onStash: () => void;
  onPopStash: () => void;
  onUndoLastCommit: () => void;
  activeCommandAction: CommandAction | null;
  onCheckoutBranch: (branchName: string) => void;
  onCreateBranch: (branchName: string) => void;
}

export function CommandBar({
  lastRefreshedAt,
  refreshError,
  repositoryBusy,
  onReviewConflicts,
  activeSnapshot,
  isDetachedHead,
  commitSearch,
  onCommitSearchChange,
  sidebarHidden,
  onToggleSidebar,
  onRefresh,
  onFetch,
  onPull,
  onPush,
  onStash,
  onPopStash,
  onUndoLastCommit,
  activeCommandAction,
  onCheckoutBranch,
  onCreateBranch,
}: CommandBarProps) {
  const [branchQuery, setBranchQuery] = useState("");
  const [showOtherBranches, setShowOtherBranches] = useState(false);
  const branchMenuRef = useRef<HTMLDetailsElement>(null);
  useDismissibleDetails(branchMenuRef, () => {
    setBranchQuery("");
    setShowOtherBranches(false);
  });
  const operation = activeSnapshot?.operation ?? null;
  const conflictCount = activeSnapshot?.conflicted.length ?? 0;
  const needsReview = conflictCount > 0 || operation !== null;
  const branchLabel = operation === "rebase" ? "Rebasing"
    : isDetachedHead ? "Detached HEAD"
    : activeSnapshot?.head_branch ?? "Loading…";
  const ahead = activeSnapshot?.ahead ?? 0;
  const behind = activeSnapshot?.behind ?? 0;
  const upstream = activeSnapshot?.upstream ?? null;
  const busy = repositoryBusy || activeCommandAction !== null;
  const unavailable = busy || !activeSnapshot;
  const cannotSync = unavailable || isDetachedHead || needsReview;
  const refreshHint = refreshError
    ? `${refreshError}. Click to retry`
    : `Reload local changes${lastRefreshedAt
        ? `. Last checked at ${new Date(lastRefreshedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
        : ""}`;
  const { active: activeBranches, other: otherBranches } = useMemo(
    () => splitLocalBranches(activeSnapshot?.branches ?? [], activeSnapshot?.remote_branches ?? []),
    [activeSnapshot?.branches, activeSnapshot?.remote_branches],
  );

  const query = branchQuery.trim().toLowerCase();
  const shownActive = useMemo(
    () => activeBranches.filter((branch) => matchesBranchQuery(branch, query)),
    [activeBranches, query],
  );
  const shownOther = useMemo(
    () => otherBranches.filter((branch) => matchesBranchQuery(branch, query)),
    [otherBranches, query],
  );
  // A search should look everywhere, so matches in "other" reveal themselves.
  const otherExpanded = showOtherBranches || (query.length > 0 && shownOther.length > 0);

  function closeBranchMenu() {
    if (branchMenuRef.current) {
      branchMenuRef.current.open = false;
    }
    setBranchQuery("");
    setShowOtherBranches(false);
  }

  const newBranchName = branchQuery.trim();
  const canCreate = newBranchName.length > 0
    && !activeSnapshot?.branches.some((branch) => branch.name === newBranchName);

  function switchToBranch(name: string) {
    onCheckoutBranch(name);
    closeBranchMenu();
  }

  function icon(action: CommandAction, idle: ReactNode) {
    return activeCommandAction === action ? <LoaderCircle size={15} className="spin" /> : idle;
  }

  return (
    <div className="toolbar" role="toolbar" aria-label="Repository">
      <button
        className="iconButton"
        type="button"
        onClick={onToggleSidebar}
        aria-pressed={!sidebarHidden}
        aria-label="Branches"
        title={sidebarHidden ? "Show branches" : "Hide branches"}
      >
        <PanelLeft size={16} />
      </button>

      <details ref={branchMenuRef} className="popover branchMenu">
        <summary className="toolButton branchButton" title="Switch branch">
          <GitBranch size={15} />
          <span className="truncate">{branchLabel}</span>
          <ChevronDown size={14} />
        </summary>
        <div className="menu">
          <label className="search">
            <Search size={14} />
            <input
              value={branchQuery}
              onChange={(event) => setBranchQuery(event.target.value)}
              placeholder="Find or create a branch"
              aria-label="Find or create a branch"
              spellCheck={false}
              autoFocus
            />
          </label>
          <div className="menuList">
            {shownActive.map((branch) => (
              <BranchMenuRow key={branch.name} branch={branch} onSelect={switchToBranch} />
            ))}
            {/* Most repos accumulate far more stale local refs than active ones,
                so they stay behind a disclosure unless searched for. */}
            {otherExpanded
              ? shownOther.map((branch) => (
                  <BranchMenuRow key={branch.name} branch={branch} onSelect={switchToBranch} />
                ))
              : otherBranches.length > 0 && !query ? (
                  <button className="menuItem" type="button" onClick={() => setShowOtherBranches(true)}>
                    Show {otherBranches.length} local-only {otherBranches.length === 1 ? "branch" : "branches"}
                  </button>
                ) : null}
          </div>
          {canCreate ? (
            <button
              className="menuItem"
              type="button"
              disabled={busy}
              onClick={() => {
                onCreateBranch(newBranchName);
                closeBranchMenu();
              }}
            >
              <GitBranch size={14} />
              <span className="truncate">Create “{newBranchName}”</span>
            </button>
          ) : null}
        </div>
      </details>

      <div className="toolbarDivider" />

      {needsReview ? (
        <button className="toolButton needsReview" type="button" onClick={onReviewConflicts} disabled={busy}>
          <TriangleAlert size={15} />
          {conflictCount > 0
            ? `Resolve ${conflictCount} ${conflictCount === 1 ? "conflict" : "conflicts"}`
            // The changes pane holds the button that finishes it.
            : `${operationName(operation).replace(/^./, (letter) => letter.toUpperCase())} in progress`}
        </button>
      ) : null}
      <ToolButton label="Fetch" hint="Check all remotes" onClick={onFetch} disabled={unavailable}
        icon={icon("fetch", <ArrowDownToLine size={15} />)} />
      <ToolButton label="Pull" hint={upstream ? `Pull from ${upstream}` : "This branch is not published yet"}
        onClick={onPull} disabled={cannotSync || !upstream} count={behind}
        icon={icon("pull", <ArrowDown size={15} />)} />
      <ToolButton label={upstream || !activeSnapshot || isDetachedHead ? "Push" : "Publish"}
        hint={upstream ? `Push to ${upstream}` : "Publish this branch"}
        onClick={onPush} disabled={cannotSync} count={ahead}
        icon={icon("push", <ArrowUp size={15} />)} />

      <div className="toolbarSpace" />

      <IconAction label="Undo last commit" onClick={onUndoLastCommit}
        disabled={cannotSync || !activeSnapshot?.history.length} icon={<Undo2 size={16} />} />
      <IconAction label="Stash changes" onClick={onStash} disabled={unavailable || needsReview}
        icon={icon("stash", <Archive size={16} />)} />
      <IconAction label="Restore latest stash" onClick={onPopStash} disabled={unavailable || needsReview}
        icon={icon("pop", <ArchiveRestore size={16} />)} />
      <IconAction label={refreshHint} onClick={onRefresh} disabled={busy}
        icon={icon("refresh", refreshError
          ? <TriangleAlert size={16} color="var(--warn)" />
          : <RefreshCw size={16} />)} />

      <label className="search">
        <Search size={14} />
        <input
          className="historySearch"
          value={commitSearch}
          onChange={(event) => onCommitSearchChange(event.target.value)}
          placeholder="Search history"
          aria-label="Search history"
          spellCheck={false}
        />
      </label>
    </div>
  );
}

function ToolButton({ label, hint, icon, count = 0, disabled, onClick }: {
  label: string;
  hint: string;
  icon: ReactNode;
  count?: number;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button className={`toolButton ${count > 0 ? "hasWork" : ""}`} type="button" title={hint}
      aria-label={count > 0 ? `${label}, ${count} commits` : label} disabled={disabled} onClick={onClick}>
      {icon}
      <span className="toolLabel">{label}</span>
      {count > 0 ? <span className="count">{count}</span> : null}
    </button>
  );
}

function IconAction({ label, icon, disabled, onClick }: {
  label: string;
  icon: ReactNode;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button className="iconButton" type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick}>
      {icon}
    </button>
  );
}

function BranchMenuRow({ branch, onSelect }: { branch: BranchInfo; onSelect: (name: string) => void }) {
  return (
    <button className="menuItem" type="button" onClick={() => onSelect(branch.name)} title={branch.upstream ?? branch.name}>
      <span className="menuItemText truncate">{branch.name}</span>
      {branch.head ? <Check size={15} className="menuCheck" /> : null}
    </button>
  );
}
