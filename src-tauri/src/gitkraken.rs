use crate::git;
use crate::model::GitHost;
use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

const GITKRAKEN_SOURCE: &str = "gitkraken_workspace";

#[derive(Debug, Clone, Serialize)]
pub struct GitKrakenImportData {
    pub profiles: Vec<GitKrakenWorkspaceImport>,
    pub recent_repos: Vec<String>,
    pub skipped_paths: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct GitKrakenWorkspaceImport {
    pub source_ref: String,
    pub name: String,
    pub host: GitHost,
    pub host_domain: String,
    pub author_name: String,
    pub author_email: String,
    pub repo_paths: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct LocalWorkspacesFile {
    workspaces: HashMap<String, LocalWorkspace>,
}

#[derive(Debug, Deserialize)]
struct LocalWorkspace {
    #[serde(default, rename = "localId")]
    local_id: Option<String>,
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

pub fn import_source_kind() -> &'static str {
    GITKRAKEN_SOURCE
}

pub fn load_import_data(home_dir: &Path) -> Result<GitKrakenImportData> {
    let workspace_path = home_dir.join(".gk").join("localWorkspaces.json");
    let mapping_path = home_dir.join(".gk").join("repoMapping.json");

    let workspace_raw = fs::read_to_string(&workspace_path).with_context(|| {
        format!(
            "Unable to read GitKraken workspaces from {}",
            workspace_path.display()
        )
    })?;

    let workspaces: LocalWorkspacesFile = serde_json::from_str(&workspace_raw)
        .with_context(|| format!("Unable to parse {}", workspace_path.display()))?;

    let path_index = load_repo_path_index(&mapping_path)?;
    let mut skipped_paths = Vec::new();
    let mut recent_repos = Vec::new();
    let mut recent_seen = HashSet::new();
    let mut profiles = Vec::new();

    for (workspace_key, workspace) in workspaces.workspaces {
        let mut repo_paths = Vec::new();
        let mut workspace_seen = HashSet::new();

        for repo in workspace.repositories {
            let normalized = normalize_path(&repo.local_path);
            if normalized.is_empty() || !workspace_seen.insert(normalized.clone()) {
                continue;
            }

            if git::validate_repo(&normalized).is_ok() {
                if recent_seen.insert(normalized.clone()) {
                    recent_repos.push(normalized.clone());
                }
                repo_paths.push(normalized);
            } else {
                skipped_paths.push(normalized);
            }
        }

        if repo_paths.is_empty() {
            continue;
        }

        let (host, host_domain) = infer_host(&repo_paths, &path_index);
        let workspace_name = workspace.name.trim();

        profiles.push(GitKrakenWorkspaceImport {
            source_ref: workspace
                .local_id
                .filter(|value| !value.trim().is_empty())
                .unwrap_or(workspace_key),
            name: if workspace_name.is_empty() {
                "Imported Workspace".to_owned()
            } else {
                workspace_name.to_owned()
            },
            host,
            host_domain,
            author_name: infer_git_config_value(&repo_paths, "user.name"),
            author_email: infer_git_config_value(&repo_paths, "user.email"),
            repo_paths,
        });
    }

    Ok(GitKrakenImportData {
        profiles,
        recent_repos,
        skipped_paths,
    })
}

fn load_repo_path_index(mapping_path: &Path) -> Result<HashMap<String, RepoHostInfo>> {
    if !mapping_path.exists() {
        return Ok(HashMap::new());
    }

    let raw = fs::read_to_string(mapping_path)
        .with_context(|| format!("Unable to read {}", mapping_path.display()))?;
    let mappings: HashMap<String, RepoMappingEntry> = serde_json::from_str(&raw)
        .with_context(|| format!("Unable to parse {}", mapping_path.display()))?;
    let mut path_index = HashMap::new();

    for (_, entry) in mappings {
        let info = to_repo_host_info(&entry);
        for path in entry.paths {
            let normalized = normalize_path(&path);
            if normalized.is_empty() {
                continue;
            }
            path_index.entry(normalized).or_insert_with(|| info.clone());
        }
    }

    Ok(path_index)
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
        let Ok(Some(value)) = git::read_repo_config_value(repo_path, key) else {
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
