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

export interface GitKrakenImportResult {
  state: PersistedState;
  imported_profiles: number;
  imported_tabs: number;
  skipped_paths: string[];
}

export interface GitKrakenImportPreviewProfile {
  source_ref: string;
  name: string;
  host: GitHost;
  host_domain: string;
  author_name: string;
  author_email: string;
  repo_paths: string[];
}

export interface GitKrakenImportPreview {
  profiles: GitKrakenImportPreviewProfile[];
  skipped_paths: string[];
}

export interface GitKrakenImportRepoSelection {
  path: string;
  selected: boolean;
}

export interface GitKrakenImportSelection {
  source_ref: string;
  selected: boolean;
  name: string;
  host: GitHost;
  host_domain: string;
  author_name: string;
  author_email: string;
  repos: GitKrakenImportRepoSelection[];
}

export interface BranchInfo {
  name: string;
  upstream: string | null;
  head: boolean;
}

export interface HistoryEntry {
  graph: string;
  hash: string;
  author: string;
  date: string;
  subject: string;
  decorations: string;
}

export interface FileChange {
  path: string;
  status: string;
}

export interface RepoSnapshot {
  head_branch: string;
  upstream: string | null;
  ahead: number;
  behind: number;
  branches: BranchInfo[];
  history: HistoryEntry[];
  staged: FileChange[];
  unstaged: FileChange[];
  conflicted: FileChange[];
}

export interface ProfileInput {
  name: string;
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
