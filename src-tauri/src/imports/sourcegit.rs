use crate::git::utils::validate_repo;
use crate::imports::source::{ImportData, ImportProfile, ImportSource};
use crate::models::GitHost;
use anyhow::{Context, Result};
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

const SOURCE_KEY: &str = "sourcegit";

pub struct SourceGitSource;

impl ImportSource for SourceGitSource {
    fn key(&self) -> &'static str {
        SOURCE_KEY
    }

    fn label(&self) -> &'static str {
        "SourceGit"
    }

    fn load(&self, home_dir: &Path) -> Result<ImportData> {
        load_import_data(home_dir)
    }
}

// ---------------------------------------------------------------------------
// SourceGit stores a JSON preference file.
// macOS:   ~/.sourcegit/preference.json
// Linux:   ~/.sourcegit/preference.json
// Windows: %APPDATA%/SourceGit/preference.json
//
// Key fields we care about:
//   - Repositories: array of { Path, Name?, GroupId? }
//   - RepositoryNodes / Groups for grouping repos
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct SourceGitPreference {
    #[serde(default)]
    repositories: Vec<SourceGitRepo>,
    #[serde(default)]
    repository_nodes: Vec<SourceGitNode>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct SourceGitRepo {
    #[serde(default, rename = "FullPath")]
    full_path: Option<String>,
    #[serde(default, rename = "Path")]
    path: Option<String>,
    #[serde(default)]
    group_id: Option<String>,
}

/// SourceGit uses a tree of "nodes" for grouping. Nodes with `IsRepository = true`
/// represent repos; others are folders / groups.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct SourceGitNode {
    #[serde(default)]
    id: Option<String>,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    is_repository: bool,
    #[serde(default)]
    parent_id: Option<String>,
    #[serde(default)]
    path: Option<String>,
}

fn load_import_data(home_dir: &Path) -> Result<ImportData> {
    let pref_path = preference_path(home_dir);
    let raw = fs::read_to_string(&pref_path).with_context(|| {
        format!(
            "Unable to read SourceGit preferences from {}",
            pref_path.display()
        )
    })?;

    let prefs: SourceGitPreference = serde_json::from_str(&raw)
        .with_context(|| format!("Unable to parse {}", pref_path.display()))?;

    // Build group name lookup from repository_nodes
    let group_names = build_group_names(&prefs.repository_nodes);

    // Collect repos, grouping by their group_id (or node parent_id)
    let mut groups: HashMap<String, Vec<String>> = HashMap::new();
    let mut seen = HashSet::new();
    let mut skipped_paths = Vec::new();
    let mut recent_repos = Vec::new();

    // First try the newer RepositoryNodes approach
    for node in &prefs.repository_nodes {
        if !node.is_repository {
            continue;
        }
        let path = match &node.path {
            Some(p) if !p.trim().is_empty() => normalize_path(p),
            _ => continue,
        };
        if !seen.insert(path.clone()) {
            continue;
        }
        if validate_repo(&path).is_ok() {
            recent_repos.push(path.clone());
            let group_key = node
                .parent_id
                .clone()
                .unwrap_or_else(|| "__ungrouped__".to_owned());
            groups.entry(group_key).or_default().push(path);
        } else {
            skipped_paths.push(path);
        }
    }

    // Fall back to legacy Repositories array if nodes were empty
    if groups.is_empty() {
        for repo in &prefs.repositories {
            let path = repo
                .full_path
                .as_deref()
                .or(repo.path.as_deref())
                .map(|p| normalize_path(p))
                .unwrap_or_default();
            let normalized = normalize_path(&path);
            if normalized.is_empty() || !seen.insert(normalized.clone()) {
                continue;
            }
            if validate_repo(&normalized).is_ok() {
                recent_repos.push(normalized.clone());
                let group_key = repo
                    .group_id
                    .clone()
                    .unwrap_or_else(|| "__ungrouped__".to_owned());
                groups.entry(group_key).or_default().push(normalized);
            } else {
                skipped_paths.push(path);
            }
        }
    }

    // Convert groups into ImportProfile entries
    let mut profiles = Vec::new();
    for (group_key, repo_paths) in groups {
        if repo_paths.is_empty() {
            continue;
        }

        let name = group_names
            .get(&group_key)
            .cloned()
            .unwrap_or_else(|| "SourceGit Repos".to_owned());

        let host = infer_host_from_repos(&repo_paths);

        profiles.push(ImportProfile {
            source_ref: group_key,
            name,
            host: host.0,
            host_domain: host.1,
            author_name: infer_git_config_value(&repo_paths, "user.name"),
            author_email: infer_git_config_value(&repo_paths, "user.email"),
            repo_paths,
            integrations: Vec::new(),
            ssh_private_key_path: String::new(),
            ssh_public_key_path: String::new(),
            use_ssh_agent: false,
        });
    }

    // Sort profiles by name for stable ordering
    profiles.sort_by(|a, b| a.name.cmp(&b.name));

    Ok(ImportData {
        source_key: SOURCE_KEY.to_owned(),
        source_label: "SourceGit".to_owned(),
        profiles,
        recent_repos,
        skipped_paths,
    })
}

