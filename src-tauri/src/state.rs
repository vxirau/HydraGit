use crate::git::{self, GitIdentity};
use crate::models::{PersistedState, RecentRepo, RepoTab};
use crate::paths;
use crate::ssh;
use crate::storage::{ConfigDatabase, LoadedState};
use anyhow::{Result, anyhow};
use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

pub(crate) struct AppState {
    store: Mutex<Store>,
    repo_locks: Mutex<HashMap<String, Arc<Mutex<()>>>>,
    /// Folders the system asked us to open before the window was listening.
    pending_repositories: Mutex<Vec<String>>,
}

impl AppState {
    pub(crate) fn new() -> Self {
        Self {
            store: Mutex::new(Store::load()),
            repo_locks: Mutex::default(),
            pending_repositories: Mutex::default(),
        }
    }

    pub(crate) fn lock(&self) -> MutexGuard<'_, Store> {
        lock_unpoisoned(&self.store)
    }

    /// Applies a change and persists it, returning the new state for the UI.
    pub(crate) fn update(
        &self,
        change: impl FnOnce(&mut Store) -> Result<()>,
    ) -> Result<PersistedState> {
        let mut store = self.lock();
        store.transaction(change)?;
        Ok(store.persisted.clone())
    }

    /// Serializes changes to one repository. Git fails on `index.lock` instead of
    /// waiting when two commands touch the index at once.
    pub(crate) fn repo_lock(&self, repo_path: &str) -> Arc<Mutex<()>> {
        lock_unpoisoned(&self.repo_locks)
            .entry(repo_path.to_owned())
            .or_default()
            .clone()
    }

    pub(crate) fn queue_repositories(&self, paths: Vec<String>) {
        lock_unpoisoned(&self.pending_repositories).extend(paths);
    }

    pub(crate) fn take_queued_repositories(&self) -> Vec<String> {
        std::mem::take(&mut *lock_unpoisoned(&self.pending_repositories))
    }
}

/// A panic in one command must not disable every later one. Store changes are
/// rolled back on failure, so the data behind the lock stays consistent.
pub(crate) fn lock_unpoisoned<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

pub(crate) struct Store {
    pub(crate) persisted: PersistedState,
    database: Option<ConfigDatabase>,
    startup_notice: Option<String>,
}

const MAX_RECENT_REPOS: usize = 24;

impl Store {
    fn load() -> Self {
        let Some(config_dir) = paths::config_dir() else {
            return Self::in_memory("HydraGit could not find a place to store its settings.");
        };
        let mut store = Self::load_from(ConfigDatabase::new(&config_dir));
        store.persisted.next_id = store
            .persisted
            .next_id
            .max(ssh::first_unused_profile_id(&config_dir));
        store
    }

    fn load_from(database: ConfigDatabase) -> Self {
        match database.load() {
            Ok(LoadedState { mut state, notice }) => {
                if !state.preferences.remember_tabs {
                    for profile in &mut state.profiles {
                        profile.tabs.clear();
                        profile.active_tab_id = None;
                    }
                }
                Self {
                    persisted: state,
                    database: Some(database),
                    startup_notice: notice,
                }
            }
            // Saving over settings we could not read would erase them, so this
            // session stays in memory.
            Err(error) => Self::in_memory(&format!(
                "HydraGit could not read its settings, so changes will not be saved in this session. {error:#}"
            )),
        }
    }

    fn in_memory(notice: &str) -> Self {
        Self {
            persisted: PersistedState::default(),
            database: None,
            startup_notice: Some(notice.to_owned()),
        }
    }

    pub(crate) fn take_startup_notice(&mut self) -> Option<String> {
        self.startup_notice.take()
    }

