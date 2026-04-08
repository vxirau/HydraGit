use crate::git::{self, GitIdentity, SnapshotOptions};
use crate::models::{PersistedState, RecentRepo, RepoTab};
use crate::ssh;
use crate::storage;
use crate::{APP_AUTHOR, APP_ORG};
use anyhow::{anyhow, Result};
use directories::ProjectDirs;
use std::path::Path;
use std::sync::Mutex;

pub(crate) struct AppState {
    pub(crate) store: Mutex<Store>,
}

impl AppState {
    pub(crate) fn new() -> Self {
        Self {
            store: Mutex::new(Store::load()),
        }
    }
}

pub(crate) struct Store {
    pub(crate) persisted: PersistedState,
    pub(crate) database: Option<storage::ConfigDatabase>,
}

const MAX_RECENT_REPOS: usize = 24;

impl Store {
    pub(crate) fn load() -> Self {
        let database = ProjectDirs::from("com", APP_ORG, APP_AUTHOR)
            .map(|dirs| storage::ConfigDatabase::new(dirs.config_dir()));
        let persisted = database
            .as_ref()
            .and_then(|database| database.load_state().ok())
            .unwrap_or_default();

        Self {
            persisted,
            database,
        }
    }

    pub(crate) fn save(&self) -> Result<()> {
        let Some(database) = &self.database else {
            return Ok(());
        };

        database.save_state(&self.persisted)
    }

    pub(crate) fn profile_index(&self, profile_id: &str) -> Result<usize> {
        self.persisted
            .profiles
            .iter()
            .position(|profile| profile.id == profile_id)
            .ok_or_else(|| anyhow!("Profile {profile_id} was not found"))
    }

    pub(crate) fn identity_for_profile(&self, profile_id: &str) -> Result<GitIdentity> {
        let profile = self
            .persisted
            .profiles
            .iter()
            .find(|profile| profile.id == profile_id)
            .ok_or_else(|| anyhow!("Profile {profile_id} was not found"))?;

        Ok(GitIdentity {
            author_name: profile.author_name.clone(),
            author_email: profile.author_email.clone(),
            ssh_command: ssh::effective_ssh_command(profile),
        })
    }

    pub(crate) fn snapshot_options(&self) -> SnapshotOptions {
        SnapshotOptions {
            commit_limit: self.persisted.preferences.graph_commit_limit,
        }
    }

    pub(crate) fn add_repo_tab(&mut self, profile_id: &str, repo_path: &str) -> Result<RepoTab> {
        git::utils::validate_repo(repo_path)?;
        let profile_idx = self.profile_index(profile_id)?;
        if let Some(existing) = self.persisted.profiles[profile_idx]
            .tabs
            .iter()
            .find(|tab| tab.path == repo_path)
            .cloned()
        {
            self.persisted.profiles[profile_idx].active_tab_id = Some(existing.id.clone());
            self.touch_recent_repo(repo_path);
            return Ok(existing);
        }

        let tab_id = self.persisted.alloc_id("tab");
        let profile = &mut self.persisted.profiles[profile_idx];

        let tab = RepoTab {
            id: tab_id,
            name: repo_name_from_path(repo_path),
            path: repo_path.to_owned(),
        };

        profile.active_tab_id = Some(tab.id.clone());
        profile.tabs.push(tab.clone());
        self.persisted.active_profile_id = Some(profile_id.to_owned());
        self.touch_recent_repo(repo_path);
        self.save()?;
        Ok(tab)
    }

    pub(crate) fn add_repo_tab_to_profile_idx(
        &mut self,
        profile_idx: usize,
        repo_path: &str,
    ) -> bool {
        let normalized_repo_path = normalize_repo_path(repo_path);
        if self.persisted.profiles[profile_idx]
            .tabs
            .iter()
            .any(|tab| normalize_repo_path(&tab.path) == normalized_repo_path)
        {
            self.touch_recent_repo(repo_path);
            return false;
        }

        let tab = RepoTab {
            id: self.persisted.alloc_id("tab"),
            name: repo_name_from_path(repo_path),
            path: repo_path.to_owned(),
        };

        let profile = &mut self.persisted.profiles[profile_idx];
        if profile.active_tab_id.is_none() {
            profile.active_tab_id = Some(tab.id.clone());
        }
        profile.tabs.push(tab);
        self.touch_recent_repo(repo_path);
        true
    }

    pub(crate) fn reorder_repo_tab(
        &mut self,
        profile_id: &str,
        dragged_tab_id: &str,
        target_tab_id: Option<&str>,
        place_after: bool,
    ) -> Result<()> {
        let profile_idx = self.profile_index(profile_id)?;
        let profile = &mut self.persisted.profiles[profile_idx];

        let Some(from_index) = profile.tabs.iter().position(|tab| tab.id == dragged_tab_id) else {
            return Err(anyhow!("Tab {dragged_tab_id} was not found"));
        };

        let tab = profile.tabs.remove(from_index);

        let insert_index = match target_tab_id {
            Some(target_id) => {
                let Some(target_index) = profile.tabs.iter().position(|tab| tab.id == target_id)
                else {
                    profile.tabs.insert(from_index.min(profile.tabs.len()), tab);
                    return Err(anyhow!("Tab {target_id} was not found"));
                };
                if place_after {
                    target_index + 1
                } else {
                    target_index
                }
            }
            None => profile.tabs.len(),
        };

        profile
            .tabs
            .insert(insert_index.min(profile.tabs.len()), tab);
        Ok(())
    }

    fn touch_recent_repo(&mut self, repo_path: &str) {
        let recent = RecentRepo {
            name: repo_name_from_path(repo_path),
            path: repo_path.to_owned(),
        };

        self.persisted
            .recent_repos
            .retain(|existing| existing.path != recent.path);
        self.persisted.recent_repos.insert(0, recent);
        self.persisted.recent_repos.truncate(MAX_RECENT_REPOS);
    }
}

pub(crate) fn normalize_repo_path(path: &str) -> String {
    if path == "/" {
        return path.to_owned();
    }

    path.trim().trim_end_matches('/').to_owned()
}

fn repo_name_from_path(path: &str) -> String {
    Path::new(path)
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.is_empty())
        .unwrap_or(path)
        .to_owned()
}
