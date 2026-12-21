use super::runner::read_git;
use super::utils::{ensure_commit_hash, ensure_repo_relative};
use crate::git::{
    BranchInfo, CommitDetails, CommitFileChange, FileChange, FileChangeKind, HistoryEntry,
    HistoryRef, HistoryRefKind, RepoOperation, RepoSnapshot, SnapshotOptions,
};
use anyhow::{Result, anyhow, bail};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

/// Large files freeze the diff view and tell the reader nothing.
const MAX_PREVIEW_BYTES: u64 = 2 * 1024 * 1024;

pub fn load_snapshot(path: &str, options: SnapshotOptions) -> Result<RepoSnapshot> {
    super::utils::validate_repo(path)?;
    let limit = options.commit_limit.clamp(50, 5000).to_string();
    // The stash is stored as commits; they are not part of any branch's history.
    let revisions = ["--exclude=refs/stash", "--all", "--topo-order", "-n", &limit];

    let graph_args = [
        &["log", "--graph", "--decorate=short", "--date=short"][..],
        &revisions,
        &["--pretty=format:%x1f%h%x1f%H%x1f%P%x1f%an%x1f%ae%x1f%ad%x1f%s%x1f%d"],
    ]
    .concat();
    let body_args = [
        &["log"][..],
        &revisions,
        &["--pretty=format:%H%x1f%b%x1e"],
    ]
    .concat();
    let queries: [&[&str]; 8] = [
        // -uall: list untracked files individually instead of collapsing them
        // into a single `dir/` entry, so the tree can nest them.
        &["status", "--porcelain=v1", "--branch", "-z", "-uall"],
        &[
            "for-each-ref",
            "--sort=-committerdate",
            "--format=%(HEAD)%09%(refname:lstrip=2)%09%(objectname)%09%(upstream:lstrip=2)",
            "refs/heads",
        ],
        &["remote"],
        &[
            "for-each-ref",
            "--sort=-committerdate",
            "--format=%(refname:lstrip=2)%09%(objectname)",
            "refs/remotes",
        ],
        &graph_args,
        &body_args,
        &["diff", "--numstat", "-z", "--no-ext-diff"],
        &["diff", "--cached", "--numstat", "-z", "--find-renames", "--no-ext-diff"],
    ];

    // These are independent reads, so waiting for them one by one only adds up.
    let results: Vec<Result<String>> = std::thread::scope(|scope| {
        let handles = queries.map(|args| scope.spawn(move || read_git(path, args)));
        handles
            .into_iter()
            .map(|handle| {
                handle
                    .join()
                    .unwrap_or_else(|_| Err(anyhow!("Unable to read the repository")))
            })
            .collect()
    });
    let mut results = results.into_iter();
    let mut next = || results.next().unwrap_or_else(|| Ok(String::new()));
    let status_output = next()?;
    let branches_output = next()?;
    let remotes_output = next()?;
    let remote_branches_output = next()?;
    let history_output = next()?;
    let body_output = next()?;
    // Line counts are a detail; never let them keep a repository from opening.
    let unstaged_lines = next().unwrap_or_default();
    let staged_lines = next().unwrap_or_default();

    let submodule_paths = load_submodule_paths(path);
    let mut snapshot = RepoSnapshot::default();
    let repo = git2::Repository::open(path)?;
    snapshot.operation = super::operations::current_operation(&repo);
    snapshot.merge_in_progress = snapshot.operation == Some(RepoOperation::Merge);
    if snapshot.merge_in_progress {
        snapshot.merge_message = repo.message().ok();
    }
    parse_status(&status_output, &mut snapshot, &submodule_paths);
    add_line_counts(&mut snapshot.unstaged, &unstaged_lines);
    add_line_counts(&mut snapshot.staged, &staged_lines);
    count_untracked_lines(path, &mut snapshot.unstaged);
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
    ensure_commit_hash(commit_hash)?;

    let metadata_output = read_git(
        path,
        &[
            "show",
            "-s",
            "--date=iso",
            "--format=%H%x1f%h%x1f%an%x1f%ae%x1f%ad%x1f%s%x1f%b%x1f%P%x1f%d",
            commit_hash,
        ],
    )?;
    // Merge commits show what they brought into the branch they landed on.
    let changes = |format: &str| {
        read_git(
            path,
            &[
                "show",
                "-m",
                "--first-parent",
                "--format=",
                format,
                "-z",
                "--find-renames",
                commit_hash,
            ],
        )
    };
    let numstat_output = changes("--numstat")?;
    let status_output = changes("--name-status")?;

    parse_commit_details(&metadata_output, &numstat_output, &status_output)
}

