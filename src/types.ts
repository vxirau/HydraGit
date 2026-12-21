export type GitHost =
  | "GitHub"
  | "GitLab"
  | "SelfHostedGitLab"
  | "GenericGit";

export type IntegrationProvider =
  | "GitHub"
  | "GitHubEnterprise"
  | "GitLab"
  | "GitLabSelfManaged"
  | "Bitbucket"
  | "BitbucketDataCenter"
  | "AzureDevOps"
  | "JiraCloud"
  | "JiraDataCenter"
  | "Trello";

export interface ProviderIntegration {
  provider: IntegrationProvider;
  connected: boolean;
  base_url: string;
  account_label: string;
  username: string;
  access_token: string;
}

export interface RepoTab {
  id: string;
  name: string;
  path: string;
}

export interface Profile {
  id: string;
  name: string;
  profile_avatar_path: string;
  host: GitHost;
  host_domain: string;
  author_name: string;
  author_email: string;
  use_ssh_agent: boolean;
  ssh_private_key_path: string;
  ssh_public_key_path: string;
  use_git_credential_manager: boolean;
  ssh_command: string;
  integrations: ProviderIntegration[];
  source?: string | null;
  source_ref?: string | null;
  tabs: RepoTab[];
  active_tab_id: string | null;
}

export interface PersistedState {
  next_id: number;
  active_profile_id: string | null;
  profiles: Profile[];
  recent_repos: RecentRepo[];
  preferences: AppPreferences;
}

// Values match the Rust serde representation (kebab-case enum variants).
export type PullStrategy = "merge" | "rebase" | "ff-only";
export type DateFormat = "relative" | "absolute";

export interface AppPreferences {
  auto_fetch_interval_minutes: number;
  auto_prune: boolean;
  default_branch_name: string;
  graph_commit_limit: number;
  lazy_load_graph: boolean;
  remember_tabs: boolean;
  pull_strategy: PullStrategy;
  auto_stash: boolean;
  confirm_discard: boolean;
  date_format: DateFormat;
  diff_tab_width: number;
  left_sidebar_width: number;
  right_sidebar_width: number;
}

// Mirrors MIN_SIDEBAR_WIDTH / MAX_SIDEBAR_WIDTH in the Rust backend, which
// clamps these values again on save.
export const MIN_SIDEBAR_WIDTH = 200;
export const MAX_SIDEBAR_WIDTH = 640;

export interface RecentRepo {
  name: string;
  path: string;
}

export interface ImportSourceInfo {
  key: string;
  label: string;
}

export interface ImportPreviewProfile {
  source_ref: string;
  name: string;
  host: GitHost;
  host_domain: string;
  author_name: string;
  author_email: string;
  repo_paths: string[];
  /** Integration providers with their connection info (provider, base_url, username) */
  integrations?: [IntegrationProvider, string, string][];
  ssh_private_key_path?: string;
  ssh_public_key_path?: string;
  use_ssh_agent?: boolean;
}

export interface ImportPreview {
  source_key: string;
  source_label: string;
  profiles: ImportPreviewProfile[];
  recent_repos: string[];
  skipped_paths: string[];
}

export interface ImportRepoSelection {
  path: string;
  selected: boolean;
}

export interface ImportSelection {
  source_ref: string;
  selected: boolean;
  name: string;
  host: GitHost;
  host_domain: string;
  author_name: string;
  author_email: string;
  repos: ImportRepoSelection[];
  /** Integration providers with their connection info (provider, base_url, username) */
  integrations?: [IntegrationProvider, string, string][];
  ssh_private_key_path?: string;
  ssh_public_key_path?: string;
  use_ssh_agent?: boolean;
}

export interface ImportRequest {
  source_key: string;
  profiles: ImportSelection[];
}

export interface ImportResultSummary {
  source_key: string;
  imported_profiles: number;
  imported_tabs: number;
  skipped_paths: string[];
}

export interface BatchImportResult {
  state: PersistedState;
  imported_profiles: number;
  imported_tabs: number;
  skipped_paths: string[];
  results: ImportResultSummary[];
}

export interface BranchInfo {
  name: string;
  hash: string;
  upstream: string | null;
  head: boolean;
}

export interface HistoryEntry {
  graph: string;
  hash: string;
  full_hash: string;
  parents: string[];
  author: string;
  author_email: string;
  date: string;
  subject: string;
  body_summary: string;
  decorations: string;
  refs: HistoryRef[];
}

export type HistoryRefKind =
  | "head"
  | "local_branch"
  | "remote_branch"
  | "tag"
  | "other";

export interface HistoryRef {
  name: string;
  kind: HistoryRefKind;
  current: boolean;
}

export interface FileChange {
  path: string;
  status: string;
  kind: "file" | "directory" | "submodule";
  /** Changed lines; null when they cannot be counted, as in binary files. */
  additions: number | null;
  deletions: number | null;
}

export interface WorkingTreeOperation {
  action: "stage" | "unstage";
  label: string;
  detail: string;
}

export interface CommitFileChange {
  path: string;
  old_path: string | null;
  status: string;
  additions: number;
  deletions: number;
}

export interface CommitDetails {
  hash: string;
  short_hash: string;
  subject: string;
  body: string;
  author: string;
  author_email: string;
  date: string;
  parents: string[];
  refs: HistoryRef[];
  files: CommitFileChange[];
  changed_files: number;
  additions: number;
  deletions: number;
}

export type RepoOperation = "merge" | "rebase" | "cherry_pick" | "revert" | "other";

export function operationName(operation: RepoOperation | null | undefined) {
  if (operation === "cherry_pick") return "cherry-pick";
  return operation && operation !== "other" ? operation : "operation";
}

export interface RepoSnapshot {
  head_branch: string;
  upstream: string | null;
  ahead: number;
  behind: number;
  merge_in_progress: boolean;
  operation: RepoOperation | null;
  merge_message: string | null;
  branches: BranchInfo[];
  remote_branches: BranchInfo[];
  history: HistoryEntry[];
  staged: FileChange[];
  unstaged: FileChange[];
  conflicted: FileChange[];
}

export interface ProfileInput {
  name: string;
  profile_avatar_path: string;
  host: GitHost;
  host_domain: string;
  author_name: string;
  author_email: string;
  ssh_command: string;
}

export interface ProfileSshInput {
  use_ssh_agent: boolean;
  ssh_private_key_path: string;
  ssh_public_key_path: string;
  use_git_credential_manager: boolean;
}

export interface IntegrationInput {
  provider: IntegrationProvider;
  base_url: string;
  account_label: string;
  username: string;
  access_token: string;
}

export interface ConflictContextChunk {
  kind: "context";
  text: string;
  start_line: number;
}

export interface ConflictMergeChunk {
  kind: "conflict";
  start_line: number;
  ours: string;
  theirs: string;
  base: string | null;
  result: string;
}

export type ConflictChunk = ConflictContextChunk | ConflictMergeChunk;

export interface ConflictFile {
  path: string;
  /** Sent back when saving, so the backend can notice edits made elsewhere. */
  fingerprint: string;
  chunks: ConflictChunk[];
}
