use crate::git::utils::validate_repo;
use crate::imports::source::{ImportData, ImportProfile, ImportSource};
use crate::models::GitHost;
use anyhow::{Context, Result};
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

const SOURCE_KEY: &str = "lithiumgit";

pub struct LithiumGitSource;

impl ImportSource for LithiumGitSource {
    fn key(&self) -> &'static str {
        SOURCE_KEY
    }

    fn label(&self) -> &'static str {
        "LithiumGit"
    }

    fn load(&self, home_dir: &Path) -> Result<ImportData> {
        load_import_data(home_dir)
    }
}

// ---------------------------------------------------------------------------
// LithiumGit (Electron / TypeScript) uses electron-store which writes JSON:
//   macOS:    ~/Library/Application Support/LithiumGit/config.json
//   Linux:    ~/.config/LithiumGit/config.json
//   Windows:  %APPDATA%/LithiumGit/config.json
//
// The JSON contains:
//   - recentRepositories: string[]  (list of repo paths)
//   - repositories: [{ path, name? }]
//
// LithiumGit has no profile/workspace concept — just a flat list of repos.
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LithiumGitConfig {
    #[serde(default)]
    recent_repositories: Vec<String>,
    #[serde(default)]
    repositories: Vec<LithiumGitRepo>,
    #[serde(default)]
    repo_paths: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LithiumGitRepo {
    #[serde(default)]
    path: String,
}

fn load_import_data(home_dir: &Path) -> Result<ImportData> {
    let config_path = config_file_path(home_dir);
    let raw = fs::read_to_string(&config_path).with_context(|| {
        format!(
            "Unable to read LithiumGit config from {}",
            config_path.display()
        )
    })?;

    let config: LithiumGitConfig = serde_json::from_str(&raw)
        .with_context(|| format!("Unable to parse {}", config_path.display()))?;

    let mut seen = HashSet::new();
    let mut repo_paths = Vec::new();
    let mut skipped_paths = Vec::new();

    // Collect from all possible fields
    let all_paths = config
        .recent_repositories
        .iter()
        .chain(config.repo_paths.iter())
        .chain(config.repositories.iter().map(|r| &r.path));

    for raw_path in all_paths {
        let normalized = normalize_path(raw_path);
        if normalized.is_empty() || !seen.insert(normalized.clone()) {
            continue;
        }
        if validate_repo(&normalized).is_ok() {
            repo_paths.push(normalized);
        } else {
            skipped_paths.push(normalized);
        }
    }

    if repo_paths.is_empty() {
        anyhow::bail!("No importable repositories found in LithiumGit config");
    }

    let host = infer_host_from_repos(&repo_paths);

    let profiles = vec![ImportProfile {
        source_ref: "lithiumgit_all".to_owned(),
        name: "LithiumGit Repos".to_owned(),
        host: host.0,
        host_domain: host.1,
        author_name: infer_git_config_value(&repo_paths, "user.name"),
        author_email: infer_git_config_value(&repo_paths, "user.email"),
        repo_paths: repo_paths.clone(),
        integrations: Vec::new(),
        ssh_private_key_path: String::new(),
        ssh_public_key_path: String::new(),
        use_ssh_agent: false,
    }];

    Ok(ImportData {
        source_key: SOURCE_KEY.to_owned(),
        source_label: "LithiumGit".to_owned(),
        profiles,
        recent_repos: repo_paths,
        skipped_paths,
    })
}

fn config_file_path(home_dir: &Path) -> std::path::PathBuf {
    if cfg!(target_os = "macos") {
        return home_dir
            .join("Library")
            .join("Application Support")
            .join("LithiumGit")
            .join("config.json");
    }

    if cfg!(target_os = "windows") {
        if let Some(appdata) = std::env::var_os("APPDATA") {
            return std::path::PathBuf::from(appdata)
                .join("LithiumGit")
                .join("config.json");
        }
    }

    if let Some(config) = std::env::var_os("XDG_CONFIG_HOME") {
        return std::path::PathBuf::from(config)
            .join("LithiumGit")
            .join("config.json");
    }

    home_dir
        .join(".config")
        .join("LithiumGit")
        .join("config.json")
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
        (GitHost::GenericGit, String::new())
    }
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