fn preference_path(home_dir: &Path) -> std::path::PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Some(appdata) = std::env::var_os("APPDATA") {
            return std::path::PathBuf::from(appdata)
                .join("SourceGit")
                .join("preference.json");
        }
    }
    home_dir.join(".sourcegit").join("preference.json")
}

fn build_group_names(nodes: &[SourceGitNode]) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for node in nodes {
        if node.is_repository {
            continue;
        }
        if let (Some(id), Some(name)) = (&node.id, &node.name) {
            let trimmed = name.trim();
            if !trimmed.is_empty() {
                map.insert(id.clone(), trimmed.to_owned());
            }
        }
    }
    map
}

fn infer_host_from_repos(repo_paths: &[String]) -> (GitHost, String) {
    let mut counts: HashMap<(GitHost, String), usize> = HashMap::new();

    for path in repo_paths {
        if let Ok(Some(url)) = crate::git::utils::read_repo_config_value(path, "remote.origin.url")
        {
            let (host, domain) = parse_remote_url_host(&url);
            *counts.entry((host, domain)).or_insert(0) += 1;
        }
    }

    counts
        .into_iter()
        .max_by_key(|(_, count)| *count)
        .map(|((host, domain), _)| (host, domain))
        .unwrap_or((GitHost::GenericGit, String::new()))
}

fn parse_remote_url_host(url: &str) -> (GitHost, String) {
    let lower = url.to_lowercase();
    if lower.contains("github.com") {
        (GitHost::GitHub, String::new())
    } else if lower.contains("gitlab.com") {
        (GitHost::GitLab, String::new())
    } else {
        // Try to extract domain from SSH or HTTPS URL
        let domain = extract_domain(url);
        (GitHost::GenericGit, domain)
    }
}

fn extract_domain(url: &str) -> String {
    // Handle ssh://user@host/... or user@host:...
    let url = url.trim();
    if let Some(rest) = url.strip_prefix("ssh://") {
        if let Some(at_pos) = rest.find('@') {
            let after_at = &rest[at_pos + 1..];
            return after_at
                .split(&['/', ':'][..])
                .next()
                .unwrap_or("")
                .to_owned();
        }
    }
    if let Some(at_pos) = url.find('@') {
        let after_at = &url[at_pos + 1..];
        return after_at
            .split(&['/', ':'][..])
            .next()
            .unwrap_or("")
            .to_owned();
    }
    // Handle https://host/...
    if let Some(rest) = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"))
    {
        return rest.split('/').next().unwrap_or("").to_owned();
    }
    String::new()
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

fn normalize_path(path: &str) -> String {
    if path == "/" {
        return path.to_owned();
    }
    path.trim().trim_end_matches('/').to_owned()
}
