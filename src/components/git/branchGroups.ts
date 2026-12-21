import type { BranchInfo } from "../../types";

/**
 * Splits local branches into the ones worth showing by default and the rest.
 *
 * "Active" means the checked-out branch or one that tracks a branch still on the
 * remote. Everything else — old cascade/* refs, SHA-named branches, abandoned
 * work — goes under "other", which is usually the large majority.
 */
export function splitLocalBranches(branches: BranchInfo[], remotes: BranchInfo[]) {
  const remoteNames = new Set(remotes.map((branch) => branch.name));
  const active: BranchInfo[] = [];
  const other: BranchInfo[] = [];

  for (const branch of branches) {
    // Without remotes nothing can track one, so every branch counts.
    if (remotes.length === 0 || branch.head || (branch.upstream && remoteNames.has(branch.upstream))) {
      active.push(branch);
    } else {
      other.push(branch);
    }
  }

  return { active: sortBranches(active), other: sortBranches(other) };
}

/** Current branch first, then alphabetical. */
export function sortBranches(branches: BranchInfo[]) {
  return [...branches].sort((left, right) => {
    if (left.head !== right.head) {
      return left.head ? -1 : 1;
    }
    return left.name.localeCompare(right.name);
  });
}

export function matchesBranchQuery(branch: BranchInfo, query: string) {
  if (!query) {
    return true;
  }
  return `${branch.name} ${branch.upstream ?? ""}`.toLowerCase().includes(query);
}

/** Remote branches by remote, both in alphabetical order. */
export function groupByRemote(branches: BranchInfo[]) {
  const groups = new Map<string, BranchInfo[]>();
  for (const branch of sortBranches(branches)) {
    const remote = branch.name.split("/", 1)[0];
    groups.set(remote, [...(groups.get(remote) ?? []), branch]);
  }
  return [...groups].map(([name, grouped]) => ({ name, branches: grouped }));
}
