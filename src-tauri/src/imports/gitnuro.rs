use crate::git::utils::validate_repo;
use crate::imports::source::{ImportData, ImportProfile, ImportSource};
use crate::models::GitHost;
use anyhow::{Context, Result};
use std::collections::{HashMap, HashSet};
use std::path::Path;

const SOURCE_KEY: &str = "gitnuro";

pub struct GitnuroSource;

impl ImportSource for GitnuroSource {
    fn key(&self) -> &'static str {
        SOURCE_KEY
    }

    fn label(&self) -> &'static str {
        "Gitnuro"
    }

    fn load(&self, home_dir: &Path) -> Result<ImportData> {
        load_import_data(home_dir)
    }
}

// ---------------------------------------------------------------------------
// Gitnuro (Kotlin / JetBrains Compose) uses a SQLite database:
//   macOS:    ~/Library/Application Support/Gitnuro/gitnuro.db
//   Linux:    ~/.config/Gitnuro/gitnuro.db  (or XDG_CONFIG_HOME)
//   Windows:  %APPDATA%/Gitnuro/gitnuro.db
//
// Tables we care about:
//   - recent_repositories (path TEXT)
//   - tabs (path TEXT)   — currently open tabs
//
// There is also a JSON preferences file (app_preferences.json) but it mostly
// stores theme / UI settings, not repo lists.
//
// Gitnuro does NOT have a concept of profiles/workspaces — it's a flat list.
// We create a single "Gitnuro Repos" profile containing all discovered repos.
// ---------------------------------------------------------------------------

fn load_import_data(home_dir: &Path) -> Result<ImportData> {
    let db_path = database_path(home_dir);

    let connection = rusqlite::Connection::open_with_flags(
        &db_path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .with_context(|| {
        format!(
            "Unable to open Gitnuro database at {}",
            db_path.display()
        )
    })?;

    let mut repo_paths = Vec::new();
    let mut seen = HashSet::new();
    let mut skipped_paths = Vec::new();

    // Try to read from multiple possible table names
    for table in &["recent_repositories", "tabs", "app_tabs"] {
        if let Ok(paths) = read_paths_from_table(&connection, table) {
            for path in paths {
                let normalized = normalize_path(&path);
                if normalized.is_empty() || !seen.insert(normalized.clone()) {
                    continue;
                }
                if validate_repo(&normalized).is_ok() {
                    repo_paths.push(normalized);
                } else {
                    skipped_paths.push(normalized);
                }
            }
        }
    }

    if repo_paths.is_empty() {
        anyhow::bail!("No importable repositories found in Gitnuro database");
    }

    let host = infer_host_from_repos(&repo_paths);

    let profiles = vec![ImportProfile {
        source_ref: "gitnuro_all".to_owned(),
        name: "Gitnuro Repos".to_owned(),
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
        source_label: "Gitnuro".to_owned(),
        profiles,
        recent_repos: repo_paths,
        skipped_paths,
    })
}

fn database_path(home_dir: &Path) -> std::path::PathBuf {
    if cfg!(target_os = "macos") {
        return home_dir
            .join("Library")
            .join("Application Support")
            .join("Gitnuro")
            .join("gitnuro.db");
    }

    if cfg!(target_os = "windows") {
        if let Some(appdata) = std::env::var_os("APPDATA") {
            return std::path::PathBuf::from(appdata)
                .join("Gitnuro")
                .join("gitnuro.db");
        }
    }

    if let Some(config) = std::env::var_os("XDG_CONFIG_HOME") {
        return std::path::PathBuf::from(config)
            .join("Gitnuro")
            .join("gitnuro.db");
    }

    home_dir.join(".config").join("Gitnuro").join("gitnuro.db")
}

fn read_paths_from_table(
    connection: &rusqlite::Connection,
    table: &str,
) -> Result<Vec<String>> {
    // Guard against SQL injection — only allow known table names
    if !matches!(table, "recent_repositories" | "tabs" | "app_tabs") {
        anyhow::bail!("Unknown table name");
    }

    let query = format!("SELECT path FROM {table}");
    let mut stmt = connection.prepare(&query)?;
    let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;

    let mut paths = Vec::new();
    for row in rows {
        if let Ok(path) = row {
            paths.push(path);
        }
    }
    Ok(paths)
}

fn infer_host_from_repos(repo_paths: &[String]) -> (GitHost, String) {
    let mut counts: HashMap<(GitHost, String), usize> = HashMap::new();

    for path in repo_paths {
        if let Ok(Some(url)) = crate::git::utils::read_repo_config_value(path, "remote.origin.url") {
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
