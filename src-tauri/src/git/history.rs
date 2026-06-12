use crate::git::{
    BranchInfo, CommitDetails, CommitFileChange, FileChange, FileChangeKind, GitIdentity,
    HistoryEntry, HistoryRef, HistoryRefKind, RepoSnapshot, SnapshotOptions,
};
use anyhow::{Result, anyhow};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

pub fn load_snapshot(path: &str, options: SnapshotOptions) -> Result<RepoSnapshot> {
    super::utils::validate_repo(path)?;
    let status_output = super::utils::run_git_readonly(
        Some(path),
        &GitIdentity::default(),
        ["status", "--porcelain=v1", "--branch"],
    )?;
    let branches_output = super::utils::run_git_readonly(
        Some(path),
        &GitIdentity::default(),
        [
            "for-each-ref",
            "--sort=-committerdate",
            "--format=%(HEAD)%09%(refname:short)%09%(objectname)%09%(upstream:short)",
            "refs/heads",
        ],
    )?;
    let remotes_output =
        super::utils::run_git_readonly(Some(path), &GitIdentity::default(), ["remote"])?;
    let remote_branches_output = super::utils::run_git_readonly(
        Some(path),
        &GitIdentity::default(),
        [
            "for-each-ref",
            "--sort=-committerdate",
            "--format=%(refname:short)%09%(objectname)",
            "refs/remotes",
        ],
    )?;
    let history_output = super::utils::run_git_readonly(
        Some(path),
        &GitIdentity::default(),
        [
            "log",
            "--graph",
            "--decorate=short",
            "--date=short",
            "--all",
            "--topo-order",
            "-n",
            &options.commit_limit.max(50).min(5000).to_string(),
            "--pretty=format:%x1f%h%x1f%H%x1f%P%x1f%an%x1f%ae%x1f%ad%x1f%s%x1f%d",
        ],
    )?;
    let body_output = super::utils::run_git_readonly(
        Some(path),
        &GitIdentity::default(),
        [
            "log",
            "--all",
            "--topo-order",
            "-n",
            &options.commit_limit.max(50).min(5000).to_string(),
            "--pretty=format:%H%x1f%b%x1e",
        ],
    )?;

    let submodule_paths = load_submodule_paths(path);
    let mut snapshot = RepoSnapshot::default();
    parse_status(&status_output, &mut snapshot, &submodule_paths);
    snapshot.branches = parse_branches(&branches_output);
    snapshot.remote_branches = parse_remote_branches(&remote_branches_output);
    let body_summaries = parse_body_summaries(&body_output);
    snapshot.history = parse_history(
        &history_output,
        &snapshot.branches,
        &remotes_output,
        &body_summaries,
    );
    Ok(snapshot)
}

pub fn load_commit_details(path: &str, commit_hash: &str) -> Result<CommitDetails> {
    super::utils::validate_repo(path)?;

    let metadata_output = super::utils::run_git_readonly(
        Some(path),
        &GitIdentity::default(),
        [
            "show",
            "-s",
            "--date=iso",
            "--format=%H%x1f%h%x1f%an%x1f%ae%x1f%ad%x1f%s%x1f%b%x1f%P%x1f%d",
            commit_hash,
        ],
    )?;
    let file_output = super::utils::run_git_readonly(
        Some(path),
        &GitIdentity::default(),
        [
            "show",
            "--numstat",
            "--format=",
            "--find-renames",
            commit_hash,
        ],
    )?;
    let status_output = super::utils::run_git_readonly(
        Some(path),
        &GitIdentity::default(),
        [
            "diff-tree",
            "--root",
            "--no-commit-id",
            "--name-status",
            "-r",
            commit_hash,
        ],
    )?;

    parse_commit_details(&metadata_output, &file_output, &status_output)
}

pub fn load_commit_file_diff(path: &str, commit_hash: &str, file_path: &str) -> Result<String> {
    super::utils::validate_repo(path)?;
    super::utils::run_git_readonly(
        Some(path),
        &GitIdentity::default(),
        [
            "show",
            "--format=",
            "--patch",
            "--find-renames",
            "--no-color",
            commit_hash,
            "--",
            file_path,
        ],
    )
}

