use crate::models::{
    GitHost, IntegrationProvider, PersistedState, Profile, ProviderIntegration,
    default_integrations,
};
use crate::state::{AppState, Store, normalize_repo_path};
use crate::{APP_AUTHOR, APP_ORG};
use anyhow::Result;
use directories::ProjectDirs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;

use super::source::{self, ImportSource};
use super::{gitkraken, gitnuro, lithiumgit, sourcegit};

#[derive(Debug, Clone, serde::Serialize)]
pub struct ImportResult {
    pub state: PersistedState,
    pub source_key: String,
    pub imported_profiles: usize,
    pub imported_tabs: usize,
    pub skipped_paths: Vec<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ImportRequest {
    pub source_key: String,
    pub profiles: Vec<ImportSelection>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct BatchImportRequest {
    pub imports: Vec<ImportRequest>,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct BatchImportResult {
    pub state: PersistedState,
    pub imported_profiles: usize,
    pub imported_tabs: usize,
    pub skipped_paths: Vec<String>,
    pub results: Vec<ImportResultSummary>,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct ImportResultSummary {
    pub source_key: String,
    pub imported_profiles: usize,
    pub imported_tabs: usize,
    pub skipped_paths: Vec<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ImportSelection {
    pub source_ref: String,
    pub selected: bool,
    pub name: String,
    pub host: GitHost,
    pub host_domain: String,
    pub author_name: String,
    pub author_email: String,
    pub repos: Vec<ImportRepoSelection>,
    /// Integration providers with their connection info
    #[serde(default)]
    pub integrations: Vec<(IntegrationProvider, String, String)>,
    /// SSH private key path
    #[serde(default)]
    pub ssh_private_key_path: String,
    /// SSH public key path
    #[serde(default)]
    pub ssh_public_key_path: String,
    /// Whether to use SSH agent
    #[serde(default)]
    pub use_ssh_agent: bool,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ImportRepoSelection {
    pub path: String,
    pub selected: bool,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct ImportSourceInfo {
    pub key: String,
    pub label: String,
}

fn import_sources() -> Vec<Box<dyn ImportSource>> {
    vec![
        Box::new(gitkraken::GitKrakenSource),
        Box::new(sourcegit::SourceGitSource),
        Box::new(gitnuro::GitnuroSource),
        Box::new(lithiumgit::LithiumGitSource),
    ]
}

fn find_import_source(key: &str) -> Option<Box<dyn ImportSource>> {
    import_sources()
        .into_iter()
        .find(|source| source.key() == key)
}

pub fn list_import_sources() -> Vec<ImportSourceInfo> {
    import_sources()
        .iter()
        .map(|source| ImportSourceInfo {
            key: source.key().to_owned(),
            label: source.label().to_owned(),
        })
        .collect()
}

pub async fn preview_import(source_key: String) -> Result<source::ImportData, String> {
    let home_dir = std::env::var_os("HOME")
        .map(PathBuf::from)
        .ok_or_else(|| "Unable to determine the current home directory".to_owned())?;

    let source = find_import_source(&source_key)
        .ok_or_else(|| format!("Unknown import source: {source_key}"))?;

    let import_data = source.load(&home_dir).map_err(|error| error.to_string())?;

    if import_data.profiles.is_empty() {
        return Err(format!(
            "No importable workspaces were found for {} on this machine",
            source.label()
        ));
    }

    Ok(import_data)
}

pub async fn apply_imports(
    state: State<'_, AppState>,
    input: BatchImportRequest,
) -> Result<BatchImportResult, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    let mut first_imported_profile_id = None;
    let mut imported_profiles = 0usize;
    let mut imported_tabs = 0usize;
    let mut skipped_paths = Vec::new();
    let mut results = Vec::new();

    for request in input.imports {
        let result = apply_single_import(&mut store, request, &mut first_imported_profile_id)
            .map_err(|error| error.to_string())?;
        imported_profiles += result.imported_profiles;
        imported_tabs += result.imported_tabs;
        skipped_paths.extend(result.skipped_paths.iter().cloned());

        if result.imported_profiles > 0
            || result.imported_tabs > 0
            || !result.skipped_paths.is_empty()
        {
            results.push(ImportResultSummary {
                source_key: result.source_key,
                imported_profiles: result.imported_profiles,
                imported_tabs: result.imported_tabs,
                skipped_paths: result.skipped_paths,
            });
        }
    }

    if let Some(first_profile_id) = first_imported_profile_id {
        store.persisted.active_profile_id = Some(first_profile_id);
    }

    store.save().map_err(|error| error.to_string())?;

    Ok(BatchImportResult {
        state: store.persisted.clone(),
        imported_profiles,
        imported_tabs,
        skipped_paths,
        results,
    })
}

fn apply_single_import(
    store: &mut Store,
    input: ImportRequest,
    first_imported_profile_id: &mut Option<String>,
) -> Result<ImportResult> {
    use crate::git::utils::validate_repo;

    let import_snapshot = input.clone();
    let source_key = input.source_key.clone();
    let mut imported_profiles = 0usize;
    let mut imported_tabs = 0usize;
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
            if validate_repo(&repo_path).is_ok() {
                validated_repo_paths.push(repo_path);
            } else {
                skipped_paths.push(repo_path);
            }
        }

        if validated_repo_paths.is_empty() {
            continue;
        }

        // Build integrations list from imported data
        let mut integrations = default_integrations();
        for (provider, base_url, username) in &imported.integrations {
            upsert_integration(
                &mut integrations,
                ProviderIntegration {
                    provider: *provider,
                    connected: !username.is_empty(),
                    base_url: base_url.clone(),
                    account_label: username.clone(),
                    username: username.clone(),
                    access_token: String::new(), // Tokens not imported for security
                },
            );
        }

        let profile = Profile {
            id: store.persisted.alloc_id("profile"),
            name: imported.name.trim().to_owned(),
            profile_avatar_path: String::new(),
            host: imported.host,
            host_domain: imported.host_domain.trim().to_owned(),
            author_name: imported.author_name.trim().to_owned(),
            author_email: imported.author_email.trim().to_owned(),
            use_ssh_agent: imported.use_ssh_agent,
            ssh_private_key_path: imported.ssh_private_key_path.clone(),
            ssh_public_key_path: imported.ssh_public_key_path.clone(),
            use_git_credential_manager: false,
            ssh_command: String::new(),
            integrations,
            source: Some(format!("{source_key}_import")),
            source_ref: Some(imported.source_ref.clone()),
            tabs: Vec::new(),
            active_tab_id: None,
        };
        store.persisted.profiles.push(profile);
        let profile_idx = store.persisted.profiles.len() - 1;

        if first_imported_profile_id.is_none() {
            *first_imported_profile_id = Some(store.persisted.profiles[profile_idx].id.clone());
        }

        imported_profiles += 1;

        for repo_path in validated_repo_paths {
            if store.add_repo_tab_to_profile_idx(profile_idx, &repo_path) {
                imported_tabs += 1;
            }
        }
    }

    archive_import_snapshot(&source_key, &import_snapshot, &skipped_paths)?;

    Ok(ImportResult {
        state: store.persisted.clone(),
        source_key,
        imported_profiles,
        imported_tabs,
        skipped_paths,
    })
}

fn archive_import_snapshot(
    source_key: &str,
    request: &ImportRequest,
    skipped_paths: &[String],
) -> Result<()> {
    let Some(project_dirs) = ProjectDirs::from("com", APP_ORG, APP_AUTHOR) else {
        return Ok(());
    };

    let imports_dir = project_dirs.config_dir().join("imports").join(source_key);
    std::fs::create_dir_all(&imports_dir)?;

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let archive_path = imports_dir.join(format!("import-{timestamp}.json"));

    let payload = serde_json::json!({
        "source": source_key,
        "mode": "one_time_snapshot",
        "imported_at_unix": timestamp,
        "profiles": request.profiles,
        "skipped_paths": skipped_paths,
    });

    std::fs::write(&archive_path, serde_json::to_string_pretty(&payload)?)?;
    Ok(())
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
        use crate::models::ALL_INTEGRATION_PROVIDERS;
        ALL_INTEGRATION_PROVIDERS
            .iter()
            .position(|provider| provider == &integration.provider)
            .unwrap_or(usize::MAX)
    });
}
