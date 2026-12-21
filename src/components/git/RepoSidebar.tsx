import { ArrowDown, ArrowUp, Ellipsis, GitBranch, Plus, Search } from "lucide-react";
import { useDeferredValue, useMemo, useState, type MouseEvent } from "react";
import type { BranchInfo, RepoSnapshot } from "../../types";
import { groupByRemote, matchesBranchQuery, splitLocalBranches } from "./branchGroups";
import { ContextMenu, menuPoint, type MenuEntry, type MenuPoint } from "./ContextMenu";
import { moveBetweenRows } from "./FileList";
import { buildGraphLayout } from "./graph/layout";
import { PaneGroup } from "./PaneGroup";

interface RepoSidebarProps {
  activeSnapshot?: RepoSnapshot;
  filter: string;
  onFilterChange: (value: string) => void;
  onCheckoutBranch: (branchName: string) => void;
  /** Without a commit, the branch starts at HEAD. */
  onCreateBranchAt: (commitHash?: string) => void;
  onDeleteBranch: (branchName: string) => void;
  onSelectBranchTip: (commitHash: string) => void;
}

export function RepoSidebar({
  activeSnapshot,
  filter,
  onFilterChange,
  onCheckoutBranch,
  onCreateBranchAt,
  onDeleteBranch,
  onSelectBranchTip,
}: RepoSidebarProps) {
  const [menu, setMenu] = useState<{ at: MenuPoint; branch: BranchInfo; remote: boolean } | null>(null);
  const query = useDeferredValue(filter.trim().toLowerCase());
  const filtering = query.length > 0;

  // Classification is shared with the command bar's branch menu so both agree on
  // what counts as an active branch.
  const { active, other } = useMemo(
    () => splitLocalBranches(activeSnapshot?.branches ?? [], activeSnapshot?.remote_branches ?? []),
    [activeSnapshot?.branches, activeSnapshot?.remote_branches],
  );
  const allRemotes = useMemo(() => groupByRemote(activeSnapshot?.remote_branches ?? []), [activeSnapshot?.remote_branches]);

  // The lane each branch has in the graph, by its last commit. A branch that
  // sits on the current one has no lane of its own, so it stays neutral.
  const laneColors = useMemo(() => {
    const head = activeSnapshot?.branches.find((branch) => branch.head)?.hash;
    const { rows } = buildGraphLayout(activeSnapshot?.history ?? [], { head, openEnded: true });
    return new Map(rows.filter((row) => row.color > 0).map((row) => [row.entry.full_hash, `var(--lane-${row.color})`]));
  }, [activeSnapshot?.branches, activeSnapshot?.history]);

  const matching = (branches: BranchInfo[]) => branches.filter((branch) => matchesBranchQuery(branch, query));
  const branches = matching(active);
  const localOnly = matching(other);
  const remotes = allRemotes
    .map((remote) => ({ ...remote, branches: matching(remote.branches) }))
    .filter((remote) => remote.branches.length > 0);
  const remoteCount = remotes.reduce((count, remote) => count + remote.branches.length, 0);

  function tipHash(branch: BranchInfo) {
    const entry = activeSnapshot?.history.find((item) =>
      item.full_hash === branch.hash || item.refs.some((ref) => ref.name === branch.name));
    return entry?.hash ?? branch.hash ?? null;
  }

  function branchRow(branch: BranchInfo, remotePrefix = "") {
    const { name } = branch;
    const remote = remotePrefix !== "";
    const openMenu = (event: MouseEvent<HTMLElement>) => setMenu({ at: menuPoint(event), branch, remote });
    const ahead = branch.head ? activeSnapshot?.ahead ?? 0 : 0;
    const behind = branch.head ? activeSnapshot?.behind ?? 0 : 0;

    return (
      <li key={name} className={`paneRow ${branch.head ? "isCurrent" : ""}`} onContextMenu={openMenu}>
        <button
          className="rowMain"
          type="button"
          data-row={name}
          title={name}
          aria-current={branch.head || undefined}
          onClick={() => {
            const hash = tipHash(branch);
            if (hash) onSelectBranchTip(hash);
          }}
          onDoubleClick={() => {
            if (!branch.head) onCheckoutBranch(name);
          }}
        >
          <GitBranch size={14} className="rowIcon" color={branch.head ? "var(--green)" : laneColors.get(branch.hash)} />
          <span className="truncate">{name.slice(remotePrefix.length)}</span>
          {ahead + behind > 0 ? (
            <span className="aheadBehind" aria-label={`${ahead} ahead, ${behind} behind`}>
              {ahead > 0 ? <span><ArrowUp size={12} />{ahead}</span> : null}
              {behind > 0 ? <span><ArrowDown size={12} />{behind}</span> : null}
            </span>
          ) : null}
        </button>
        <button
          className="iconButton small rowAction"
          type="button"
          title="More"
          aria-label={`Actions for ${name}`}
          aria-haspopup="menu"
          onClick={openMenu}
        >
          <Ellipsis size={15} />
        </button>
      </li>
    );
  }

  function menuGroups(branch: BranchInfo, remote: boolean): MenuEntry[][] {
    const { name } = branch;
    const tip = tipHash(branch);
    const copy = (text: string) => void navigator.clipboard.writeText(text).catch(() => undefined);
    return [
      [
        ...(branch.head ? [] : [{ label: "Check out", run: () => onCheckoutBranch(name) }]),
        { label: "Create branch here…", disabled: !tip, run: () => tip && onCreateBranchAt(tip) },
      ],
      [
        { label: "Copy branch name", run: () => copy(name) },
        { label: "Copy commit SHA", disabled: !tip, run: () => tip && copy(tip) },
      ],
      remote || branch.head ? [] : [{ label: "Delete branch…", danger: true, run: () => onDeleteBranch(name) }],
    ];
  }

  return (
    <>
      <div className="paneHeader">
        <label className="search">
          <Search size={14} />
          <input
            value={filter}
            onChange={(event) => onFilterChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") onFilterChange("");
            }}
            placeholder="Filter branches"
            aria-label="Filter branches"
            spellCheck={false}
          />
        </label>
      </div>

      <div className="paneScroll" onKeyDown={moveBetweenRows}>
        {branches.length > 0 || !filtering ? (
          <PaneGroup
            title="Branches"
            count={branches.length}
            forceOpen={filtering}
            action={
              <button className="iconButton small" type="button" title="New branch" aria-label="New branch"
                disabled={!activeSnapshot} onClick={() => onCreateBranchAt()}>
                <Plus size={15} />
              </button>
            }
          >
            <ul>{branches.map((branch) => branchRow(branch))}</ul>
          </PaneGroup>
        ) : null}

        {localOnly.length > 0 ? (
          <PaneGroup title="Local only" count={localOnly.length} defaultOpen={false} forceOpen={filtering}>
            <ul>{localOnly.map((branch) => branchRow(branch))}</ul>
          </PaneGroup>
        ) : null}

        {remoteCount > 0 ? (
          <PaneGroup title="Remotes" count={remoteCount} defaultOpen={false} forceOpen={filtering}>
            {remotes.map((remote) => (
              <ul key={remote.name} aria-label={remote.name}>
                {allRemotes.length > 1 ? <li className="remoteName truncate">{remote.name}</li> : null}
                {remote.branches.map((branch) => branchRow(branch, `${remote.name}/`))}
              </ul>
            ))}
          </PaneGroup>
        ) : null}

        {filtering && branches.length + localOnly.length + remoteCount === 0 ? (
          <p className="paneNote">No matching branches</p>
        ) : null}
      </div>

      {menu ? (
        <ContextMenu at={menu.at} groups={menuGroups(menu.branch, menu.remote)} onClose={() => setMenu(null)} />
      ) : null}
    </>
  );
}
