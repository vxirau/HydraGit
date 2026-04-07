mod git;
mod gitkraken;
mod model;

use crate::git::{ConflictFile, ConflictSide, GitIdentity, RepoSnapshot, SnapshotOptions};
use crate::model::{
    AppPreferences, CreateProfileInput, DisconnectIntegrationInput, IntegrationProvider,
    PersistedState, Profile, ProviderIntegration, RecentRepo, RepoTab, UpdateIntegrationInput,
    UpdatePreferencesInput, UpdateProfileInput, UpdateProfileSshInput,
};
use anyhow::{anyhow, Result};
use directories::ProjectDirs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use tauri::image::Image;
use tauri::menu::{AboutMetadata, Menu, PredefinedMenuItem, Submenu};
use tauri::State;

const APP_ORG: &str = "Project K";
const APP_AUTHOR: &str = "HydraGit";

struct AppState {
    store: Mutex<Store>,
}

struct Store {
    persisted: PersistedState,
    storage_path: Option<PathBuf>,
}

#[derive(Debug, Clone, serde::Serialize)]
struct GitKrakenImportResult {
    state: PersistedState,
    imported_profiles: usize,
    imported_tabs: usize,
    skipped_paths: Vec<String>,
}

#[derive(Debug, Clone, serde::Deserialize)]
struct GitKrakenImportRequest {
    profiles: Vec<GitKrakenImportSelection>,
}

#[derive(Debug, Clone, serde::Deserialize)]
struct GitKrakenImportSelection {
    source_ref: String,
    selected: bool,
    name: String,
    host: model::GitHost,
    host_domain: String,
    author_name: String,
    author_email: String,
    repos: Vec<GitKrakenImportRepoSelection>,
}

#[derive(Debug, Clone, serde::Deserialize)]
struct GitKrakenImportRepoSelection {
    path: String,
    selected: bool,
}