pub fn load_commit_file_diff(
    path: &str,
    commit_hash: &str,
    file_path: &str,
    old_path: Option<&str>,
) -> Result<String> {
    ensure_commit_hash(commit_hash)?;
    ensure_repo_relative(file_path)?;
    let mut args = vec![
        "show",
        "-m",
        "--first-parent",
        "--format=",
        "--patch",
        "--find-renames",
        "--no-ext-diff",
        commit_hash,
        "--",
        file_path,
    ];
    // Both names are needed for Git to pair a rename instead of showing a new file.
    if let Some(old_path) = old_path {
        ensure_repo_relative(old_path)?;
        args.push(old_path);
    }
    read_git(path, &args)
}

pub fn load_working_tree_file_diff(
    path: &str,
    file_path: &str,
    staged: bool,
    untracked: bool,
) -> Result<String> {
    ensure_repo_relative(file_path)?;

    if untracked {
        return render_untracked_file_diff(path, file_path);
    }

    let mut args = vec!["diff", "--no-ext-diff", "--find-renames"];
    let old_path = if staged {
        args.push("--cached");
        read_status(path)?
            .into_iter()
            .find(|entry| entry.path == file_path)
            .and_then(|entry| entry.old_path)
    } else {
        None
    };
    args.extend(["--", file_path]);
    args.extend(old_path.as_deref());
    read_git(path, &args)
}

