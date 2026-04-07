use crate::models::{GitHost, IntegrationProvider};
use anyhow::Result;
use serde::Serialize;
use std::path::Path;

/// Every import provider implements this trait.
/// The generic flow is:  detect → load → (user reviews in UI) → apply.
pub trait ImportSource {
    /// Machine-readable key used in the database `source` column and in archive paths.
    fn key(&self) -> &'static str;

    /// Human-readable label shown in the UI.
    fn label(&self) -> &'static str;

    /// Try to load importable data from the user's home directory.
    /// Returns `Ok(data)` with the preview, or an error if the source is not found / unreadable.
    fn load(&self, home_dir: &Path) -> Result<ImportData>;
}

/// Unified preview payload sent to the frontend, regardless of the source.
#[derive(Debug, Clone, Serialize)]
pub struct ImportData {
    /// Which source produced this data (matches `ImportSource::key`).
    pub source_key: String,
    /// Human label for the UI header.
    pub source_label: String,
    /// Importable workspace / profile groups.
    pub profiles: Vec<ImportProfile>,
    /// Repository paths that were referenced but are not valid Git working trees.
    pub skipped_paths: Vec<String>,
    /// Standalone recent repos that don't belong to any profile / workspace.
    pub recent_repos: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ImportProfile {
    /// Opaque reference back to the source entry (workspace id, group key, etc.).
    pub source_ref: String,
    /// Suggested profile name.
    pub name: String,
    /// Best-guess Git host.
    pub host: GitHost,
    /// Non-empty only for self-hosted instances.
    pub host_domain: String,
    /// Inferred author name from repo configs.
    pub author_name: String,
    /// Inferred author email from repo configs.
    pub author_email: String,
    /// Valid repository paths belonging to this profile / workspace.
    pub repo_paths: Vec<String>,
    /// Integration providers with their connection info (provider, base_url, username).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub integrations: Vec<(IntegrationProvider, String, String)>,
    /// Path to SSH private key.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub ssh_private_key_path: String,
    /// Path to SSH public key.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub ssh_public_key_path: String,
    /// Whether to use SSH agent.
    #[serde(default)]
    pub use_ssh_agent: bool,
}