    /// Runs `change` and saves the result. If either fails, the in-memory state
    /// goes back to what is on disk.
    pub(crate) fn transaction<T>(
        &mut self,
        change: impl FnOnce(&mut Self) -> Result<T>,
    ) -> Result<T> {
        let before = self.persisted.clone();
        let result = change(self).and_then(|value| {
            if let Some(database) = &self.database {
                database.save(&self.persisted)?;
            }
            Ok(value)
        });
        if result.is_err() {
            self.persisted = before;
        }
        result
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

    pub(crate) fn profile_mut(&mut self, profile_id: &str) -> Result<&mut crate::models::Profile> {
        let index = self.profile_index(profile_id)?;
        Ok(&mut self.persisted.profiles[index])
    }

    /// Opens the repository containing `path`, or focuses its existing tab.
    pub(crate) fn add_repo_tab(&mut self, profile_id: &str, path: &str) -> Result<()> {
        let repo_path = git::utils::find_repo_root(path)?;
        let profile_idx = self.profile_index(profile_id)?;
        let existing = self.persisted.profiles[profile_idx]
            .tabs
            .iter()
            .find(|tab| normalize_repo_path(&tab.path) == repo_path)
            .map(|tab| tab.id.clone());

        let tab_id = match existing {
            Some(tab_id) => tab_id,
            None => {
                let tab = RepoTab {
                    id: self.persisted.alloc_id("tab"),
                    name: repo_name_from_path(&repo_path),
                    path: repo_path.clone(),
                };
                let tab_id = tab.id.clone();
                self.persisted.profiles[profile_idx].tabs.push(tab);
                tab_id
            }
        };

        self.persisted.profiles[profile_idx].active_tab_id = Some(tab_id);
        self.persisted.active_profile_id = Some(profile_id.to_owned());
        self.touch_recent_repo(&repo_path);
        Ok(())
    }

    pub(crate) fn close_repo_tab(&mut self, profile_id: &str, tab_id: &str) -> Result<()> {
        let profile = self.profile_mut(profile_id)?;
        let Some(index) = profile.tabs.iter().position(|tab| tab.id == tab_id) else {
            return Ok(());
        };
        profile.tabs.remove(index);
        if profile.active_tab_id.as_deref() == Some(tab_id) {
            // Move to the neighbour, not back to the first tab.
            profile.active_tab_id = profile
                .tabs
                .get(index)
                .or_else(|| profile.tabs.last())
                .map(|tab| tab.id.clone());
        }
        Ok(())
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
    let trimmed = path.trim();
    let without_slash = trimmed.trim_end_matches(['/', std::path::MAIN_SEPARATOR]);
    if without_slash.is_empty() {
        return trimmed.to_owned();
    }
    without_slash.to_owned()
}

fn repo_name_from_path(path: &str) -> String {
    Path::new(path)
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.is_empty())
        .unwrap_or(path)
        .to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::Profile;
    use crate::test_support::TempDir;

    fn profile(id: &str, tabs: &[&str]) -> Profile {
        let mut profile = Profile::new(id.to_owned(), id.to_owned());
        profile.tabs = tabs
            .iter()
            .map(|tab| RepoTab {
                id: (*tab).to_owned(),
                name: (*tab).to_owned(),
                path: format!("/repos/{tab}"),
            })
            .collect();
        profile
    }

    fn store(root: &TempDir) -> Store {
        Store::load_from(ConfigDatabase::new(root.path()))
    }

    #[test]
    fn unreadable_settings_are_never_overwritten() {
        let root = TempDir::new("unreadable");
        // A directory in place of the database cannot be opened or recovered.
        std::fs::create_dir(root.path().join("state.db")).unwrap();
        let mut store = store(&root);
        assert!(store.take_startup_notice().is_some());
        store
            .transaction(|store| {
                store.persisted.profiles.push(profile("p", &[]));
                Ok(())
            })
            .unwrap();
        assert!(root.path().join("state.db").is_dir());
    }

    #[test]
    fn a_failed_change_is_rolled_back() {
        let root = TempDir::new("rollback");
        let mut store = store(&root);
        let result: Result<()> = store.transaction(|store| {
            store.persisted.profiles.push(profile("p", &[]));
            Err(anyhow!("nope"))
        });
        assert!(result.is_err());
        assert!(store.persisted.profiles.is_empty());
    }

    #[test]
    fn closing_the_active_tab_activates_its_neighbour() {
        let root = TempDir::new("close-tab");
        let mut store = store(&root);
        let mut p = profile("p", &["a", "b", "c"]);
        p.active_tab_id = Some("b".to_owned());
        store.persisted.profiles.push(p);

        store.close_repo_tab("p", "b").unwrap();
        assert_eq!(store.persisted.profiles[0].active_tab_id.as_deref(), Some("c"));
        store.close_repo_tab("p", "c").unwrap();
        assert_eq!(store.persisted.profiles[0].active_tab_id.as_deref(), Some("a"));
        store.close_repo_tab("p", "a").unwrap();
        assert_eq!(store.persisted.profiles[0].active_tab_id, None);
    }

    #[test]
    fn remember_tabs_off_starts_without_tabs() {
        let root = TempDir::new("remember-tabs");
        let mut first = store(&root);
        first
            .transaction(|store| {
                store.persisted.preferences.remember_tabs = false;
                store.persisted.profiles.push(profile("p", &["a"]));
                Ok(())
            })
            .unwrap();
        assert!(store(&root).persisted.profiles[0].tabs.is_empty());
    }

    #[test]
    fn opening_a_subfolder_opens_its_repository_once() {
        let root = TempDir::new("open-subfolder");
        let repo = root.path().join("repo");
        git2::Repository::init(&repo).unwrap();
        std::fs::create_dir(repo.join("nested")).unwrap();
        let mut store = store(&root);
        store.persisted.profiles.push(profile("p", &[]));

        store.add_repo_tab("p", repo.join("nested").to_str().unwrap()).unwrap();
        store.add_repo_tab("p", repo.to_str().unwrap()).unwrap();
        assert_eq!(store.persisted.profiles[0].tabs.len(), 1);
        assert_eq!(store.persisted.profiles[0].tabs[0].name, "repo");
    }
}
