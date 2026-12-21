import type { RepoSnapshot } from "../types";

export interface SnapshotRequest {
  profileId: string;
  repoPath: string;
  commitLimit: number;
}

// Share a pending read, but never silently drop a request for more history.
export function createSnapshotLoader(read: (request: SnapshotRequest) => Promise<RepoSnapshot>) {
  const pending = new Map<string, { limit: number; promise: Promise<RepoSnapshot> }>();

  function load(request: SnapshotRequest): Promise<RepoSnapshot> {
    const key = JSON.stringify([request.profileId, request.repoPath]);
    const existing = pending.get(key);
    if (existing) {
      if (existing.limit >= request.commitLimit) return existing.promise;
      return existing.promise.catch(() => undefined).then(() => load(request));
    }
    const promise = Promise.resolve().then(() => read(request)).finally(() => {
      if (pending.get(key)?.promise === promise) pending.delete(key);
    });
    pending.set(key, { limit: request.commitLimit, promise });
    return promise;
  }
  return Object.assign(load, {
    invalidate(profileId: string, repoPath: string) {
      pending.delete(JSON.stringify([profileId, repoPath]));
    },
  });
}
