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

#[derive(Debug, Clone, Default)]
struct RepoMatchInfo {
    host: GitHost,
    domain: String,
    canonical_domain: String,
    owner: String,
    author_name: String,
    author_email: String,
}

#[derive(Debug, Clone, Default)]
struct RemoteUrlInfo {
    host: GitHost,
    domain: String,
    canonical_domain: String,
    owner: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
struct ProfileEndpoint {
    host: GitHost,
    canonical_domain: String,
    username: String,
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

    let mut valid_repos = Vec::new();
    for repo in all_repos {
        if validate_repo(&repo).is_ok() {
            valid_repos.push(repo);
        } else {
            skipped_paths.push(repo);
        }
    }

    let repo_match_info = valid_repos
        .iter()
        .map(|repo| (repo.clone(), build_repo_match_info(repo, &path_index)))
        .collect::<HashMap<_, _>>();

    // Create ImportProfile for each GitKraken profile
    if !gk_profiles.is_empty() {
        // Determine which hosts each profile handles and build repo buckets.
        //    Sort profiles by id for deterministic iteration order.
        let mut sorted_profiles: Vec<(&String, &GitKrakenProfile)> = gk_profiles.iter().collect();
        sorted_profiles.sort_by(|a, b| a.0.cmp(b.0));

        let profile_endpoints = sorted_profiles
            .iter()
            .map(|(pid, profile)| (pid.as_str(), extract_profile_endpoints(profile)))
            .collect::<HashMap<_, _>>();

        let mut profile_repos_map: HashMap<&str, Vec<String>> = HashMap::new();
        for (pid, _) in &sorted_profiles {
            profile_repos_map.insert(pid.as_str(), Vec::new());
        }

        for repo in &valid_repos {
            let Some(repo_info) = repo_match_info.get(repo) else {
                continue;
            };

            let mut best_profile_id = None;
            let mut best_score = 0usize;

            for (pid, gk_profile) in &sorted_profiles {
                let endpoints = profile_endpoints
                    .get(pid.as_str())
                    .map(Vec::as_slice)
                    .unwrap_or(&[]);
                let score = score_repo_for_profile(repo_info, gk_profile, endpoints);
                if score > best_score {
                    best_score = score;
                    best_profile_id = Some(pid.as_str());
                }
            }

            if let Some(profile_id) = best_profile_id.filter(|_| best_score > 0) {
                profile_repos_map
                    .get_mut(profile_id)
                    .unwrap()
                    .push(repo.clone());
                continue;
            }

            if let Some((first_id, _)) = sorted_profiles.first() {
                profile_repos_map
                    .get_mut(first_id.as_str())
                    .unwrap()
                    .push(repo.clone());
            }
        }

        // Mark all valid repos as seen for the standalone collection later
        for repo in &valid_repos {
            recent_seen.insert(repo.clone());
        }

        // 4. Build ImportProfile for each GitKraken profile (in sorted order)
        for (profile_id, gk_profile) in &sorted_profiles {
            let profile_repos = profile_repos_map
                .remove(profile_id.as_str())
                .unwrap_or_default();

            if profile_repos.is_empty() {
                continue;
            }

            // Extract integrations
            let integrations = extract_integrations(gk_profile);

            // Determine host from repos
            let (host, host_domain) = infer_host(&profile_repos, &repo_match_info);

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
            &repo_match_info,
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

        let profile_id = path
            .file_name()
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
    keys.iter()
        .any(|k| profile.services.contains_key(*k) || profile.auth.contains_key(*k))
}

fn extract_profile_endpoints(profile: &GitKrakenProfile) -> Vec<ProfileEndpoint> {
    let mut endpoints = HashSet::new();

    for (service_key, service) in &profile.services {
        if let Some(host) = match_service_key(service_key) {
            let domain = resolve_profile_domain(host, &[&service.url, &service.base_url]);
            endpoints.insert(ProfileEndpoint {
                host,
                canonical_domain: domain,
                username: normalize_match_key(&service.username),
            });
        }
    }

    for (auth_key, auth) in &profile.auth {
        if let Some(host) = match_service_key(auth_key) {
            let domain = resolve_profile_domain(host, &[&auth.base_url]);
            endpoints.insert(ProfileEndpoint {
                host,
                canonical_domain: domain,
                username: normalize_match_key(&auth.username),
            });
        }
    }

    endpoints.into_iter().collect()
}

fn match_service_key(key: &str) -> Option<GitHost> {
    match key {
        "github" => Some(GitHost::GitHub),
        "gitlab" => Some(GitHost::GitLab),
        "gitlabSelfHosted" => Some(GitHost::SelfHostedGitLab),
        "bitbucket" | "azureDevOps" => Some(GitHost::GenericGit),
        _ => None,
    }
}

fn resolve_profile_domain(host: GitHost, candidates: &[&str]) -> String {
    for candidate in candidates {
        let normalized = extract_domain(candidate);
        if !normalized.is_empty() {
            return normalized;
        }
    }

    canonical_domain_for_host(host, "")
}

fn score_repo_for_profile(
    repo: &RepoMatchInfo,
    profile: &GitKrakenProfile,
    endpoints: &[ProfileEndpoint],
) -> usize {
    let mut score = 0usize;

    for endpoint in endpoints {
        if repo.canonical_domain.is_empty()
            || endpoint.canonical_domain.is_empty()
            || repo.canonical_domain != endpoint.canonical_domain
        {
            continue;
        }

        let mut endpoint_score = 240usize;
        if repo.host == endpoint.host && repo.host != GitHost::GenericGit {
            endpoint_score += 20;
        }
        if !repo.owner.is_empty()
            && !endpoint.username.is_empty()
            && repo.owner == endpoint.username
        {
            endpoint_score += 120;
        }
        score = score.max(endpoint_score);
    }

    if score == 0 && profile_has_host(profile, repo.host) {
        score = 80;
    }

    if !repo.author_email.is_empty()
        && !profile.user_email.trim().is_empty()
        && repo.author_email == normalize_match_key(&profile.user_email)
    {
        score += 40;
    }

    if !repo.author_name.is_empty()
        && !profile.user_name.trim().is_empty()
        && repo.author_name == normalize_match_key(&profile.user_name)
    {
        score += 15;
    }

    score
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
    repo_match_info: &HashMap<String, RepoMatchInfo>,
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

        let (host, host_domain) = infer_host(&all_repo_paths, repo_match_info);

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
    let raw =
        fs::read_to_string(path).with_context(|| format!("Unable to read {}", path.display()))?;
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
            path_index
                .entry(normalized.clone())
                .or_insert_with(|| info.clone());
            standalone_repos.push(normalized);
        }
    }

