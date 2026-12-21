/**
 * Sample data for working on the interface in a browser: `npm run dev`, then
 * open http://127.0.0.1:4317/?scene=<name>. Never part of a production build.
 *
 * Scenes: default, conflict, rebase, clean, detached, empty (no commits),
 * hub (no tabs), first-run (no profile), loading, error.
 */
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import type {
  AppPreferences,
  BranchInfo,
  CommitDetails,
  ConflictFile,
  FileChange,
  HistoryEntry,
  PersistedState,
  Profile,
  RepoSnapshot,
} from "../types";

const scene = new URLSearchParams(window.location.search).get("scene") ?? "default";

const people = [
  ["Marta Soler", "marta@tramuntana.dev"],
  ["Jonas Lindqvist", "jonas@tramuntana.dev"],
  ["Aisha Rahman", "aisha@tramuntana.dev"],
  ["Victor Xirau", "victor@tramuntana.dev"],
] as const;

const hash = (id: string) => {
  let value = 2166136261;
  let out = "";
  for (let round = 0; out.length < 40; round += 1) {
    for (const character of `${id}:${round}`) value = Math.imul(value ^ character.charCodeAt(0), 16777619);
    out += (value >>> 0).toString(16).padStart(8, "0");
  }
  return out.slice(0, 40);
};

// id, parents, person, days ago, subject, refs, body
type Row = [string, string[], number, number, string, string?, string?];
const rows: Row[] = [
  ["m9", ["m8", "s3"], 3, 0, "Merge branch 'station-sync'", "HEAD -> main", "Sync now survives a dropped connection."],
  ["t2", ["t1"], 0, 0, "Draw tide curve from hourly readings", "tide-chart, origin/tide-chart"],
  ["s3", ["s2"], 1, 1, "Retry uploads with backoff", "origin/station-sync"],
  ["t1", ["m7"], 0, 1, "Add tide table parser"],
  ["m8", ["m7"], 2, 2, "Show wind direction as an arrow", "origin/main, origin/HEAD"],
  ["s2", ["s1"], 1, 3, "Store readings before sending them"],
  ["l1", ["m6"], 2, 3, "Translate alerts to Catalan and Spanish", "locale-ca"],
  ["m7", ["m6", "f2"], 3, 4, "Merge pull request #212 from fog-warning"],
  ["s1", ["m6"], 1, 5, "Extract station client from the map view"],
  ["f2", ["f1"], 0, 5, "Tune fog threshold for harbour stations"],
  ["f1", ["m5"], 0, 6, "Warn when visibility drops under 1 km"],
  ["m6", ["m5"], 3, 7, "Release 2.4.0", "tag: v2.4.0", "Adds alerts by area and a faster first load."],
  ["m5", ["m4"], 2, 9, "Load map tiles only for the visible area"],
  ["m4", ["m3", "c1"], 3, 11, "Merge branch 'cache-forecasts'"],
  ["c1", ["m2"], 1, 12, "Cache forecasts for ten minutes"],
  ["m3", ["m2"], 0, 13, "Fix gust label overlapping the station name on small screens", undefined, "Reported from Port de la Selva."],
  ["m2", ["m1"], 3, 16, "Replace polling with server-sent events"],
];
const subjects = ["Fix time zone of sunrise labels", "Add pressure trend to station page", "Reduce bundle size of the map",
  "Update station list", "Handle stations without wind data", "Move alert rules to their own module", "Test forecast parser with real files"];
for (let index = 1; index <= 60; index += 1) {
  rows.push([index === 1 ? "m1" : `o${index}`, index === 60 ? [] : [`o${index + 1}`], index % 4, 18 + index * 3,
    index === 60 ? "Initial commit" : subjects[index % subjects.length], index === 30 ? "tag: v2.3.0" : undefined]);
}

