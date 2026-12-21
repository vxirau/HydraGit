import type { BranchInfo, HistoryRef } from "../../../types";

export interface RefLabel {
  name: string;
  kind: "current" | "local" | "tag" | "remote";
  /** The full name, and the remote branch that is at the same commit. */
  title: string;
  /** Its remote branch is at the same commit. */
  synced: boolean;
}

const order: Array<RefLabel["kind"]> = ["current", "local", "tag", "remote"];

export function refLabels(refs: HistoryRef[], branches: BranchInfo[]): RefLabel[] {
  const local = refs.filter((ref) => ref.kind === "local_branch");
  const upstreamOf = (name: string) => branches.find((branch) => branch.name === name)?.upstream;
  const trackedBy = (remote: HistoryRef) =>
    local.find((ref) => upstreamOf(ref.name) === remote.name) ??
    local.find((ref) => remote.name.slice(remote.name.indexOf("/") + 1) === ref.name);

  const labels = new Map<HistoryRef, RefLabel>();
  for (const ref of refs) {
    if (ref.kind === "other" && !ref.current) continue;
    if (ref.kind === "remote_branch" && trackedBy(ref)) continue;
    const name = ref.kind === "tag" ? ref.name.replace(/^tag:\s*/, "") : ref.name;
    const kind = ref.current || ref.kind === "head" ? "current"
      : ref.kind === "tag" ? "tag"
      : ref.kind === "remote_branch" ? "remote"
      : "local";
    labels.set(ref, { name, kind, title: name, synced: false });
  }
  for (const ref of refs) {
    const branch = ref.kind === "remote_branch" ? trackedBy(ref) : undefined;
    const label = branch && labels.get(branch);
    if (!label) continue;
    label.title += `, in sync with ${ref.name}`;
    label.synced = true;
  }

  return [...labels.values()].sort(
    (left, right) => order.indexOf(left.kind) - order.indexOf(right.kind) || left.name.localeCompare(right.name),
  );
}