pub fn load_working_tree_file_diff(
    path: &str,
    file_path: &str,
    staged: bool,
    untracked: bool,
) -> Result<String> {
    super::utils::validate_repo(path)?;

    if untracked {
        return render_untracked_file_diff(path, file_path);
    }

    if staged {
        super::utils::run_git_readonly(
            Some(path),
            &GitIdentity::default(),
            [
                "diff",
                "--cached",
                "--no-ext-diff",
                "--no-color",
                "--",
                file_path,
            ],
        )
    } else {
        super::utils::run_git_readonly(
            Some(path),
            &GitIdentity::default(),
            ["diff", "--no-ext-diff", "--no-color", "--", file_path],
        )
    }
}

fn render_untracked_file_diff(repo_path: &str, file_path: &str) -> Result<String> {
    let absolute_path = Path::new(repo_path).join(file_path);
    let bytes = fs::read(&absolute_path)?;
    if std::str::from_utf8(&bytes).is_err() {
        return Ok(format!(
            "diff --git a/{0} b/{0}\nnew file mode 100644\nBinary files /dev/null and b/{0} differ\n",
            file_path
        ));
    }

    let content = String::from_utf8_lossy(&bytes);
    let mut patch = format!(
        "diff --git a/{0} b/{0}\nnew file mode 100644\n--- /dev/null\n+++ b/{0}\n@@ -0,0 +1,{1} @@\n",
        file_path,
        content.lines().count()
    );
    for line in content.lines() {
        patch.push('+');
        patch.push_str(line);
        patch.push('\n');
    }
    if !content.ends_with('\n') {
        patch.push_str("\\ No newline at end of file\n");
    }
    Ok(patch)
}

fn parse_status(output: &str, snapshot: &mut RepoSnapshot, submodule_paths: &HashSet<String>) {
    for line in output.lines() {
        if let Some(rest) = line.strip_prefix("## ") {
            parse_branch_header(rest, snapshot);
            continue;
        }

        if line.len() < 4 {
            continue;
        }

        let code = &line[..2];
        if code == "!!" {
            continue;
        }

        let raw_path = line[3..].trim();
        let path = raw_path.trim_end_matches('/').to_owned();
        let kind = change_kind(raw_path, &path, submodule_paths);
        if code.contains('U') {
            snapshot.conflicted.push(FileChange {
                path,
                status: "Conflict".to_owned(),
                kind,
            });
            continue;
        }

        let staged = matches!(code.as_bytes()[0] as char, 'M' | 'A' | 'D' | 'R' | 'C');
        let unstaged = code == "??" || matches!(code.as_bytes()[1] as char, 'M' | 'D');

        if staged {
            snapshot.staged.push(FileChange {
                path: path.clone(),
                status: describe_change(code),
                kind: kind.clone(),
            });
        }

        if unstaged {
            snapshot.unstaged.push(FileChange {
                path,
                status: describe_change(code),
                kind,
            });
        }
    }
}

fn load_submodule_paths(repo_path: &str) -> HashSet<String> {
    let gitmodules_path = Path::new(repo_path).join(".gitmodules");
    if !gitmodules_path.exists() {
        return HashSet::new();
    }

    super::utils::run_git_readonly(
        Some(repo_path),
        &GitIdentity::default(),
        ["config", "--file", ".gitmodules", "--get-regexp", "path"],
    )
    .unwrap_or_default()
    .lines()
    .filter_map(|line| line.split_whitespace().nth(1))
    .map(str::to_owned)
    .collect()
}

fn change_kind(
    raw_path: &str,
    normalized_path: &str,
    submodule_paths: &HashSet<String>,
) -> FileChangeKind {
    if submodule_paths.contains(normalized_path) {
        FileChangeKind::Submodule
    } else if raw_path.ends_with('/') {
        FileChangeKind::Directory
    } else {
        FileChangeKind::File
    }
}

fn parse_branch_header(header: &str, snapshot: &mut RepoSnapshot) {
    if let Some(branch) = header.strip_prefix("Initial commit on ") {
        snapshot.head_branch = branch.to_owned();
        return;
    }

    if let Some(branch) = header.strip_prefix("No commits yet on ") {
        snapshot.head_branch = branch.to_owned();
        return;
    }

    let primary = header.split(" [").next().unwrap_or(header);
    if let Some((branch, upstream)) = primary.split_once("...") {
        snapshot.head_branch = branch.to_owned();
        snapshot.upstream = Some(upstream.to_owned());
    } else {
        snapshot.head_branch = primary.to_owned();
    }

    if let Some(metrics) = header.split(" [").nth(1) {
        let metrics = metrics.trim_end_matches(']');
        for item in metrics.split(", ") {
            if let Some(value) = item.strip_prefix("ahead ") {
                snapshot.ahead = value.parse().unwrap_or(0);
            } else if let Some(value) = item.strip_prefix("behind ") {
                snapshot.behind = value.parse().unwrap_or(0);
            }
        }
    }
}