    Ok((path_index, standalone_repos))
}

fn infer_host(
    repo_paths: &[String],
    repo_match_info: &HashMap<String, RepoMatchInfo>,
) -> (GitHost, String) {
    let mut counts: HashMap<(GitHost, String), usize> = HashMap::new();

    for repo_path in repo_paths {
        let Some(info) = repo_match_info.get(repo_path) else {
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

fn build_repo_match_info(
    repo_path: &str,
    path_index: &HashMap<String, RepoHostInfo>,
) -> RepoMatchInfo {
    let remote = crate::git::utils::read_repo_config_value(repo_path, "remote.origin.url")
        .ok()
        .flatten()
        .map(|value| parse_remote_url_info(&value));
    let mapped = path_index.get(repo_path);

    let host = match remote.as_ref() {
        Some(info) if info.host != GitHost::GenericGit => info.host,
        _ => mapped.map(|info| info.host).unwrap_or_else(|| {
            remote
                .as_ref()
                .map(|info| info.host)
                .unwrap_or(GitHost::GenericGit)
        }),
    };

    let domain = remote
        .as_ref()
        .and_then(|info| {
            if !info.domain.is_empty() || matches!(info.host, GitHost::GitHub | GitHost::GitLab) {
                Some(info.domain.clone())
            } else {
                None
            }
        })
        .or_else(|| mapped.map(|info| info.domain.clone()))
        .unwrap_or_default();

    let canonical_domain = remote
        .as_ref()
        .map(|info| info.canonical_domain.clone())
        .filter(|domain| !domain.is_empty())
        .unwrap_or_else(|| canonical_domain_for_host(host, &domain));

    RepoMatchInfo {
        host,
        domain,
        canonical_domain,
        owner: remote
            .as_ref()
            .map(|info| info.owner.clone())
            .unwrap_or_default(),
        author_name: crate::git::utils::read_repo_config_value(repo_path, "user.name")
            .ok()
            .flatten()
            .map(|value| normalize_match_key(&value))
            .unwrap_or_default(),
        author_email: crate::git::utils::read_repo_config_value(repo_path, "user.email")
            .ok()
            .flatten()
            .map(|value| normalize_match_key(&value))
            .unwrap_or_default(),
    }
}

fn parse_remote_url_info(url: &str) -> RemoteUrlInfo {
    let domain = extract_domain(url);
    let canonical_domain = normalize_match_key(&domain);
    let host = match canonical_domain.as_str() {
        "github.com" => GitHost::GitHub,
        "gitlab.com" => GitHost::GitLab,
        _ => GitHost::GenericGit,
    };

    let display_domain = if matches!(host, GitHost::GitHub | GitHost::GitLab) {
        String::new()
    } else {
        canonical_domain.clone()
    };

    RemoteUrlInfo {
        host,
        domain: display_domain,
        canonical_domain,
        owner: extract_remote_owner(url),
    }
}

fn canonical_domain_for_host(host: GitHost, domain: &str) -> String {
    match host {
        GitHost::GitHub => "github.com".to_owned(),
        GitHost::GitLab => "gitlab.com".to_owned(),
        GitHost::SelfHostedGitLab | GitHost::GenericGit => normalize_match_key(domain),
    }
}

fn extract_domain(url: &str) -> String {
    let trimmed = url.trim();

    if let Some(rest) = trimmed.strip_prefix("ssh://") {
        let without_user = rest
            .split_once('@')
            .map(|(_, suffix)| suffix)
            .unwrap_or(rest);
        return normalize_match_key(without_user.split('/').next().unwrap_or_default());
    }

    if let Some(rest) = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .or_else(|| trimmed.strip_prefix("git://"))
    {
        return normalize_match_key(rest.split('/').next().unwrap_or_default());
    }

    if let Some((prefix, suffix)) = trimmed.split_once(':') {
        if prefix.contains('@') && !prefix.contains("://") {
            let host = prefix
                .split_once('@')
                .map(|(_, value)| value)
                .unwrap_or_default();
            if !suffix.is_empty() {
                return normalize_match_key(host);
            }
        }
    }

    normalize_match_key(trimmed)
}

fn extract_remote_owner(url: &str) -> String {
    let trimmed = url.trim();
    let path = if let Some(rest) = trimmed.strip_prefix("ssh://") {
        let without_user = rest
            .split_once('@')
            .map(|(_, suffix)| suffix)
            .unwrap_or(rest);
        without_user
            .split_once('/')
            .map(|(_, value)| value)
            .unwrap_or_default()
    } else if let Some(rest) = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .or_else(|| trimmed.strip_prefix("git://"))
    {
        rest.split_once('/')
            .map(|(_, value)| value)
            .unwrap_or_default()
    } else if let Some((prefix, suffix)) = trimmed.split_once(':') {
        if prefix.contains('@') && !prefix.contains("://") {
            suffix
        } else {
            ""
        }
    } else {
        ""
    };

    normalize_match_key(path.trim_matches('/').split('/').next().unwrap_or_default())
}

fn normalize_match_key(value: &str) -> String {
    value
        .trim()
        .trim_matches('/')
        .trim_end_matches(".git")
        .to_lowercase()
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