const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
const parseRefs = (refs = ""): HistoryEntry["refs"] => refs.split(", ").filter((ref) => ref && ref !== "origin/HEAD").map((ref) => {
  const name = ref.replace("HEAD -> ", "");
  return {
    name,
    kind: ref.startsWith("tag: ") ? "tag" : ref.startsWith("origin/") ? "remote_branch" : "local_branch",
    current: ref.startsWith("HEAD -> "),
  };
});
const history: HistoryEntry[] = rows.map(([id, parents, person, ago, subject, refs, body]) => ({
  graph: "*",
  hash: hash(id).slice(0, 7),
  full_hash: hash(id),
  parents: parents.map(hash),
  author: people[person][0],
  author_email: people[person][1],
  date: day(ago),
  subject,
  body_summary: body ?? "",
  decorations: refs ? `(${refs})` : "",
  refs: parseRefs(refs),
}));

const branch = (name: string, id: string, upstream: string | null = null, head = false): BranchInfo =>
  ({ name, hash: hash(id), upstream, head });
const change = (path: string, status: string, kind: FileChange["kind"] = "file"): FileChange => {
  // Stable made-up counts, so the summary has something to add up.
  const seed = parseInt(hash(path).slice(0, 4), 16);
  const counted = kind === "file" && status !== "Conflict";
  return {
    path, status, kind,
    additions: counted ? (status === "Deleted" ? 0 : 3 + (seed % 64)) : null,
    deletions: counted ? (status === "Added" || status === "Untracked" ? 0 : 1 + (seed % 23)) : null,
  };
};

const snapshot: RepoSnapshot = {
  head_branch: "main",
  upstream: "origin/main",
  ahead: 4,
  behind: 0,
  merge_in_progress: false,
  operation: null,
  merge_message: null,
  branches: [
    branch("main", "m9", "origin/main", true),
    branch("tide-chart", "t2", "origin/tide-chart"),
    branch("station-sync", "s3", "origin/station-sync"),
    branch("locale-ca", "l1"),
    branch("experiment/webgl-wind-particles-second-attempt", "m5"),
    branch("fog-warning", "f2"),
  ],
  remote_branches: ["main:m8", "tide-chart:t2", "station-sync:s3", "release/2.4:m6"]
    .map((item) => item.split(":")).map(([name, id]) => branch(`origin/${name}`, id)),
  history,
  staged: [change("src/map/WindArrow.tsx", "Modified"), change("src/map/wind.test.ts", "Added")],
  unstaged: [
    change("src/map/StationLayer.tsx", "Modified"),
    change("src/map/legacy/Compass.tsx", "Deleted"),
    change("src/stations/[id].tsx", "Modified"),
    change("src/stations/readings.ts", "Modified"),
    change("docs/tide-sources.md", "Untracked"),
    change("vendor/proj4", "Modified", "submodule"),
  ],
  conflicted: [],
};
const conflicted = [change("src/stations/client.ts", "Conflict"), change("src/stations/readings.ts", "Conflict")];
const detachedHistory = history.map((entry) => ({ ...entry, refs: entry.refs.map((ref) => ({ ...ref, current: false })) }));
detachedHistory[4] = { ...detachedHistory[4], refs: [{ name: "HEAD", kind: "head", current: true }, ...detachedHistory[4].refs] };
const detached = { history: detachedHistory, head_branch: "HEAD (no branch)", upstream: null, ahead: 0,
  branches: snapshot.branches.map((item) => ({ ...item, head: false })) };
const variants: Record<string, Partial<RepoSnapshot>> = {
  conflict: { conflicted, operation: "merge", merge_in_progress: true, merge_message: "Merge branch 'station-sync'", unstaged: [], behind: 2 },
  rebase: { ...detached, conflicted, operation: "rebase", unstaged: [], staged: [] },
  clean: { staged: [], unstaged: [], ahead: 0 },
  detached: { ...detached, staged: [], unstaged: [] },
  empty: { history: [], branches: [], remote_branches: [], upstream: null, ahead: 0, staged: [],
    unstaged: [change("README.md", "Untracked")] },
};

