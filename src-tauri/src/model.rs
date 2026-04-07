use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PersistedState {
    #[serde(default = "default_next_id")]
    pub next_id: u64,
    #[serde(default)]
    pub active_profile_id: Option<String>,
    #[serde(default)]
    pub profiles: Vec<Profile>,
    #[serde(default)]
    pub recent_repos: Vec<RecentRepo>,
    #[serde(default)]
    pub preferences: AppPreferences,
}

impl Default for PersistedState {
    fn default() -> Self {
        Self {
            next_id: 1,
            active_profile_id: None,
            profiles: Vec::new(),
            recent_repos: Vec::new(),
            preferences: AppPreferences::default(),
        }
    }
}

impl PersistedState {
    pub fn alloc_id(&mut self, prefix: &str) -> String {
        let id = format!("{prefix}-{}", self.next_id);
        self.next_id += 1;
        id
    }
}

fn default_next_id() -> u64 {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppPreferences {
    #[serde(default = "default_auto_fetch_interval_minutes")]
    pub auto_fetch_interval_minutes: u32,
    #[serde(default = "default_auto_prune")]
    pub auto_prune: bool,
    #[serde(default = "default_default_branch_name")]
    pub default_branch_name: String,
    #[serde(default = "default_graph_commit_limit")]
    pub graph_commit_limit: usize,
    #[serde(default = "default_lazy_load_graph")]
    pub lazy_load_graph: bool,
    #[serde(default = "default_remember_tabs")]
    pub remember_tabs: bool,
}

impl Default for AppPreferences {
    fn default() -> Self {
        Self {
            auto_fetch_interval_minutes: default_auto_fetch_interval_minutes(),
            auto_prune: default_auto_prune(),
            default_branch_name: default_default_branch_name(),
            graph_commit_limit: default_graph_commit_limit(),
            lazy_load_graph: default_lazy_load_graph(),
            remember_tabs: default_remember_tabs(),
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpdatePreferencesInput {
    pub auto_fetch_interval_minutes: u32,
    pub auto_prune: bool,
    pub default_branch_name: String,
    pub graph_commit_limit: usize,
    pub lazy_load_graph: bool,
    pub remember_tabs: bool,
}

fn default_auto_fetch_interval_minutes() -> u32 {
    0
}

fn default_auto_prune() -> bool {
    true
}

fn default_default_branch_name() -> String {
    "main".to_owned()
}

fn default_graph_commit_limit() -> usize {
    250
}

fn default_lazy_load_graph() -> bool {
    true
}

fn default_remember_tabs() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub host: GitHost,
    pub host_domain: String,
    pub author_name: String,
    pub author_email: String,
    #[serde(default)]
    pub use_ssh_agent: bool,
    #[serde(default)]
    pub ssh_private_key_path: String,
    #[serde(default)]
    pub ssh_public_key_path: String,
    #[serde(default)]
    pub use_git_credential_manager: bool,
    pub ssh_command: String,
    #[serde(default)]
    pub integrations: Vec<ProviderIntegration>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_ref: Option<String>,
    pub tabs: Vec<RepoTab>,
    pub active_tab_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecentRepo {
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RepoTab {
    pub id: String,
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, Default, PartialEq, Eq, Hash)]
pub enum GitHost {
    #[default]
    GitHub,
    GitLab,
    SelfHostedGitLab,
    GenericGit,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum IntegrationProvider {
    GitHub,
    GitHubEnterprise,
    GitLab,
    GitLabSelfManaged,
    Bitbucket,
    BitbucketDataCenter,
    AzureDevOps,
    JiraCloud,
    JiraDataCenter,
    Trello,
}

pub const ALL_INTEGRATION_PROVIDERS: [IntegrationProvider; 10] = [
    IntegrationProvider::GitHub,
    IntegrationProvider::GitHubEnterprise,
    IntegrationProvider::GitLab,
    IntegrationProvider::GitLabSelfManaged,
    IntegrationProvider::Bitbucket,
    IntegrationProvider::BitbucketDataCenter,
    IntegrationProvider::AzureDevOps,
    IntegrationProvider::JiraCloud,
    IntegrationProvider::JiraDataCenter,
    IntegrationProvider::Trello,
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderIntegration {
    pub provider: IntegrationProvider,
    pub connected: bool,
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub account_label: String,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub access_token: String,
}

impl ProviderIntegration {
    pub fn disconnected(provider: IntegrationProvider) -> Self {
        Self {
            provider,
            connected: false,
            base_url: String::new(),
            account_label: String::new(),
            username: String::new(),
            access_token: String::new(),
        }
    }
}

pub fn default_integrations() -> Vec<ProviderIntegration> {
    ALL_INTEGRATION_PROVIDERS
        .into_iter()
        .map(ProviderIntegration::disconnected)
        .collect()
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateProfileInput {
    pub name: String,
    pub host: GitHost,
    pub host_domain: String,
    pub author_name: String,
    pub author_email: String,
    pub ssh_command: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpdateProfileInput {
    pub profile_id: String,
    pub name: String,
    pub host: GitHost,
    pub host_domain: String,
    pub author_name: String,
    pub author_email: String,
    pub ssh_command: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpdateProfileSshInput {
    pub profile_id: String,
    pub use_ssh_agent: bool,
    pub ssh_private_key_path: String,
    pub ssh_public_key_path: String,
    pub use_git_credential_manager: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpdateIntegrationInput {
    pub profile_id: String,
    pub provider: IntegrationProvider,
    pub base_url: String,
    pub account_label: String,
    pub username: String,
    pub access_token: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct DisconnectIntegrationInput {
    pub profile_id: String,
    pub provider: IntegrationProvider,
}