fn render_untracked_file_diff(repo_path: &str, file_path: &str) -> Result<String> {
    let absolute_path = Path::new(repo_path).join(file_path);
    let metadata = fs::symlink_metadata(&absolute_path)?;
    let header = format!("diff --git a/{file_path} b/{file_path}\nnew file mode ");

    if metadata.is_dir() {
        bail!("{file_path} is a separate Git repository");
    }
    let (mode, bytes) = if metadata.is_symlink() {
        let target = fs::read_link(&absolute_path)?;
        ("120000", target.to_string_lossy().into_owned().into_bytes())
    } else if metadata.len() > MAX_PREVIEW_BYTES {
        bail!("{file_path} is too large to preview");
    } else {
        ("100644", fs::read(&absolute_path)?)
    };

    let content = match String::from_utf8(bytes) {
        Ok(content) if !content.contains('\0') => content,
        _ => {
            return Ok(format!(
                "{header}{mode}\nBinary files /dev/null and b/{file_path} differ\n"
            ));
        }
    };
    if content.is_empty() {
        return Ok(format!("{header}{mode}\n"));
    }

    let mut patch = format!(
        "{header}{mode}\n--- /dev/null\n+++ b/{file_path}\n@@ -0,0 +1,{} @@\n",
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

/// One record of `git status --porcelain=v1 -z`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StatusEntry {
    /// State in the index, relative to HEAD.
    pub index: char,
    /// State in the working tree, relative to the index.
    pub worktree: char,
    pub path: String,
    pub old_path: Option<String>,
    is_directory: bool,
}

impl StatusEntry {
    pub fn is_untracked(&self) -> bool {
        self.index == '?'
    }

    pub fn is_conflicted(&self) -> bool {
        matches!(
            (self.index, self.worktree),
            ('D', 'D') | ('A', 'A') | ('U', _) | (_, 'U')
        )
    }
}

pub fn read_status(path: &str) -> Result<Vec<StatusEntry>> {
    let output = read_git(path, &["status", "--porcelain=v1", "-z", "-uall"])?;
    Ok(parse_status_entries(&output))
}

fn parse_status_entries(output: &str) -> Vec<StatusEntry> {
    let mut entries = Vec::new();
    let mut records = output.split('\0');
    while let Some(record) = records.next() {
        let mut characters = record.chars();
        let (Some(index), Some(worktree), Some(' ')) =
            (characters.next(), characters.next(), characters.next())
        else {
            continue;
        };
        if matches!(index, '#' | '!') {
            continue;
        }
        let path = characters.as_str();
        let moved = matches!(index, 'R' | 'C') || matches!(worktree, 'R' | 'C');
        entries.push(StatusEntry {
            index,
            worktree,
            path: path.trim_end_matches('/').to_owned(),
            old_path: if moved {
                records.next().map(str::to_owned)
            } else {
                None
            },
            is_directory: path.ends_with('/'),
        });
    }
    entries
}

fn parse_status(output: &str, snapshot: &mut RepoSnapshot, submodule_paths: &HashSet<String>) {
    if let Some(header) = output
        .split('\0')
        .next()
        .and_then(|record| record.strip_prefix("## "))
    {
        parse_branch_header(header, snapshot);
    }

    for entry in parse_status_entries(output) {
        let kind = if submodule_paths.contains(&entry.path) {
            FileChangeKind::Submodule
        } else if entry.is_directory {
            FileChangeKind::Directory
        } else {
            FileChangeKind::File
        };
        let change = |status: &str| FileChange {
            path: entry.path.clone(),
            status: status.to_owned(),
            kind: kind.clone(),
            additions: None,
            deletions: None,
        };

        if entry.is_conflicted() {
            snapshot.conflicted.push(change("Conflict"));
        } else if entry.is_untracked() {
            snapshot.unstaged.push(change("Untracked"));
        } else {
            if entry.index != ' ' {
                snapshot.staged.push(change(describe_change(entry.index)));
            }
            if entry.worktree != ' ' {
                snapshot
                    .unstaged
                    .push(change(describe_change(entry.worktree)));
            }
        }
    }
}

fn load_submodule_paths(repo_path: &str) -> HashSet<String> {
    let gitmodules_path = Path::new(repo_path).join(".gitmodules");
    if !gitmodules_path.exists() {
        return HashSet::new();
    }

    read_git(
        repo_path,
        &[
            "config",
            "-z",
            "--file",
            ".gitmodules",
            "--get-regexp",
            "path",
        ],
    )
    .unwrap_or_default()
    .split('\0')
    .filter_map(|record| {
        record
            .split_once('\n')
            .or_else(|| record.split_once(' '))
            .map(|(_, path)| path.to_owned())
    })
    .collect()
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
    numstat_output: &str,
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

    let statuses = parse_name_status(status_output);
    let files = parse_numstat(numstat_output, &statuses);
    let additions = files.iter().map(|file| file.additions).sum();
    let deletions = files.iter().map(|file| file.deletions).sum();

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

fn add_line_counts(changes: &mut [FileChange], numstat: &str) {
    let counts: HashMap<String, (Option<usize>, Option<usize>)> = numstat_records(numstat)
        .into_iter()
        .map(|record| (record.path.to_owned(), (record.additions, record.deletions)))
        .collect();
    for change in changes {
        if let Some((additions, deletions)) = counts.get(&change.path) {
            change.additions = *additions;
            change.deletions = *deletions;
        }
    }
}

/// Git does not count new files, so read them here. Bounded, because this runs on
/// every refresh and a folder of build output can hold thousands.
fn count_untracked_lines(repo: &str, changes: &mut [FileChange]) {
    const MAX_FILES: usize = 200;
    const MAX_BYTES: u64 = 256 * 1024;

    let untracked = changes
        .iter_mut()
        .filter(|change| change.status == "Untracked" && matches!(change.kind, FileChangeKind::File));
    for change in untracked.take(MAX_FILES) {
        let file = Path::new(repo).join(&change.path);
        let is_small_file = fs::symlink_metadata(&file)
            .is_ok_and(|metadata| metadata.is_file() && metadata.len() <= MAX_BYTES);
        if !is_small_file {
            continue;
        }
        if let Ok(content) = fs::read_to_string(&file) {
            if !content.contains('\0') {
                change.additions = Some(content.lines().count());
                change.deletions = Some(0);
            }
        }
    }
}

/// Path -> status, from `--name-status -z`.
fn parse_name_status(output: &str) -> HashMap<&str, &'static str> {
    let mut statuses = HashMap::new();
    let mut fields = output.split('\0').map(|field| field.trim_start_matches('\n'));
    while let Some(status) = fields.next() {
        let Some(code) = status.chars().next() else {
            continue;
        };
        if matches!(code, 'R' | 'C') {
            fields.next();
        }
        if let Some(path) = fields.next() {
            statuses.insert(path, describe_change(code));
        }
    }
    statuses
}

struct NumstatRecord<'a> {
    path: &'a str,
    old_path: Option<&'a str>,
    /// Absent for binary files, which report "-".
    additions: Option<usize>,
    deletions: Option<usize>,
}