const MAX_RECENT_REPOS: usize = 24;
const ALL_INTEGRATION_PROVIDERS: [IntegrationProvider; 10] = [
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

impl Store {
    fn load() -> Self {
        let storage_path = ProjectDirs::from("com", APP_ORG, APP_AUTHOR)
            .map(|dirs| dirs.config_dir().join("state.json"));

        let persisted = storage_path
            .as_ref()
            .and_then(|path| std::fs::read_to_string(path).ok())
            .and_then(|raw| serde_json::from_str::<PersistedState>(&raw).ok())
            .unwrap_or_default();

        Self {
            persisted,
            storage_path,
        }
    }

    fn save(&self) -> Result<()> {
        let Some(storage_path) = &self.storage_path else {
            return Ok(());
        };

        let Some(parent) = storage_path.parent() else {
            return Ok(());
        };

        std::fs::create_dir_all(parent)?;
        std::fs::write(storage_path, serde_json::to_string_pretty(&self.persisted)?)?;
        Ok(())
    }

    fn profile_index(&self, profile_id: &str) -> Result<usize> {
        self.persisted
            .profiles
            .iter()
            .position(|profile| profile.id == profile_id)
            .ok_or_else(|| anyhow!("Profile {profile_id} was not found"))
    }

    fn identity_for_profile(&self, profile_id: &str) -> Result<GitIdentity> {
        let profile = self
            .persisted
            .profiles
            .iter()
            .find(|profile| profile.id == profile_id)
            .ok_or_else(|| anyhow!("Profile {profile_id} was not found"))?;

        Ok(GitIdentity {
            author_name: profile.author_name.clone(),
            author_email: profile.author_email.clone(),
            ssh_command: effective_ssh_command(profile),
        })
    }

    fn snapshot_options(&self) -> SnapshotOptions {
        SnapshotOptions {
            commit_limit: self.persisted.preferences.graph_commit_limit,
        }
    }

    fn imported_profile_index(&self, source: &str, source_ref: &str) -> Option<usize> {
        self.persisted.profiles.iter().position(|profile| {
            profile.source.as_deref() == Some(source)
                && profile.source_ref.as_deref() == Some(source_ref)
        })
    }

    fn add_repo_tab(&mut self, profile_id: &str, repo_path: &str) -> Result<RepoTab> {
        git::validate_repo(repo_path)?;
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

    fn add_repo_tab_to_profile_idx(&mut self, profile_idx: usize, repo_path: &str) -> bool {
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
}

#[tauri::command]
async fn get_state(state: State<'_, AppState>) -> Result<PersistedState, String> {
    let store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
async fn update_preferences(
    state: State<'_, AppState>,
    input: UpdatePreferencesInput,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    let default_branch_name = input.default_branch_name.trim();
    if default_branch_name.is_empty() {
        return Err("Default branch name is required".to_owned());
    }

    store.persisted.preferences = AppPreferences {
        auto_fetch_interval_minutes: input.auto_fetch_interval_minutes.min(60),
        auto_prune: input.auto_prune,
        default_branch_name: default_branch_name.to_owned(),
        graph_commit_limit: input.graph_commit_limit.clamp(50, 5000),
        lazy_load_graph: input.lazy_load_graph,
        remember_tabs: input.remember_tabs,
    };

    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
async fn create_profile(
    state: State<'_, AppState>,
    input: CreateProfileInput,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    if input.name.trim().is_empty() {
        return Err("Profile name is required".to_owned());
    }

    let profile = Profile {
        id: store.persisted.alloc_id("profile"),
        name: input.name.trim().to_owned(),
        host: input.host,
        host_domain: input.host_domain.trim().to_owned(),
        author_name: input.author_name.trim().to_owned(),
        author_email: input.author_email.trim().to_owned(),
        use_ssh_agent: false,
        ssh_private_key_path: String::new(),
        ssh_public_key_path: String::new(),
        use_git_credential_manager: false,
        ssh_command: input.ssh_command.trim().to_owned(),
        integrations: default_integrations(),
        source: None,
        source_ref: None,
        tabs: Vec::new(),
        active_tab_id: None,
    };

    store.persisted.active_profile_id = Some(profile.id.clone());
    store.persisted.profiles.push(profile);
    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
async fn update_profile(
    state: State<'_, AppState>,
    input: UpdateProfileInput,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    if input.name.trim().is_empty() {
        return Err("Profile name is required".to_owned());
    }

    let profile_idx = store
        .profile_index(&input.profile_id)
        .map_err(|error| error.to_string())?;
    let profile = &mut store.persisted.profiles[profile_idx];
    profile.name = input.name.trim().to_owned();
    profile.host = input.host;
    profile.host_domain = input.host_domain.trim().to_owned();
    profile.author_name = input.author_name.trim().to_owned();
    profile.author_email = input.author_email.trim().to_owned();
    profile.ssh_command = input.ssh_command.trim().to_owned();

    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
async fn update_profile_ssh(
    state: State<'_, AppState>,
    input: UpdateProfileSshInput,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    let profile_idx = store
        .profile_index(&input.profile_id)
        .map_err(|error| error.to_string())?;
    let profile = &mut store.persisted.profiles[profile_idx];
    profile.use_ssh_agent = input.use_ssh_agent;
    profile.ssh_private_key_path = input.ssh_private_key_path.trim().to_owned();
    profile.ssh_public_key_path = input.ssh_public_key_path.trim().to_owned();
    profile.use_git_credential_manager = input.use_git_credential_manager;
    profile.ssh_command = String::new();

    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
async fn update_integration(
    state: State<'_, AppState>,
    input: UpdateIntegrationInput,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    let profile_idx = store
        .profile_index(&input.profile_id)
        .map_err(|error| error.to_string())?;
    let profile = &mut store.persisted.profiles[profile_idx];
    upsert_integration(
        &mut profile.integrations,
        ProviderIntegration {
            provider: input.provider,
            connected: true,
            base_url: input.base_url.trim().to_owned(),
            account_label: input.account_label.trim().to_owned(),
            username: input.username.trim().to_owned(),
            access_token: input.access_token.trim().to_owned(),
        },
    );

    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
async fn disconnect_integration(
    state: State<'_, AppState>,
    input: DisconnectIntegrationInput,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    let profile_idx = store
        .profile_index(&input.profile_id)
        .map_err(|error| error.to_string())?;
    let profile = &mut store.persisted.profiles[profile_idx];
    upsert_integration(
        &mut profile.integrations,
        ProviderIntegration {
            provider: input.provider,
            connected: false,
            base_url: String::new(),
            account_label: String::new(),
            username: String::new(),
            access_token: String::new(),
        },
    );

    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
async fn generate_profile_ssh_key(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<PersistedState, String> {
    let (profile_name, key_comment) = {
        let store = state
            .store
            .lock()
            .map_err(|_| "State lock poisoned".to_owned())?;
        let profile_idx = store
            .profile_index(&profile_id)
            .map_err(|error| error.to_string())?;
        let profile = &store.persisted.profiles[profile_idx];
        (
            profile.name.clone(),
            if profile.author_email.trim().is_empty() {
                profile.name.clone()
            } else {
                profile.author_email.clone()
            },
        )
    };

    let home_dir = std::env::var_os("HOME")
        .map(PathBuf::from)
        .ok_or_else(|| "Unable to determine the current home directory".to_owned())?;
    let ssh_dir = home_dir.join(".ssh");
    std::fs::create_dir_all(&ssh_dir).map_err(|error| error.to_string())?;

    let slug = profile_name
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() {
                ch.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect::<String>()
        .trim_matches('-')
        .to_owned();
    let key_base = if slug.is_empty() {
        format!("hydragit-{profile_id}")
    } else {
        format!("hydragit-{slug}-{profile_id}")
    };
    let private_key_path = ssh_dir.join(format!("{key_base}.ed25519"));
    let public_key_path = ssh_dir.join(format!("{key_base}.ed25519.pub"));

    if private_key_path.exists() || public_key_path.exists() {
        return Err(format!(
            "SSH key already exists for this profile at {}",
            private_key_path.display()
        ));
    }

    let private_key_arg = private_key_path.clone();
    let key_comment_arg = key_comment.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut command = Command::new("ssh-keygen");
        command
            .arg("-t")
            .arg("ed25519")
            .arg("-C")
            .arg(key_comment_arg)
            .arg("-f")
            .arg(private_key_arg)
            .arg("-N")
            .arg("");
        let output = command
            .output()
            .map_err(|error| anyhow!("Failed to execute ssh-keygen: {error}"))?;
        if output.status.success() {
            Ok(())
        } else {
            Err(anyhow!(
                "{}",
                String::from_utf8_lossy(&output.stderr).trim().to_owned()
            ))
        }
    })
    .await
    .map_err(|error| error.to_string())?
    .map_err(|error| error.to_string())?;

    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    let profile_idx = store
        .profile_index(&profile_id)
        .map_err(|error| error.to_string())?;
    let profile = &mut store.persisted.profiles[profile_idx];
    profile.use_ssh_agent = false;
    profile.ssh_private_key_path = private_key_path.to_string_lossy().to_string();
    profile.ssh_public_key_path = public_key_path.to_string_lossy().to_string();
    profile.ssh_command = String::new();
    store.save().map_err(|error| error.to_string())?;

    Ok(store.persisted.clone())
}

#[tauri::command]
async fn select_profile(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    store
        .profile_index(&profile_id)
        .map_err(|error| error.to_string())?;
    store.persisted.active_profile_id = Some(profile_id);
    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
async fn delete_profile(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    let profile_idx = store
        .profile_index(&profile_id)
        .map_err(|error| error.to_string())?;
    let was_active = store.persisted.active_profile_id.as_deref() == Some(profile_id.as_str());

    store.persisted.profiles.remove(profile_idx);
    if was_active {
        store.persisted.active_profile_id =
            store.persisted.profiles.first().map(|profile| profile.id.clone());
    }

    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
async fn open_repo(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    store
        .add_repo_tab(&profile_id, &repo_path)
        .map_err(|error| error.to_string())?;
    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
async fn preview_gitkraken_import() -> Result<gitkraken::GitKrakenImportData, String> {
    let home_dir = std::env::var_os("HOME")
        .map(PathBuf::from)
        .ok_or_else(|| "Unable to determine the current home directory".to_owned())?;

    let import_data = gitkraken::load_import_data(&home_dir).map_err(|error| error.to_string())?;

    if import_data.profiles.is_empty() {
        return Err("No importable GitKraken workspaces were found on this machine".to_owned());
    }

    Ok(import_data)
}

#[tauri::command]
async fn apply_gitkraken_import(
    state: State<'_, AppState>,
    input: GitKrakenImportRequest,
) -> Result<GitKrakenImportResult, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    let mut imported_profiles = 0usize;
    let mut imported_tabs = 0usize;
    let mut first_imported_profile_id = None;
    let mut skipped_paths = Vec::new();

    for imported in input
        .profiles
        .into_iter()
        .filter(|profile| profile.selected)
    {
        let selected_repo_paths = imported
            .repos
            .into_iter()
            .filter(|repo| repo.selected)
            .map(|repo| normalize_repo_path(&repo.path))
            .filter(|path| !path.is_empty())
            .collect::<Vec<_>>();

        if selected_repo_paths.is_empty() {
            continue;
        }

        let mut validated_repo_paths = Vec::new();
        for repo_path in selected_repo_paths {
            if git::validate_repo(&repo_path).is_ok() {
                validated_repo_paths.push(repo_path);
            } else {
                skipped_paths.push(repo_path);
            }
        }

        if validated_repo_paths.is_empty() {
            continue;
        }

        let profile_idx = if let Some(existing_idx) =
            store.imported_profile_index(gitkraken::import_source_kind(), &imported.source_ref)
        {
            let profile = &mut store.persisted.profiles[existing_idx];
            profile.name = imported.name.trim().to_owned();
            profile.host = imported.host;
            profile.host_domain = imported.host_domain.trim().to_owned();
            if !imported.author_name.trim().is_empty() {
                profile.author_name = imported.author_name.trim().to_owned();
            }
            if !imported.author_email.trim().is_empty() {
                profile.author_email = imported.author_email.trim().to_owned();
            }
            existing_idx
        } else {
            let profile = Profile {
                id: store.persisted.alloc_id("profile"),
                name: imported.name.trim().to_owned(),
                host: imported.host,
                host_domain: imported.host_domain.trim().to_owned(),
                author_name: imported.author_name.trim().to_owned(),
                author_email: imported.author_email.trim().to_owned(),
                use_ssh_agent: false,
                ssh_private_key_path: String::new(),
                ssh_public_key_path: String::new(),
                use_git_credential_manager: false,
                ssh_command: String::new(),
                integrations: default_integrations(),
                source: Some(gitkraken::import_source_kind().to_owned()),
                source_ref: Some(imported.source_ref.clone()),
                tabs: Vec::new(),
                active_tab_id: None,
            };
            store.persisted.profiles.push(profile);
            store.persisted.profiles.len() - 1
        };

        let profile_id = store.persisted.profiles[profile_idx].id.clone();
        if first_imported_profile_id.is_none() {
            first_imported_profile_id = Some(profile_id);
        }

        imported_profiles += 1;

        for repo_path in validated_repo_paths {
            if store.add_repo_tab_to_profile_idx(profile_idx, &repo_path) {
                imported_tabs += 1;
            }
        }
    }

    if first_imported_profile_id.is_some() {
        store.persisted.active_profile_id = first_imported_profile_id;
    }

    store.save().map_err(|error| error.to_string())?;

    Ok(GitKrakenImportResult {
        state: store.persisted.clone(),
        imported_profiles,
        imported_tabs,
        skipped_paths,
    })
}

#[tauri::command]
async fn clone_repo(
    state: State<'_, AppState>,
    profile_id: String,
    url: String,
    destination_parent: String,
    folder_name: String,
) -> Result<PersistedState, String> {
    let identity = {
        let store = state
            .store
            .lock()
            .map_err(|_| "State lock poisoned".to_owned())?;
        store
            .identity_for_profile(&profile_id)
            .map_err(|error| error.to_string())?
    };

    let destination = Path::new(&destination_parent).join(folder_name.trim());
    let destination_string = destination.to_string_lossy().to_string();
    tauri::async_runtime::spawn_blocking(move || {
        git::clone_repo(&url, &destination_string, &identity)
    })
    .await
    .map_err(|error| error.to_string())?
    .map_err(|error| error.to_string())?;

    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    store
        .add_repo_tab(&profile_id, &destination.to_string_lossy())
        .map_err(|error| error.to_string())?;
    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
async fn init_repo(
    state: State<'_, AppState>,
    profile_id: String,
    destination_parent: String,
    folder_name: String,
) -> Result<PersistedState, String> {
    let (identity, default_branch_name) = {
        let store = state
            .store
            .lock()
            .map_err(|_| "State lock poisoned".to_owned())?;
        (
            store
                .identity_for_profile(&profile_id)
                .map_err(|error| error.to_string())?,
            store.persisted.preferences.default_branch_name.clone(),
        )
    };

    let destination = Path::new(&destination_parent).join(folder_name.trim());
    let destination_string = destination.to_string_lossy().to_string();
    tauri::async_runtime::spawn_blocking(move || {
        git::init_repo(&destination_string, &identity, &default_branch_name)
    })
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())?;

    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    store
        .add_repo_tab(&profile_id, &destination.to_string_lossy())
        .map_err(|error| error.to_string())?;
    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
async fn select_tab(
    state: State<'_, AppState>,
    profile_id: String,
    tab_id: String,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    let profile_idx = store
        .profile_index(&profile_id)
        .map_err(|error| error.to_string())?;
    let profile = &mut store.persisted.profiles[profile_idx];
    if !profile.tabs.iter().any(|tab| tab.id == tab_id) {
        return Err(format!("Tab {tab_id} was not found"));
    }
    profile.active_tab_id = Some(tab_id);
    store.persisted.active_profile_id = Some(profile_id);
    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
async fn close_tab(
    state: State<'_, AppState>,
    profile_id: String,
    tab_id: String,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    let profile_idx = store
        .profile_index(&profile_id)
        .map_err(|error| error.to_string())?;
    let profile = &mut store.persisted.profiles[profile_idx];
    profile.tabs.retain(|tab| tab.id != tab_id);
    if profile.active_tab_id.as_deref() == Some(&tab_id) {
        profile.active_tab_id = profile.tabs.first().map(|tab| tab.id.clone());
    }
    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
async fn load_repo_snapshot(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
) -> Result<RepoSnapshot, String> {
    let _ = profile_id;
    let snapshot_options = {
        let store = state
            .store
            .lock()
            .map_err(|_| "State lock poisoned".to_owned())?;
        store.snapshot_options()
    };
    tauri::async_runtime::spawn_blocking(move || git::load_snapshot(&repo_path, snapshot_options))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn resolve_conflict_side(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    file_path: String,
    side: String,
) -> Result<RepoSnapshot, String> {
    let side = match side.as_str() {
        "ours" => ConflictSide::Ours,
        "theirs" => ConflictSide::Theirs,
        _ => return Err(format!("Unknown conflict side {side}")),
    };

    run_repo_action(state, profile_id, repo_path, move |identity, repo_path, preferences| {
        git::resolve_conflict_side(
            &repo_path,
            &identity,
            &file_path,
            side,
            SnapshotOptions {
                commit_limit: preferences.graph_commit_limit,
            },
        )
    })
    .await
}

#[tauri::command]
async fn fetch_repo(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, |identity, repo_path, preferences| {
        git::fetch(
            &repo_path,
            &identity,
            SnapshotOptions {
                commit_limit: preferences.graph_commit_limit,
            },
            preferences.auto_prune,
        )
    })
    .await
}

#[tauri::command]
async fn push_repo(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, |identity, repo_path, preferences| {
        git::push(
            &repo_path,
            &identity,
            SnapshotOptions {
                commit_limit: preferences.graph_commit_limit,
            },
        )
    })
    .await
}

#[tauri::command]
async fn stage_all_changes(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, |identity, repo_path, preferences| {
        git::stage_all(
            &repo_path,
            &identity,
            SnapshotOptions {
                commit_limit: preferences.graph_commit_limit,
            },
        )
    })
    .await
}

#[tauri::command]
async fn stage_file_change(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    file_path: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, move |identity, repo_path, preferences| {
        git::stage_file(
            &repo_path,
            &identity,
            &file_path,
            SnapshotOptions {
                commit_limit: preferences.graph_commit_limit,
            },
        )
    })
    .await
}

#[tauri::command]
async fn unstage_file_change(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    file_path: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, move |identity, repo_path, preferences| {
        git::unstage_file(
            &repo_path,
            &identity,
            &file_path,
            SnapshotOptions {
                commit_limit: preferences.graph_commit_limit,
            },
        )
    })
    .await
}

#[tauri::command]
async fn checkout_branch(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    branch_name: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, move |identity, repo_path, preferences| {
        git::checkout_branch(
            &repo_path,
            &identity,
            &branch_name,
            SnapshotOptions {
                commit_limit: preferences.graph_commit_limit,
            },
        )
    })
    .await
}

#[tauri::command]
async fn create_branch(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    branch_name: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, move |identity, repo_path, preferences| {
        git::create_branch(
            &repo_path,
            &identity,
            &branch_name,
            SnapshotOptions {
                commit_limit: preferences.graph_commit_limit,
            },
        )
    })
    .await
}

#[tauri::command]
async fn commit_changes(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    summary: String,
    description: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, move |identity, repo_path, preferences| {
        git::commit(
            &repo_path,
            &identity,
            &summary,
            &description,
            SnapshotOptions {
                commit_limit: preferences.graph_commit_limit,
            },
        )
    })
    .await
}

#[tauri::command]
async fn load_conflict_file(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    file_path: String,
) -> Result<ConflictFile, String> {
    let _ = state;
    let _ = profile_id;
    tauri::async_runtime::spawn_blocking(move || git::load_conflict_file(&repo_path, &file_path))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn save_conflict_resolution(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    file_path: String,
    resolved_content: String,
    stage_after: bool,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, move |identity, repo_path, preferences| {
        git::save_conflict_resolution(
            &repo_path,
            &identity,
            &file_path,
            &resolved_content,
            stage_after,
            SnapshotOptions {
                commit_limit: preferences.graph_commit_limit,
            },
        )
    })
    .await
}

async fn run_repo_action<F>(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    operation: F,
) -> Result<RepoSnapshot, String>
where
    F: FnOnce(GitIdentity, String, AppPreferences) -> Result<RepoSnapshot> + Send + 'static,
{
    let (identity, preferences) = {
        let store = state
            .store
            .lock()
            .map_err(|_| "State lock poisoned".to_owned())?;
        (
            store
                .identity_for_profile(&profile_id)
                .map_err(|error| error.to_string())?,
            store.persisted.preferences.clone(),
        )
    };

    tauri::async_runtime::spawn_blocking(move || operation(identity, repo_path, preferences))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

fn repo_name_from_path(path: &str) -> String {
    Path::new(path)
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.is_empty())
        .unwrap_or(path)
        .to_owned()
}

fn normalize_repo_path(path: &str) -> String {
    if path == "/" {
        return path.to_owned();
    }

    path.trim().trim_end_matches('/').to_owned()
}

fn default_integrations() -> Vec<ProviderIntegration> {
    ALL_INTEGRATION_PROVIDERS
        .into_iter()
        .map(|provider| ProviderIntegration {
            provider,
            connected: false,
            base_url: String::new(),
            account_label: String::new(),
            username: String::new(),
            access_token: String::new(),
        })
        .collect()
}

fn upsert_integration(integrations: &mut Vec<ProviderIntegration>, next: ProviderIntegration) {
    if let Some(existing) = integrations
        .iter_mut()
        .find(|integration| integration.provider == next.provider)
    {
        *existing = next;
        return;
    }

    integrations.push(next);
    integrations.sort_by_key(|integration| {
        ALL_INTEGRATION_PROVIDERS
            .iter()
            .position(|provider| provider == &integration.provider)
            .unwrap_or(usize::MAX)
    });
}

fn effective_ssh_command(profile: &Profile) -> String {
    if !profile.ssh_command.trim().is_empty() {
        return profile.ssh_command.trim().to_owned();
    }

    if profile.use_ssh_agent {
        return "ssh".to_owned();
    }

    if profile.ssh_private_key_path.trim().is_empty() {
        return String::new();
    }

    format!(
        "ssh -i {} -o IdentitiesOnly=yes",
        shell_quote(profile.ssh_private_key_path.trim())
    )
}

fn shell_quote(value: &str) -> String {
    if value.is_empty() {
        return "''".to_owned();
    }

    if !value.contains([' ', '\'', '"', '\\', '$', '(', ')', '&', ';', '|', '<', '>']) {
        return value.to_owned();
    }

    format!("'{}'", value.replace('\'', r"'\''"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .menu(|handle| {
            let icon = Image::from_bytes(include_bytes!("../icons/icon.png")).ok();

            let about_metadata = AboutMetadata {
                name: Some("HydraGit".into()),
                version: Some("0.1.0".into()),
                short_version: Some("0.1".into()),
                copyright: Some("\u{00a9} 2026 Project K. All rights reserved.".into()),
                credits: Some("Made by Victor Xirau".into()),
                icon,
                ..Default::default()
            };

            let app_menu = Submenu::with_items(
                handle,
                "HydraGit",
                true,
                &[
                    &PredefinedMenuItem::about(handle, Some("About HydraGit"), Some(about_metadata))?,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::services(handle, None)?,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::hide(handle, None)?,
                    &PredefinedMenuItem::hide_others(handle, None)?,
                    &PredefinedMenuItem::show_all(handle, None)?,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::quit(handle, None)?,
                ],
            )?;

            let file_menu = Submenu::with_items(
                handle,
                "File",
                true,
                &[
                    &PredefinedMenuItem::close_window(handle, None)?,
                ],
            )?;

            let edit_menu = Submenu::with_items(
                handle,
                "Edit",
                true,
                &[
                    &PredefinedMenuItem::undo(handle, None)?,
                    &PredefinedMenuItem::redo(handle, None)?,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::cut(handle, None)?,
                    &PredefinedMenuItem::copy(handle, None)?,
                    &PredefinedMenuItem::paste(handle, None)?,
                    &PredefinedMenuItem::select_all(handle, None)?,
                ],
            )?;

            let view_menu = Submenu::with_items(
                handle,
                "View",
                true,
                &[
                    &PredefinedMenuItem::fullscreen(handle, None)?,
                ],
            )?;

            let window_menu = Submenu::with_items(
                handle,
                "Window",
                true,
                &[
                    &PredefinedMenuItem::minimize(handle, None)?,
                    &PredefinedMenuItem::maximize(handle, None)?,
                ],
            )?;

            let help_menu = Submenu::with_items(
                handle,
                "Help",
                true,
                &[
                    &PredefinedMenuItem::about(handle, Some("About HydraGit"), None)?,
                ],
            )?;

            Menu::with_items(handle, &[
                &app_menu,
                &file_menu,
                &edit_menu,
                &view_menu,
                &window_menu,
                &help_menu,
            ])
        })
        .manage(AppState {
            store: Mutex::new(Store::load()),
        })
        .invoke_handler(tauri::generate_handler![
            get_state,
            update_preferences,
            create_profile,
            update_profile,
            update_profile_ssh,
            update_integration,
            disconnect_integration,
            generate_profile_ssh_key,
            select_profile,
            delete_profile,
            open_repo,
            preview_gitkraken_import,
            apply_gitkraken_import,
            clone_repo,
            init_repo,
            select_tab,
            close_tab,
            load_repo_snapshot,
            fetch_repo,
            push_repo,
            stage_all_changes,
            stage_file_change,
            unstage_file_change,
            checkout_branch,
            create_branch,
            commit_changes,
            load_conflict_file,
            save_conflict_resolution,
            resolve_conflict_side
        ])
        .run(tauri::generate_context!())
        .expect("error while running HydraGit");
}
