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
    #[serde(default = "default_pull_strategy")]
    pub pull_strategy: PullStrategy,
    #[serde(default = "default_auto_stash")]
    pub auto_stash: bool,
    #[serde(default = "default_confirm_discard")]
    pub confirm_discard: bool,
    #[serde(default = "default_date_format")]
    pub date_format: DateFormat,
    #[serde(default = "default_diff_tab_width")]
    pub diff_tab_width: u8,
    #[serde(default = "default_left_sidebar_width")]
    pub left_sidebar_width: u32,
    #[serde(default = "default_right_sidebar_width")]
    pub right_sidebar_width: u32,
}

/// How `git pull` reconciles diverged branches.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PullStrategy {
    Merge,
    Rebase,
    FfOnly,
}

impl PullStrategy {
    /// The git flag this strategy maps to.
    pub fn as_git_flag(self) -> &'static str {
        match self {
            PullStrategy::Merge => "--no-rebase",
            PullStrategy::Rebase => "--rebase",
            PullStrategy::FfOnly => "--ff-only",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum DateFormat {
    Relative,
    Absolute,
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
            pull_strategy: default_pull_strategy(),
            auto_stash: default_auto_stash(),
            confirm_discard: default_confirm_discard(),
            date_format: default_date_format(),
            diff_tab_width: default_diff_tab_width(),
            left_sidebar_width: default_left_sidebar_width(),
            right_sidebar_width: default_right_sidebar_width(),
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
    #[serde(default = "default_pull_strategy")]
    pub pull_strategy: PullStrategy,
    #[serde(default = "default_auto_stash")]
    pub auto_stash: bool,
    #[serde(default = "default_confirm_discard")]
    pub confirm_discard: bool,
    #[serde(default = "default_date_format")]
    pub date_format: DateFormat,
    #[serde(default = "default_diff_tab_width")]
    pub diff_tab_width: u8,
    #[serde(default = "default_left_sidebar_width")]
    pub left_sidebar_width: u32,
    #[serde(default = "default_right_sidebar_width")]
    pub right_sidebar_width: u32,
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

/// Merge keeps the previous hardcoded `--no-rebase` behavior for existing users.
pub fn default_pull_strategy() -> PullStrategy {
    PullStrategy::Merge
}

pub fn default_auto_stash() -> bool {
    false
}

pub fn default_confirm_discard() -> bool {
    true
}

pub fn default_date_format() -> DateFormat {
    DateFormat::Relative
}

pub fn default_diff_tab_width() -> u8 {
    4
}

/// Sidebar widths in px. Bounds are enforced in `update_preferences` and mirrored
/// by the drag handles in the UI.
pub const MIN_SIDEBAR_WIDTH: u32 = 200;
pub const MAX_SIDEBAR_WIDTH: u32 = 640;

pub fn default_left_sidebar_width() -> u32 {
    288
}

pub fn default_right_sidebar_width() -> u32 {
    380
}
