use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PersistedState {
    #[serde(default = "default_next_id")]
    pub next_id: u64,
    #[serde(default)]
    pub active_profile_id: Option<String>,
    #[serde(default)]
    pub profiles: Vec<super::Profile>,
    #[serde(default)]
    pub recent_repos: Vec<super::RecentRepo>,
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

pub fn default_next_id() -> u64 {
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

pub fn default_auto_fetch_interval_minutes() -> u32 {
    0
}

pub fn default_auto_prune() -> bool {
    true
}

pub fn default_default_branch_name() -> String {
    "main".to_owned()
}

pub fn default_graph_commit_limit() -> usize {
    250
}

pub fn default_lazy_load_graph() -> bool {
    true
}

pub fn default_remember_tabs() -> bool {
    true
}
