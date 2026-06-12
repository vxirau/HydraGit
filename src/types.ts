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

export interface AppPreferences {
  auto_fetch_interval_minutes: number;
  auto_prune: boolean;
  default_branch_name: string;
  graph_commit_limit: number;
  lazy_load_graph: boolean;
  remember_tabs: boolean;
}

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
  /** Integration providers with their connection info (provider, base_url, username, access_token) */
  integrations?: [IntegrationProvider, string, string, string][];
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
  /** Integration providers with their connection info (provider, base_url, username, access_token) */
  integrations?: [IntegrationProvider, string, string, string][];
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
}

export interface CommitFileChange {
  path: string;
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

export interface RepoSnapshot {
  head_branch: string;
  upstream: string | null;
  ahead: number;
  behind: number;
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
  chunks: ConflictChunk[];
}