const details = (commit: string): CommitDetails => {
  const entry = history.find((item) => item.hash === commit || item.full_hash === commit) ?? history[0];
  const files = [
    { path: "src/stations/client.ts", old_path: "src/map/client.ts", status: "Renamed", additions: 48, deletions: 12 },
    { path: "src/stations/readings.ts", old_path: null, status: "Modified", additions: 21, deletions: 6 },
    { path: "src/stations/backoff.ts", old_path: null, status: "Added", additions: 34, deletions: 0 },
    { path: "src/map/poll.ts", old_path: null, status: "Deleted", additions: 0, deletions: 57 },
    { path: "CHANGELOG.md", old_path: null, status: "Modified", additions: 3, deletions: 0 },
  ];
  return {
    hash: entry.full_hash, short_hash: entry.hash, subject: entry.subject,
    body: entry.body_summary && `${entry.body_summary}\n\nReadings are written to disk first, so nothing is lost when a station goes offline halfway through an upload.`,
    author: entry.author, author_email: entry.author_email, date: `${entry.date} 09:42:10 +0200`,
    parents: entry.parents, refs: entry.refs, files, changed_files: files.length,
    additions: files.reduce((sum, file) => sum + file.additions, 0),
    deletions: files.reduce((sum, file) => sum + file.deletions, 0),
  };
};

const patch = (path: string) => `diff --git a/${path} b/${path}
index 3f1c2aa..b7e90d1 100644
--- a/${path}
+++ b/${path}
@@ -12,9 +12,14 @@ export class StationClient {
   private queue: Reading[] = [];
 
   async send(reading: Reading) {
-    await fetch(this.url, { method: "POST", body: JSON.stringify(reading) });
+    // Keep the reading until the server has confirmed it.
+    this.queue.push(reading);
+    await store.write(this.queue);
+    await this.flush();
   }
 
+  private attempts = 0;
+
   get pending() {
     return this.queue.length;
   }
@@ -41,4 +46,5 @@ export function windLabel(speed: number) {
-  return speed + " kn";
+  if (Number.isNaN(speed)) return "no data";
+  return \`\${Math.round(speed)} kn\`;
 }
 
 const MAX_AGE = 600;
`;

const conflictFile = (path: string): ConflictFile => ({
  path,
  fingerprint: "sample",
  chunks: [
    { kind: "context", start_line: 1, text: 'import { store } from "../store";\n\nexport class StationClient {\n  private queue: Reading[] = [];\n\n' },
    { kind: "conflict", start_line: 6, base: "  retryDelay = 1000;\n",
      ours: "  retryDelay = 2000;\n  maxAttempts = 5;\n", theirs: "  retryDelay = backoff(this.attempts);\n",
      result: "  retryDelay = 2000;\n  maxAttempts = 5;\n" },
    { kind: "context", start_line: 14, text: "\n  get pending() {\n    return this.queue.length;\n  }\n\n" },
    { kind: "conflict", start_line: 19, base: null, ours: "  close() {\n    this.queue = [];\n  }\n",
      theirs: "  async close() {\n    await this.flush();\n  }\n", result: "  close() {\n    this.queue = [];\n  }\n" },
    { kind: "context", start_line: 28, text: "}\n" },
  ],
});

const preferences: AppPreferences = {
  auto_fetch_interval_minutes: 10, auto_prune: true, default_branch_name: "main", graph_commit_limit: 250,
  lazy_load_graph: true, remember_tabs: true, pull_strategy: "merge", auto_stash: false, confirm_discard: true,
  date_format: "relative", diff_tab_width: 4, left_sidebar_width: 240, right_sidebar_width: 340,
};
const profile = (id: string, name: string, email: string, host: Profile["host"], repos: string[]): Profile => ({
  id, name, profile_avatar_path: "", host, host_domain: host === "SelfHostedGitLab" ? "git.tramuntana.dev" : "",
  author_name: "Victor Xirau", author_email: email, use_ssh_agent: true, ssh_private_key_path: "", ssh_public_key_path: "",
  use_git_credential_manager: false, ssh_command: "", integrations: [],
  tabs: repos.map((repo) => ({ id: `${id}-${repo}`, name: repo, path: `/Users/victor/code/${repo}` })),
  active_tab_id: repos[0] ? `${id}-${repos[0]}` : null,
});