fn parse_branches(output: &str) -> Vec<BranchInfo> {
    output
        .lines()
        .filter_map(|line| {
            let mut parts = line.split('\t');
            let head = parts.next()?.trim() == "*";
            let name = parts.next()?.trim().to_owned();
            let hash = parts.next()?.trim().to_owned();
            let upstream = parts
                .next()
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_owned);

            Some(BranchInfo {
                name,
                hash,
                upstream,
                head,
            })
        })
        .collect()
}

fn parse_remote_branches(output: &str) -> Vec<BranchInfo> {
    output
        .lines()
        .filter_map(|line| {
            let mut parts = line.split('\t');
            let name = parts.next()?.trim();
            if name.is_empty() || name.ends_with("/HEAD") {
                return None;
            }
            let hash = parts.next()?.trim().to_owned();

            Some(BranchInfo {
                name: name.to_owned(),
                hash,
                upstream: None,
                head: false,
            })
        })
        .collect()
}

fn parse_body_summaries(output: &str) -> HashMap<String, String> {
    output
        .split('\x1e')
        .filter_map(|record| {
            let record = record.trim_matches('\n');
            if record.is_empty() {
                return None;
            }
            let mut parts = record.splitn(2, '\x1f');
            let hash = parts.next()?.trim();
            let body = parts.next().unwrap_or_default();
            let summary = summarize_commit_body(body);
            if hash.is_empty() || summary.is_empty() {
                return None;
            }
            Some((hash.to_owned(), summary))
        })
        .collect()
}

fn summarize_commit_body(body: &str) -> String {
    body.lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or_default()
        .chars()
        .take(180)
        .collect()
}

fn parse_history(
    output: &str,
    branches: &[BranchInfo],
    remotes_output: &str,
    body_summaries: &HashMap<String, String>,
) -> Vec<HistoryEntry> {
    let local_branch_names = branches
        .iter()
        .map(|branch| branch.name.as_str())
        .collect::<HashSet<_>>();
    let remote_names = remotes_output
        .lines()
        .map(str::trim)
        .filter(|remote| !remote.is_empty())
        .collect::<HashSet<_>>();

    output
        .lines()
        .filter_map(|line| {
            let mut parts = line.split('\x1f');
            let graph = parts.next()?.to_owned();
            let hash = parts.next()?.to_owned();
            let full_hash = parts.next()?.to_owned();
            let parents = parts
                .next()
                .unwrap_or_default()
                .split_whitespace()
                .filter(|parent| !parent.is_empty())
                .map(str::to_owned)
                .collect::<Vec<_>>();
            let author = parts.next()?.to_owned();
            let author_email = parts.next()?.to_owned();
            let date = parts.next()?.to_owned();
            let subject = parts.next()?.to_owned();
            let decorations = parts.next().unwrap_or_default().trim().to_owned();
            let refs = parse_refs(&decorations, &local_branch_names, &remote_names);
            let body_summary = body_summaries.get(&full_hash).cloned().unwrap_or_default();

            Some(HistoryEntry {
                graph,
                hash,
                full_hash,
                parents,
                author,
                author_email,
                date,
                subject,
                body_summary,
                decorations,
                refs,
            })
        })
        .collect()
}

