use crate::git::utils::validate_repo;
use crate::imports::source::{ImportData, ImportProfile, ImportSource};
use crate::models::GitHost;
use anyhow::{Context, Result};
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

const SOURCE_KEY: &str = "gitkraken";

pub struct GitKrakenSource;

impl ImportSource for GitKrakenSource {
    fn key(&self) -> &'static str {
        SOURCE_KEY
    }

    fn label(&self) -> &'static str {
        "GitKraken"
    }

    fn load(&self, home_dir: &Path) -> Result<ImportData> {
        load_import_data(home_dir)
    }
}

// ---------------------------------------------------------------------------
// Internal data types for parsing GitKraken's JSON files
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
struct LocalWorkspacesFile {
    workspaces: HashMap<String, LocalWorkspace>,
}

#[derive(Debug, Deserialize)]
struct LocalWorkspace {
    #[serde(default, rename = "profileId")]
    profile_id: Option<String>,
    #[serde(default)]
    name: String,
    #[serde(default)]
    repositories: Vec<LocalWorkspaceRepo>,
}

#[derive(Debug, Deserialize)]
struct LocalWorkspaceRepo {
    #[serde(rename = "localPath")]
    local_path: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
struct RepoMappingEntry {
    #[serde(default)]
    paths: Vec<String>,
    #[serde(default, rename = "hostName")]
    host_name: String,
    #[serde(default, rename = "hostingServiceType")]
    hosting_service_type: String,
}

#[derive(Debug, Clone)]
struct RepoHostInfo {
    host: GitHost,
    domain: String,
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

fn load_import_data(home_dir: &Path) -> Result<ImportData> {
    let workspace_path = home_dir.join(".gk").join("localWorkspaces.json");
    let cloud_path = home_dir.join(".gk").join("cloudWorkspaces.json");
    let mapping_path = home_dir.join(".gk").join("repoMapping.json");

    // Load local workspaces
    let local_workspaces = load_workspaces(&workspace_path)?;
    // Load cloud workspaces (may be empty)
    let cloud_workspaces = if cloud_path.exists() {
        load_workspaces(&cloud_path).unwrap_or_default()
    } else {
        HashMap::new()
    };

    // Collect all repo paths that are already in workspaces (to avoid duplicates)
    let mut workspace_repo_paths: HashSet<String> = HashSet::new();
    for workspace in local_workspaces.values().chain(cloud_workspaces.values()) {
        for repo in &workspace.repositories {
            let normalized = normalize_path(&repo.local_path);
            if !normalized.is_empty() {
                workspace_repo_paths.insert(normalized);
            }
        }
    }

    // Load repo mapping for host inference AND standalone repos
    let (path_index, standalone_repos) = load_repo_mapping(&mapping_path, &workspace_repo_paths)?;

    let mut skipped_paths = Vec::new();
    let mut recent_repos: Vec<String> = Vec::new();
    let mut recent_seen: HashSet<String> = HashSet::new();
    let mut profiles = Vec::new();

    // Group workspaces by profileId
    let mut workspaces_by_profile: HashMap<String, Vec<(String, LocalWorkspace)>> = HashMap::new();
    for (ws_key, workspace) in local_workspaces.into_iter().chain(cloud_workspaces.into_iter()) {
        let profile_id = workspace.profile_id.clone().unwrap_or_else(|| "default".to_string());
        workspaces_by_profile
            .entry(profile_id)
            .or_default()
            .push((ws_key, workspace));
    }

    // Create profiles from profile groups
    for (profile_id, workspaces) in workspaces_by_profile {
        let mut all_repo_paths = Vec::new();
        let mut profile_name_parts = Vec::new();

        for (_workspace_key, workspace) in workspaces {
            let mut workspace_seen = HashSet::new();

            for repo in workspace.repositories {
                let normalized = normalize_path(&repo.local_path);
                if normalized.is_empty() || !workspace_seen.insert(normalized.clone()) {
                    continue;
                }

                if validate_repo(&normalized).is_ok() {
                    if recent_seen.insert(normalized.clone()) {
                        recent_repos.push(normalized.clone());
                    }
                    all_repo_paths.push(normalized);
                } else {
                    skipped_paths.push(normalized);
                }
            }

            let workspace_name = workspace.name.trim();
            if !workspace_name.is_empty() && !profile_name_parts.contains(&workspace_name.to_string()) {
                profile_name_parts.push(workspace_name.to_string());
            }
        }

        if all_repo_paths.is_empty() {
            continue;
        }

        // Build profile name from workspace names or use default
        let profile_name = if profile_name_parts.is_empty() {
            "Imported Profile".to_owned()
        } else {
            profile_name_parts.join(" / ")
        };

        let (host, host_domain) = infer_host(&all_repo_paths, &path_index);

        profiles.push(ImportProfile {
            source_ref: profile_id.clone(),
            name: profile_name,
            host,
            host_domain,
            author_name: infer_git_config_value(&all_repo_paths, "user.name"),
            author_email: infer_git_config_value(&all_repo_paths, "user.email"),
            repo_paths: all_repo_paths,
        });
    }

    // Add standalone repos from repoMapping that aren't in any workspace
    for repo_path in standalone_repos {
        if recent_seen.insert(repo_path.clone()) {
            if validate_repo(&repo_path).is_ok() {
                recent_repos.push(repo_path);
            } else {
                skipped_paths.push(repo_path);
            }
        }
    }

    Ok(ImportData {
        source_key: SOURCE_KEY.to_owned(),
        source_label: "GitKraken".to_owned(),
        profiles,
        recent_repos,
        skipped_paths,
    })
}

// ---------------------------------------------------------------------------
// Helpers (unchanged logic from the original implementation)
// ---------------------------------------------------------------------------

fn load_workspaces(path: &Path) -> Result<HashMap<String, LocalWorkspace>> {
    let raw = fs::read_to_string(path)
        .with_context(|| format!("Unable to read {}", path.display()))?;
    let file: LocalWorkspacesFile = serde_json::from_str(&raw)
        .with_context(|| format!("Unable to parse {}", path.display()))?;
    Ok(file.workspaces)
}

fn load_repo_mapping(
    mapping_path: &Path,
    workspace_repos: &HashSet<String>,
) -> Result<(HashMap<String, RepoHostInfo>, Vec<String>)> {
    if !mapping_path.exists() {
        return Ok((HashMap::new(), Vec::new()));
    }

    let raw = fs::read_to_string(mapping_path)
        .with_context(|| format!("Unable to read {}", mapping_path.display()))?;
    let mappings: HashMap<String, RepoMappingEntry> = serde_json::from_str(&raw)
        .with_context(|| format!("Unable to parse {}", mapping_path.display()))?;

    let mut path_index = HashMap::new();
    let mut standalone_repos = Vec::new();

    for (_, entry) in mappings {
        let info = to_repo_host_info(&entry);
        for path in entry.paths {
            let normalized = normalize_path(&path);
            if normalized.is_empty() {
                continue;
            }
            path_index.entry(normalized.clone()).or_insert_with(|| info.clone());

            // If this repo is NOT in any workspace, add to standalone list
            if !workspace_repos.contains(&normalized) && !standalone_repos.contains(&normalized) {
                standalone_repos.push(normalized);
            }
        }
    }

    Ok((path_index, standalone_repos))
}

fn infer_host(
    repo_paths: &[String],
    path_index: &HashMap<String, RepoHostInfo>,
) -> (GitHost, String) {
    let mut counts: HashMap<(GitHost, String), usize> = HashMap::new();

    for repo_path in repo_paths {
        let Some(info) = path_index.get(repo_path) else {
            continue;
        };

        *counts.entry((info.host, info.domain.clone())).or_insert(0) += 1;
    }

    counts
        .into_iter()
        .max_by_key(|(_, count)| *count)
        .map(|((host, domain), _)| (host, domain))
        .unwrap_or((GitHost::GenericGit, String::new()))
}

fn infer_git_config_value(repo_paths: &[String], key: &str) -> String {
    let mut counts: HashMap<String, usize> = HashMap::new();

    for repo_path in repo_paths {
        let Ok(Some(value)) = crate::git::utils::read_repo_config_value(repo_path, key) else {
            continue;
        };
        let trimmed = value.trim();
        if trimmed.is_empty() {
            continue;
        }
        *counts.entry(trimmed.to_owned()).or_insert(0) += 1;
    }

    counts
        .into_iter()
        .max_by_key(|(_, count)| *count)
        .map(|(value, _)| value)
        .unwrap_or_default()
}

fn to_repo_host_info(entry: &RepoMappingEntry) -> RepoHostInfo {
    let domain = entry.host_name.trim().to_owned();
    let service = entry.hosting_service_type.trim();

    let host = match service {
        "github" => GitHost::GitHub,
        "gitlab" => GitHost::GitLab,
        "gitlabSelfHosted" => GitHost::SelfHostedGitLab,
        _ if domain.eq_ignore_ascii_case("github.com") => GitHost::GitHub,
        _ if domain.eq_ignore_ascii_case("gitlab.com") => GitHost::GitLab,
        _ => GitHost::GenericGit,
    };

    let resolved_domain =
        if domain.eq_ignore_ascii_case("github.com") || domain.eq_ignore_ascii_case("gitlab.com") {
            String::new()
        } else {
            domain
        };

    RepoHostInfo {
        host,
        domain: resolved_domain,
    }
}

fn normalize_path(path: &str) -> String {
    if path == "/" {
        return path.to_owned();
    }

    path.trim().trim_end_matches('/').to_owned()
}
