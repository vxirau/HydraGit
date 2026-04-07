use crate::git::utils::validate_repo;
use crate::imports::source::{ImportData, ImportProfile, ImportSource};
use crate::models::{GitHost, IntegrationProvider};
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

#[derive(Debug, Deserialize, Clone)]
struct LocalWorkspace {
    #[serde(default)]
    name: String,
    #[serde(default)]
    repositories: Vec<LocalWorkspaceRepo>,
}

#[derive(Debug, Deserialize, Clone)]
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

/// GitKraken profile configuration
#[derive(Debug, Clone, Default, Deserialize)]
struct GitKrakenProfile {
    #[serde(default)]
    profile_name: String,
    #[serde(default)]
    user_name: String,
    #[serde(default)]
    user_email: String,
    #[serde(default)]
    services: HashMap<String, GitKrakenService>,
    #[serde(default)]
    auth: HashMap<String, GitKrakenAuth>,
    #[serde(default)]
    ssh: GitKrakenSsh,
}

#[derive(Debug, Clone, Default, Deserialize)]
struct GitKrakenService {
    #[serde(default)]
    url: String,
    #[serde(default)]
    base_url: String,
    #[serde(default)]
    username: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
struct GitKrakenAuth {
    #[serde(default)]
    base_url: String,
    #[serde(default)]
    username: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
struct GitKrakenSsh {
    #[serde(default, rename = "privateKeyPath")]
    private_key_path: String,
    #[serde(default, rename = "publicKeyPath")]
    public_key_path: String,
    #[serde(default, rename = "useSSHAgent")]
    use_ssh_agent: bool,
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

fn load_import_data(home_dir: &Path) -> Result<ImportData> {
    let workspace_path = home_dir.join(".gk").join("localWorkspaces.json");
    let cloud_path = home_dir.join(".gk").join("cloudWorkspaces.json");
    let mapping_path = home_dir.join(".gk").join("repoMapping.json");
    let profiles_dir = home_dir.join(".gitkraken").join("profiles");

    // Load workspaces
    let local_workspaces = load_workspaces(&workspace_path).unwrap_or_default();
    let cloud_workspaces = if cloud_path.exists() {
        load_workspaces(&cloud_path).unwrap_or_default()
    } else {
        HashMap::new()
    };

    // Load repo mapping
    let (path_index, standalone_repos) = load_repo_mapping(&mapping_path, &HashSet::new())?;

    // Load GitKraken profiles (NEW: from ~/.gitkraken/profiles/)
    let gk_profiles = load_gitkraken_profiles(&profiles_dir);

    let mut skipped_paths = Vec::new();
    let mut recent_seen: HashSet<String> = HashSet::new();
    let mut profiles = Vec::new();

    // Create ImportProfile for each GitKraken profile
    if !gk_profiles.is_empty() {
        // 1. Collect all unique repo paths from workspaces + standalone
        let mut all_repos = Vec::new();
        let mut repo_seen: HashSet<String> = HashSet::new();

        for workspace in local_workspaces.values().chain(cloud_workspaces.values()) {
            for repo in &workspace.repositories {
                let normalized = normalize_path(&repo.local_path);
                if !normalized.is_empty() && repo_seen.insert(normalized.clone()) {
                    all_repos.push(normalized);
                }
            }
        }
        for repo_path in &standalone_repos {
            if repo_seen.insert(repo_path.clone()) {
                all_repos.push(repo_path.clone());
            }
        }

        // 2. Separate valid repos from skipped
        let mut valid_repos = Vec::new();
        for repo in all_repos {
            if validate_repo(&repo).is_ok() {
                valid_repos.push(repo);
            } else {
                skipped_paths.push(repo);
            }
        }

        // 3. Determine which hosts each profile handles and build repo buckets
        //    Sort profiles by id for deterministic iteration order.
        let mut sorted_profiles: Vec<(&String, &GitKrakenProfile)> =
            gk_profiles.iter().collect();
        sorted_profiles.sort_by(|a, b| a.0.cmp(b.0));

        let mut profile_repos_map: HashMap<&str, Vec<String>> = HashMap::new();
        for (pid, _) in &sorted_profiles {
            profile_repos_map.insert(pid.as_str(), Vec::new());
        }

        for repo in &valid_repos {
            let repo_host = path_index.get(repo).map(|info| info.host);

            // Find the first profile (in sorted order) whose services/auth match this repo's host
            let mut assigned = false;
            if let Some(host) = repo_host {
                for (pid, gk_profile) in &sorted_profiles {
                    if profile_has_host(gk_profile, host) {
                        profile_repos_map.get_mut(pid.as_str()).unwrap().push(repo.clone());
                        assigned = true;
                        break;
                    }
                }
            }

            // Fallback: assign to the first profile (sorted) if no host match
            if !assigned {
                if let Some((first_id, _)) = sorted_profiles.first() {
                    profile_repos_map.get_mut(first_id.as_str()).unwrap().push(repo.clone());
                }
            }
        }

        // Mark all valid repos as seen for the standalone collection later
        for repo in &valid_repos {
            recent_seen.insert(repo.clone());
        }

        // 4. Build ImportProfile for each GitKraken profile (in sorted order)
        for (profile_id, gk_profile) in &sorted_profiles {
            let profile_repos = profile_repos_map.remove(profile_id.as_str()).unwrap_or_default();

            if profile_repos.is_empty() {
                continue;
            }

            // Extract integrations
            let integrations = extract_integrations(gk_profile);

            // Determine host from repos
            let (host, host_domain) = infer_host(&profile_repos, &path_index);

            // Build profile name
            let profile_name = if !gk_profile.profile_name.is_empty() {
                gk_profile.profile_name.clone()
            } else if !host_domain.is_empty() {
                host_domain.clone()
            } else {
                match host {
                    GitHost::GitHub => "GitHub".to_owned(),
                    GitHost::GitLab => "GitLab".to_owned(),
                    GitHost::SelfHostedGitLab => "Self-hosted GitLab".to_owned(),
                    GitHost::GenericGit => "GitKraken Profile".to_owned(),
                }
            };

            // Use GitKraken's user info or infer from repos
            let author_name = if gk_profile.user_name.is_empty() {
                infer_git_config_value(&profile_repos, "user.name")
            } else {
                gk_profile.user_name.clone()
            };

            let author_email = if gk_profile.user_email.is_empty() {
                infer_git_config_value(&profile_repos, "user.email")
            } else {
                gk_profile.user_email.clone()
            };

            profiles.push(ImportProfile {
                source_ref: profile_id.to_string(),
                name: profile_name,
                host,
                host_domain,
                author_name,
                author_email,
                repo_paths: profile_repos,
                integrations,
                ssh_private_key_path: gk_profile.ssh.private_key_path.clone(),
                ssh_public_key_path: gk_profile.ssh.public_key_path.clone(),
                use_ssh_agent: gk_profile.ssh.use_ssh_agent,
            });
        }
    }

    // Fallback: if no GitKraken profiles found, group by workspace
    if profiles.is_empty() {
        profiles = fallback_workspace_grouping(
            &local_workspaces,
            &cloud_workspaces,
            &path_index,
            &mut recent_seen,
            &mut skipped_paths,
        )?;
    }

    // Collect remaining standalone repos
    let mut recent_repos = Vec::new();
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

/// Load GitKraken profiles from ~/.gitkraken/profiles/
fn load_gitkraken_profiles(profiles_dir: &Path) -> HashMap<String, GitKrakenProfile> {
    let mut profiles = HashMap::new();

    if !profiles_dir.exists() {
        return profiles;
    }

    let entries = match fs::read_dir(profiles_dir) {
        Ok(entries) => entries,
        Err(_) => return profiles,
    };

    for entry in entries {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };

        let path = entry.path();
        if !path.is_dir() {
            continue;
        }

        let profile_id = path.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default()
            .to_string();

        let profile_file = path.join("profile");
        if !profile_file.exists() {
            continue;
        }

        let content = match fs::read_to_string(&profile_file) {
            Ok(c) => c,
            Err(_) => continue,
        };

        let profile: GitKrakenProfile = match serde_json::from_str(&content) {
            Ok(p) => p,
            Err(_) => continue,
        };

        profiles.insert(profile_id, profile);
    }

    profiles
}

/// Check whether a GitKraken profile is associated with a given host
/// by inspecting its `services` and `auth` maps.
fn profile_has_host(profile: &GitKrakenProfile, host: GitHost) -> bool {
    let keys: &[&str] = match host {
        GitHost::GitHub => &["github"],
        GitHost::GitLab => &["gitlab"],
        GitHost::SelfHostedGitLab => &["gitlabSelfHosted"],
        GitHost::GenericGit => return false,
    };
    keys.iter().any(|k| profile.services.contains_key(*k) || profile.auth.contains_key(*k))
}

/// Extract integrations from GitKraken profile
fn extract_integrations(profile: &GitKrakenProfile) -> Vec<(IntegrationProvider, String, String)> {
    let mut integrations = Vec::new();

    for (service_key, service) in &profile.services {
        let provider = match service_key.as_str() {
            "github" => Some(IntegrationProvider::GitHub),
            "gitlab" => Some(IntegrationProvider::GitLab),
            "gitlabSelfHosted" => Some(IntegrationProvider::GitLabSelfManaged),
            "bitbucket" => Some(IntegrationProvider::Bitbucket),
            "azureDevOps" => Some(IntegrationProvider::AzureDevOps),
            _ => None,
        };

        if let Some(p) = provider {
            let base_url = if !service.url.is_empty() {
                service.url.clone()
            } else if !service.base_url.is_empty() {
                service.base_url.clone()
            } else {
                String::new()
            };
            
            let username = service.username.clone();
            
            // Avoid duplicates
            if !integrations.iter().any(|(ip, _, _)| *ip == p) {
                integrations.push((p, base_url, username));
            }
        }
    }

    // Also check auth section
    for (auth_key, auth) in &profile.auth {
        let provider = match auth_key.as_str() {
            "github" => Some(IntegrationProvider::GitHub),
            "gitlab" => Some(IntegrationProvider::GitLab),
            "gitlabSelfHosted" => Some(IntegrationProvider::GitLabSelfManaged),
            "bitbucket" => Some(IntegrationProvider::Bitbucket),
            _ => None,
        };

        if let Some(p) = provider {
            let base_url = if !auth.base_url.is_empty() {
                auth.base_url.clone()
            } else {
                String::new()
            };
            
            let username = auth.username.clone();
            
            if !integrations.iter().any(|(ip, _, _)| *ip == p) {
                integrations.push((p, base_url, username));
            }
        }
    }

    integrations
}

/// Fallback grouping when no GitKraken profiles are found
fn fallback_workspace_grouping(
    local_workspaces: &HashMap<String, LocalWorkspace>,
    cloud_workspaces: &HashMap<String, LocalWorkspace>,
    path_index: &HashMap<String, RepoHostInfo>,
    recent_seen: &mut HashSet<String>,
    skipped_paths: &mut Vec<String>,
) -> Result<Vec<ImportProfile>> {
    let mut profiles = Vec::new();

    // Create a profile per workspace instead of grouping by profileId
    for (ws_key, workspace) in local_workspaces.iter().chain(cloud_workspaces.iter()) {
        let mut all_repo_paths = Vec::new();
        let mut workspace_seen = HashSet::new();

        for repo in &workspace.repositories {
            let normalized = normalize_path(&repo.local_path);
            if normalized.is_empty() || !workspace_seen.insert(normalized.clone()) {
                continue;
            }

            if validate_repo(&normalized).is_ok() {
                if recent_seen.insert(normalized.clone()) {
                    all_repo_paths.push(normalized);
                }
            } else {
                skipped_paths.push(normalized);
            }
        }

        if all_repo_paths.is_empty() {
            continue;
        }

        let profile_name = if workspace.name.trim().is_empty() {
            format!("Workspace {}", &ws_key[..ws_key.len().min(8)])
        } else {
            workspace.name.trim().to_owned()
        };

        let (host, host_domain) = infer_host(&all_repo_paths, path_index);

        profiles.push(ImportProfile {
            source_ref: ws_key.clone(),
            name: profile_name,
            host,
            host_domain: host_domain.clone(),
            author_name: infer_git_config_value(&all_repo_paths, "user.name"),
            author_email: infer_git_config_value(&all_repo_paths, "user.email"),
            repo_paths: all_repo_paths,
            integrations: Vec::new(),
            ssh_private_key_path: String::new(),
            ssh_public_key_path: String::new(),
            use_ssh_agent: false,
        });
    }

    Ok(profiles)
}

// ---------------------------------------------------------------------------
// Helpers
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
    _workspace_repos: &HashSet<String>,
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
            standalone_repos.push(normalized);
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