fn parse_commit_details(
    metadata_output: &str,
    file_output: &str,
    status_output: &str,
) -> Result<CommitDetails> {
    let mut parts = metadata_output.trim_end().split('\x1f');
    let hash = parts
        .next()
        .ok_or_else(|| anyhow!("Missing commit hash in commit details"))?
        .to_owned();
    let short_hash = parts.next().unwrap_or_default().to_owned();
    let author = parts.next().unwrap_or_default().to_owned();
    let author_email = parts.next().unwrap_or_default().to_owned();
    let date = parts.next().unwrap_or_default().to_owned();
    let subject = parts.next().unwrap_or_default().to_owned();
    let body = parts.next().unwrap_or_default().trim().to_owned();
    let parents = parts
        .next()
        .unwrap_or_default()
        .split_whitespace()
        .map(str::to_owned)
        .collect::<Vec<_>>();
    let decorations = parts.next().unwrap_or_default().trim().to_owned();
    let refs = parse_refs(&decorations, &HashSet::new(), &HashSet::new());

    let mut status_by_path = std::collections::HashMap::new();
    for line in status_output.lines() {
        if line.trim().is_empty() {
            continue;
        }
        let mut columns = line.split('\t');
        let raw_status = columns.next().unwrap_or_default().trim();
        let status = decode_name_status(raw_status);
        let path = columns.last().unwrap_or_default().trim();
        if path.is_empty() {
            continue;
        }
        status_by_path.insert(path.to_owned(), status);
    }

    let mut additions = 0usize;
    let mut deletions = 0usize;
    let mut files = Vec::new();
    for line in file_output.lines() {
        if line.trim().is_empty() {
            continue;
        }

        let mut columns = line.split('\t');
        let added_raw = columns.next().unwrap_or("0").trim();
        let deleted_raw = columns.next().unwrap_or("0").trim();
        let path = columns.last().unwrap_or_default().trim();
        if path.is_empty() {
            continue;
        }

        let file_additions = parse_numstat_value(added_raw);
        let file_deletions = parse_numstat_value(deleted_raw);
        additions += file_additions;
        deletions += file_deletions;

        files.push(CommitFileChange {
            path: path.to_owned(),
            status: status_by_path
                .get(path)
                .cloned()
                .unwrap_or_else(|| "Modified".to_owned()),
            additions: file_additions,
            deletions: file_deletions,
        });
    }

    Ok(CommitDetails {
        hash,
        short_hash,
        subject,
        body,
        author,
        author_email,
        date,
        parents,
        refs,
        changed_files: files.len(),
        additions,
        deletions,
        files,
    })
}

fn parse_numstat_value(value: &str) -> usize {
    if value == "-" {
        0
    } else {
        value.parse().unwrap_or(0)
    }
}

fn decode_name_status(status: &str) -> String {
    match status.chars().next().unwrap_or('M') {
        'A' => "Added".to_owned(),
        'D' => "Deleted".to_owned(),
        'R' => "Renamed".to_owned(),
        'C' => "Copied".to_owned(),
        'T' => "Type changed".to_owned(),
        'M' => "Modified".to_owned(),
        _ => "Modified".to_owned(),
    }
}

fn parse_refs(
    decorations: &str,
    local_branch_names: &HashSet<&str>,
    remote_names: &HashSet<&str>,
) -> Vec<HistoryRef> {
    let trimmed = decorations
        .trim()
        .trim_start_matches('(')
        .trim_end_matches(')')
        .trim();
    if trimmed.is_empty() {
        return Vec::new();
    }

    let mut refs = Vec::new();
    for token in trimmed
        .split(',')
        .map(str::trim)
        .filter(|token| !token.is_empty())
    {
        if let Some((left, right)) = token.split_once(" -> ") {
            if left == "HEAD" {
                refs.push(HistoryRef {
                    name: right.trim().to_owned(),
                    kind: classify_ref(right.trim(), local_branch_names, remote_names),
                    current: true,
                });
                continue;
            }

            if left.ends_with("/HEAD") {
                refs.push(HistoryRef {
                    name: right.trim().to_owned(),
                    kind: classify_ref(right.trim(), local_branch_names, remote_names),
                    current: false,
                });
                continue;
            }
        }

        refs.push(HistoryRef {
            name: token.to_owned(),
            kind: classify_ref(token, local_branch_names, remote_names),
            current: false,
        });
    }

    refs
}

fn classify_ref(
    token: &str,
    local_branch_names: &HashSet<&str>,
    remote_names: &HashSet<&str>,
) -> HistoryRefKind {
    if token == "HEAD" {
        HistoryRefKind::Head
    } else if let Some(rest) = token.strip_prefix("tag: ") {
        if !rest.trim().is_empty() {
            HistoryRefKind::Tag
        } else {
            HistoryRefKind::Other
        }
    } else if local_branch_names.contains(token) {
        HistoryRefKind::LocalBranch
    } else if token
        .split_once('/')
        .is_some_and(|(remote, _)| remote_names.contains(remote))
    {
        HistoryRefKind::RemoteBranch
    } else if token
        .chars()
        .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.' | '/'))
    {
        HistoryRefKind::LocalBranch
    } else {
        HistoryRefKind::Other
    }
}

fn describe_change(code: &str) -> String {
    match code {
        "??" => "Untracked".to_owned(),
        "M " | "MM" | " M" => "Modified".to_owned(),
        "A " | "AM" => "Added".to_owned(),
        "D " | " D" => "Deleted".to_owned(),
        "R " | "RM" => "Renamed".to_owned(),
        "C " => "Copied".to_owned(),
        other => other.to_owned(),
    }
}