/// `added<TAB>deleted<TAB>path`, or for renames an empty path followed by the
/// old and new names as separate fields.
fn numstat_records(output: &str) -> Vec<NumstatRecord<'_>> {
    let mut records = Vec::new();
    let mut fields = output.split('\0').map(|field| field.trim_start_matches('\n'));
    while let Some(record) = fields.next() {
        let mut columns = record.splitn(3, '\t');
        let (Some(added), Some(deleted), Some(path)) =
            (columns.next(), columns.next(), columns.next())
        else {
            continue;
        };
        let (old_path, path) = if path.is_empty() {
            match (fields.next(), fields.next()) {
                (Some(old), Some(new)) => (Some(old), new),
                _ => break,
            }
        } else {
            (None, path)
        };
        records.push(NumstatRecord {
            path,
            old_path,
            additions: added.parse().ok(),
            deletions: deleted.parse().ok(),
        });
    }
    records
}

fn parse_numstat(output: &str, statuses: &HashMap<&str, &'static str>) -> Vec<CommitFileChange> {
    numstat_records(output)
        .into_iter()
        .map(|record| CommitFileChange {
            path: record.path.to_owned(),
            old_path: record.old_path.map(str::to_owned),
            status: statuses.get(record.path).copied().unwrap_or("Modified").to_owned(),
            additions: record.additions.unwrap_or(0),
            deletions: record.deletions.unwrap_or(0),
        })
        .collect()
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
        // Branch names may contain a comma, but never a space.
        .split(", ")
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

fn describe_change(code: char) -> &'static str {
    match code {
        'A' => "Added",
        'D' => "Deleted",
        'R' => "Renamed",
        'C' => "Copied",
        'T' => "Type changed",
        _ => "Modified",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_nul_delimited_paths_without_git_quoting() {
        let output = concat!(
            "## main\0",
            "?? folder with spaces/file \"draft\".txt\0",
            " M src/naïve file.rs\0",
            "R  new folder/new name.txt\0",
            "old folder/old name.txt\0",
        );
        let mut snapshot = RepoSnapshot::default();

        parse_status(output, &mut snapshot, &HashSet::new());

        assert_eq!(snapshot.head_branch, "main");
        assert_eq!(snapshot.unstaged.len(), 2);
        assert_eq!(
            snapshot.unstaged[0].path,
            "folder with spaces/file \"draft\".txt"
        );
        assert_eq!(snapshot.unstaged[1].path, "src/naïve file.rs");
        assert_eq!(snapshot.staged.len(), 1);
        assert_eq!(snapshot.staged[0].path, "new folder/new name.txt");
    }
}