let state: PersistedState = {
  next_id: 20,
  active_profile_id: scene === "first-run" ? null : "work",
  profiles: scene === "first-run" ? [] : [
    profile("work", "Tramuntana", "victor@tramuntana.dev", "SelfHostedGitLab",
      scene === "hub" ? [] : ["tramuntana-web", "station-firmware", "forecast-api"]),
    profile("personal", "Personal", "hello@vxirau.dev", "GitHub", ["dotfiles"]),
  ],
  recent_repos: scene === "first-run" ? [] : ["tramuntana-web", "station-firmware", "forecast-api", "tide-tables", "dotfiles", "press-kit"]
    .map((name) => ({ name, path: `/Users/victor/code/${name}` })),
  preferences,
};

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

mockWindows("main");
mockIPC(async (command, payload) => {
  const args = (payload ?? {}) as Record<string, never> & { [key: string]: unknown };
  const updateProfile = (id: unknown, patchProfile: Partial<Profile>) => {
    state = { ...state, profiles: state.profiles.map((item) => (item.id === id ? { ...item, ...patchProfile } : item)) };
    return state;
  };
  switch (command) {
    case "get_state": return state;
    case "take_startup_notice": return null;
    case "take_pending_repositories": return [];
    case "list_import_sources":
      return [{ key: "gitkraken", label: "GitKraken" }, { key: "sourcegit", label: "SourceGit" },
        { key: "gitnuro", label: "Gitnuro" }, { key: "lithiumgit", label: "LithiumGit" }];
    case "preview_import":
      if (args.sourceKey !== "gitkraken") throw "No importable workspaces were found for this app on this machine";
      return { source_key: "gitkraken", source_label: "GitKraken", recent_repos: [], skipped_paths: ["/Users/victor/old/map"],
        profiles: [{ source_ref: "a", name: "Tramuntana", host: "GitHub", host_domain: "", author_name: "Victor Xirau",
          author_email: "victor@tramuntana.dev", repo_paths: ["/Users/victor/code/tramuntana-web", "/Users/victor/code/forecast-api"],
          integrations: [["GitHub", "", "vxirau"]], use_ssh_agent: true }] };
    case "select_profile": state = { ...state, active_profile_id: args.profileId as string }; return state;
    case "select_tab": return updateProfile(args.profileId, { active_tab_id: args.tabId as string });
    case "close_tab": {
      const tabs = state.profiles.find((item) => item.id === args.profileId)?.tabs.filter((tab) => tab.id !== args.tabId) ?? [];
      return updateProfile(args.profileId, { tabs, active_tab_id: tabs[0]?.id ?? null });
    }
    case "update_preferences": state = { ...state, preferences: args.input as AppPreferences }; return state;
    case "load_commit_details": await pause(120); return details(args.commitHash as string);
    case "load_commit_file_diff":
    case "load_working_tree_file_diff": return patch(args.filePath as string);
    case "load_conflict_file": return conflictFile(args.filePath as string);
    case "load_avatar": throw "no avatar";
    case "load_repo_snapshot":
      if (scene === "loading") await pause(600_000);
      if (scene === "error") throw "/Users/victor/code/tramuntana-web is not a Git working tree";
      return { ...snapshot, ...variants[scene] };
    case "set_repository_menu_enabled":
    case "watch_repository":
    case "show_window": return null;
    case "plugin:dialog|open": return "/Users/victor/code";
  }
  if (args.repoPath) {
    // Every repository action ends in a fresh snapshot.
    await pause(500);
    if (command === "push_repo") throw "Push failed: ! [rejected] main -> main (fetch first)\nerror: failed to push some refs to 'git@git.tramuntana.dev:web.git'";
    return { ...snapshot, ...variants[scene] };
  }
  return state;
}, { shouldMockEvents: true });
