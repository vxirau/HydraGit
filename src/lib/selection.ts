import type { FileChange } from "../types";

interface SelectedFile {
  path: string;
  status: string;
  staged: boolean;
}

/** Follows the open file when it moves between the staged and unstaged lists. */
export function reconcileSelection(
  selected: SelectedFile | null | undefined,
  snapshot: { staged: FileChange[]; unstaged: FileChange[] },
): SelectedFile | null {
  if (!selected) return null;
  const find = (staged: boolean) => {
    const file = (staged ? snapshot.staged : snapshot.unstaged).find((item) => item.path === selected.path);
    return file ? { path: file.path, status: file.status, staged } : null;
  };
  return find(selected.staged) ?? find(!selected.staged);
}
