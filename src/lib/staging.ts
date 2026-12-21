import type { FileChange, RepoSnapshot } from "../types";

export type StageDirection = "stage" | "unstage";

/**
 * What the lists look like once Git has moved these files. Shown right away; the
 * snapshot that follows is the truth and replaces it.
 */
export function moveBetweenLists(
  snapshot: RepoSnapshot,
  paths: readonly string[],
  direction: StageDirection,
): RepoSnapshot {
  const moving = new Set(paths);
  const from = direction === "stage" ? snapshot.unstaged : snapshot.staged;
  const to = new Map((direction === "stage" ? snapshot.staged : snapshot.unstaged).map((file) => [file.path, file]));

  for (const file of from) {
    if (!moving.has(file.path)) continue;
    const existing = to.get(file.path);
    to.set(file.path, existing ? mergeChanges(existing, file) : { ...file, status: movedStatus(file.status, direction) });
  }

  const rest = from.filter((file) => !moving.has(file.path));
  const target = [...to.values()].sort((left, right) => (left.path < right.path ? -1 : 1));
  return direction === "stage"
    ? { ...snapshot, unstaged: rest, staged: target }
    : { ...snapshot, staged: rest, unstaged: target };
}

function movedStatus(status: string, direction: StageDirection) {
  if (direction === "stage") return status === "Untracked" ? "Added" : status;
  return status === "Added" ? "Untracked" : status;
}

function mergeChanges(existing: FileChange, incoming: FileChange): FileChange {
  const add = (left: number | null, right: number | null) => (left === null || right === null ? null : left + right);
  return {
    ...existing,
    additions: add(existing.additions, incoming.additions),
    deletions: add(existing.deletions, incoming.deletions),
  };
}
