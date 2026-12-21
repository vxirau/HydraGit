use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Profile {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub profile_avatar_path: String,
    pub host: super::GitHost,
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
    pub tabs: Vec<super::RepoTab>,
    pub active_tab_id: Option<String>,
}

impl Profile {
    pub fn new(id: String, name: String) -> Self {
        Self {
            id,
            name,
            profile_avatar_path: String::new(),
            host: super::GitHost::default(),
            host_domain: String::new(),
            author_name: String::new(),
            author_email: String::new(),
            use_ssh_agent: false,
            ssh_private_key_path: String::new(),
            ssh_public_key_path: String::new(),
            use_git_credential_manager: false,
            ssh_command: String::new(),
            integrations: default_integrations(),
            source: None,
            source_ref: None,
            tabs: Vec::new(),
            active_tab_id: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecentRepo {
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
    pub profile_avatar_path: String,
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
    pub profile_avatar_path: String,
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
