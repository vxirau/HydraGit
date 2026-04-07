use anyhow::{anyhow, Context, Result};
use git2::{ErrorCode, Repository, Signature};
use serde::Serialize;
use std::fs;
use std::path::Path;
use std::process::Command;

#[derive(Debug, Clone, Copy)]
pub struct SnapshotOptions {
    pub commit_limit: usize,
}

#[derive(Debug, Clone, Default)]
pub struct GitIdentity {
    pub author_name: String,
    pub author_email: String,
    pub ssh_command: String,
}

#[derive(Debug, Clone, Copy)]
pub enum ConflictSide {
    Ours,
    Theirs,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct RepoSnapshot {
    pub head_branch: String,
    pub upstream: Option<String>,
    pub ahead: usize,
    pub behind: usize,
    pub branches: Vec<BranchInfo>,
    pub history: Vec<HistoryEntry>,
    pub staged: Vec<FileChange>,
    pub unstaged: Vec<FileChange>,
    pub conflicted: Vec<FileChange>,
}

#[derive(Debug, Clone, Serialize)]
pub struct BranchInfo {
    pub name: String,
    pub upstream: Option<String>,
    pub head: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct HistoryEntry {
    pub graph: String,
    pub hash: String,
    pub author: String,
    pub author_email: String,
    pub date: String,
    pub subject: String,
    pub decorations: String,
    pub refs: Vec<HistoryRef>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum HistoryRefKind {
    Head,
    LocalBranch,
    RemoteBranch,
    Tag,
    Other,
}

#[derive(Debug, Clone, Serialize)]
pub struct HistoryRef {
    pub name: String,
    pub kind: HistoryRefKind,
    pub current: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct FileChange {
    pub path: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct CommitDetails {
    pub hash: String,
    pub short_hash: String,
    pub subject: String,
    pub body: String,
    pub author: String,
    pub author_email: String,
    pub date: String,
    pub parents: Vec<String>,
    pub refs: Vec<HistoryRef>,
    pub files: Vec<CommitFileChange>,
    pub changed_files: usize,
    pub additions: usize,
    pub deletions: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct CommitFileChange {
    pub path: String,
    pub status: String,
    pub additions: usize,
    pub deletions: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct ConflictFile {
    pub path: String,
    pub chunks: Vec<ConflictChunk>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ConflictChunk {
    Context {
        text: String,
        start_line: usize,
    },
    Conflict {
        start_line: usize,
        ours: String,
        theirs: String,
        base: Option<String>,
        result: String,
    },
}

pub fn validate_repo(path: &str) -> Result<()> {
    Repository::open(path)
        .map(|_| ())
        .with_context(|| format!("{path} is not a Git working tree"))
}

pub fn load_snapshot(path: &str, options: SnapshotOptions) -> Result<RepoSnapshot> {
    validate_repo(path)?;
    let status_output = run_git(
        Some(path),
        &GitIdentity::default(),
        ["status", "--porcelain=v1", "--branch"],
    )?;
    let branches_output = run_git(
        Some(path),
        &GitIdentity::default(),
        [
            "for-each-ref",
            "--sort=-committerdate",
            "--format=%(HEAD)%09%(refname:short)%09%(upstream:short)",
            "refs/heads",
        ],
    )?;
    let history_output = run_git(
        Some(path),
        &GitIdentity::default(),
        [
            "log",
            "--graph",
            "--decorate=short",
            "--date=short",
            "--all",
            "-n",
            &options.commit_limit.max(50).min(5000).to_string(),
            "--pretty=format:%x1f%h%x1f%an%x1f%ae%x1f%ad%x1f%s%x1f%d",
        ],
    )?;

    let mut snapshot = RepoSnapshot::default();
    parse_status(&status_output, &mut snapshot);
    snapshot.branches = parse_branches(&branches_output);
    snapshot.history = parse_history(&history_output);
    Ok(snapshot)
}

pub fn load_commit_details(path: &str, commit_hash: &str) -> Result<CommitDetails> {
    validate_repo(path)?;

    let metadata_output = run_git(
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
    let file_output = run_git(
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
    let status_output = run_git(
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

pub fn fetch(
    path: &str,
    identity: &GitIdentity,
    options: SnapshotOptions,
    auto_prune: bool,
) -> Result<RepoSnapshot> {
    let args = if auto_prune {
        vec!["fetch", "--all", "--prune"]
    } else {
        vec!["fetch", "--all"]
    };
    let mut command = build_git_command(Some(path), identity);
    command.args(args);
    run_command(command, "git fetch")?;
    load_snapshot(path, options)
}

pub fn push(path: &str, identity: &GitIdentity, options: SnapshotOptions) -> Result<RepoSnapshot> {
    run_git(Some(path), identity, ["push"])?;
    load_snapshot(path, options)
}

pub fn stage_all(
    path: &str,
    _identity: &GitIdentity,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let repo = Repository::open(path)?;
    let mut index = repo.index()?;
    index.add_all(["*"], git2::IndexAddOption::DEFAULT, None)?;
    index.write()?;
    load_snapshot(path, options)
}

pub fn stage_file(
    path: &str,
    _identity: &GitIdentity,
    file: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let repo = Repository::open(path)?;
    let mut index = repo.index()?;
    index.add_path(Path::new(file))?;
    index.write()?;
    load_snapshot(path, options)
}

pub fn unstage_file(
    path: &str,
    _identity: &GitIdentity,
    file: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let repo = Repository::open(path)?;
    let head = repo.head()?;
    let head_commit = repo.find_commit(head.target().ok_or_else(|| anyhow!("No HEAD commit"))?)?;
    let head_tree = head_commit.tree()?;
    let mut index = repo.index()?;
    let file_path = Path::new(file);
    
    // Get the entry from HEAD tree and convert to index entry
    if let Ok(tree_entry) = head_tree.get_path(file_path) {
        let object = tree_entry.to_object(&repo)?;
        if let Some(blob) = object.as_blob() {
            let index_entry = git2::IndexEntry {
                ctime: git2::IndexTime::new(0, 0),
                mtime: git2::IndexTime::new(0, 0),
                dev: 0,
                ino: 0,
                mode: tree_entry.filemode() as u32,
                uid: 0,
                gid: 0,
                file_size: blob.content().len() as u32,
                id: blob.id(),
                flags: 0,
                flags_extended: 0,
                path: file.as_bytes().to_vec(),
            };
            index.add(&index_entry)?;
        }
    } else {
        index.remove_path(file_path)?;
    }
    index.write()?;
    load_snapshot(path, options)
}

pub fn checkout_branch(
    path: &str,
    _identity: &GitIdentity,
    branch: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let repo = Repository::open(path)?;

    // Find the branch reference
    let ref_name = if branch.starts_with("refs/heads/") {
        branch.to_string()
    } else {
        format!("refs/heads/{}", branch)
    };

    let reference = repo.find_reference(&ref_name)?;
    let commit = repo.find_commit(reference.target().ok_or_else(|| anyhow!("No branch target"))?)?;

    // Checkout the tree
    let tree = commit.tree()?;
    let tree_object = tree.as_object();
    repo.checkout_tree(tree_object, Some(git2::build::CheckoutBuilder::new().force()))?;

    // Move HEAD to the branch
    repo.set_head(&ref_name)?;

    load_snapshot(path, options)
}

pub fn create_branch(
    path: &str,
    _identity: &GitIdentity,
    branch: &str,
    start_point: Option<&str>,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let repo = Repository::open(path)?;

    // Get the start point commit
    let start_ref = start_point.filter(|s| !s.trim().is_empty()).unwrap_or("HEAD");
    let object = repo.revparse_single(start_ref)?;
    let commit = object.peel_to_commit()?;

    // Create the branch
    let new_branch = repo.branch(branch, &commit, false)?;
    let branch_ref = new_branch.get().name().ok_or_else(|| anyhow!("Invalid branch name"))?;

    // Checkout the new branch
    let tree = commit.tree()?;
    let tree_object = tree.as_object();
    repo.checkout_tree(tree_object, Some(git2::build::CheckoutBuilder::new().force()))?;
    repo.set_head(branch_ref)?;

    load_snapshot(path, options)
}

pub fn checkout_commit(
    path: &str,
    _identity: &GitIdentity,
    commit_hash: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let repo = Repository::open(path)?;

    // Find the commit
    let object = repo.revparse_single(commit_hash)?;
    let commit = object.peel_to_commit()?;

    // Checkout the tree (detached HEAD)
    let tree = commit.tree()?;
    let tree_object = tree.as_object();
    repo.checkout_tree(tree_object, Some(git2::build::CheckoutBuilder::new().force()))?;

    // Set detached HEAD
    repo.set_head_detached(commit.id())?;

    load_snapshot(path, options)
}

pub fn commit(
    path: &str,
    identity: &GitIdentity,
    summary: &str,
    description: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let repo = Repository::open(path)?;
    let mut index = repo.index()?;
    let tree_id = index.write_tree()?;
    let tree = repo.find_tree(tree_id)?;

    // Get parent commit (HEAD) - we need to keep it alive for the reference
    let head_commit = match repo.head() {
        Ok(head) => {
            let commit_id = head.target().ok_or_else(|| anyhow!("No HEAD target"))?;
            Some(repo.find_commit(commit_id)?)
        }
        Err(_) => None, // Initial commit has no parents
    };

    // Build commit message
    let message = if description.trim().is_empty() {
        summary.to_owned()
    } else {
        format!("{}\n\n{}", summary, description)
    };

    // Create signatures
    let author = if !identity.author_name.trim().is_empty() && !identity.author_email.trim().is_empty() {
        Signature::new(&identity.author_name, &identity.author_email, &git2::Time::new(0, 0))?
    } else {
        repo.signature()?
    };
    let committer = author.clone();

    // Create the commit with parent references
    let parent_refs: Vec<&git2::Commit> = match &head_commit {
        Some(commit) => vec![commit],
        None => vec![],
    };
    
    let commit_id = repo.commit(
        Some("HEAD"),
        &author,
        &committer,
        &message,
        &tree,
        &parent_refs,
    )?;

    // Update HEAD reference
    repo.set_head_detached(commit_id)?;

    load_snapshot(path, options)
}

pub fn clone_repo(url: &str, destination: &str, identity: &GitIdentity) -> Result<()> {
    let destination_path = Path::new(destination);
    let parent = destination_path
        .parent()
        .ok_or_else(|| anyhow!("Unable to determine parent folder for {destination}"))?;
    let mut command = build_git_command(None, identity);
    command
        .current_dir(parent)
        .arg("clone")
        .arg(url)
        .arg(destination);
    run_command(command, "git clone")?;
    Ok(())
}

pub fn init_repo(destination: &str, _identity: &GitIdentity, default_branch_name: &str) -> Result<()> {
    fs::create_dir_all(destination)
        .with_context(|| format!("Unable to create repository directory {destination}"))?;
    let mut opts = git2::RepositoryInitOptions::new();
    opts.initial_head(default_branch_name.trim().trim_end_matches('/'));
    Repository::init_opts(destination, &opts)?;
    Ok(())
}

pub fn read_repo_config_value(path: &str, key: &str) -> Result<Option<String>> {
    let repo = Repository::open(path)?;
    let config = repo.config()?;
    match config.get_string(key) {
        Ok(value) => {
            let trimmed = value.trim().to_owned();
            if trimmed.is_empty() {
                Ok(None)
            } else {
                Ok(Some(trimmed))
            }
        }
        Err(e) => {
            if e.code() == ErrorCode::NotFound {
                Ok(None)
            } else {
                Err(e.into())
            }
        }
    }
}

pub fn load_conflict_file(repo_path: &str, file_path: &str) -> Result<ConflictFile> {
    let absolute_path = Path::new(repo_path).join(file_path);
    let raw = fs::read_to_string(&absolute_path)
        .with_context(|| format!("Unable to read conflicted file {}", absolute_path.display()))?;

    parse_conflict_file(file_path, &raw)
}

pub fn save_conflict_resolution(
    path: &str,
    _identity: &GitIdentity,
    file_path: &str,
    resolved_content: &str,
    stage_after: bool,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let absolute_path = Path::new(path).join(file_path);
    fs::write(&absolute_path, resolved_content)
        .with_context(|| format!("Unable to write resolved file {}", absolute_path.display()))?;

    if stage_after {
        let repo = Repository::open(path)?;
        let mut index = repo.index()?;
        index.add_path(Path::new(file_path))?;
        index.write()?;
    }

    load_snapshot(path, options)
}

pub fn resolve_conflict_side(
    path: &str,
    _identity: &GitIdentity,
    file_path: &str,
    side: ConflictSide,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let repo = Repository::open(path)?;
    let head = repo.head()?;
    let head_commit = repo.find_commit(head.target().ok_or_else(|| anyhow!("No HEAD commit"))?)?;
    let their_ref = repo.find_reference("MERGE_HEAD")?;
    let their_commit = repo.find_commit(their_ref.target().ok_or_else(|| anyhow!("No MERGE_HEAD"))?)?;
    let file_path_obj = Path::new(file_path);
    let blob_id = match side {
        ConflictSide::Ours => {
            let tree = head_commit.tree()?;
            tree.get_path(file_path_obj)?.id()
        }
        ConflictSide::Theirs => {
            let tree = their_commit.tree()?;
            tree.get_path(file_path_obj)?.id()
        }
    };
    let blob = repo.find_blob(blob_id)?;
    fs::write(Path::new(path).join(file_path_obj), blob.content())
        .with_context(|| format!("Unable to write resolved file {}", file_path))?;
    let mut index = repo.index()?;
    index.add_path(file_path_obj)?;
    index.write()?;
    load_snapshot(path, options)
}

fn parse_conflict_file(path: &str, raw: &str) -> Result<ConflictFile> {
    let lines: Vec<&str> = raw.lines().collect();
    let mut chunks = Vec::new();
    let mut index = 0usize;
    let mut context_buffer = String::new();
    let mut context_start = 1usize;
    let mut line_number = 1usize;

    while index < lines.len() {
        let line = lines[index];
        if line.starts_with("<<<<<<< ") {
            if !context_buffer.is_empty() {
                chunks.push(ConflictChunk::Context {
                    text: context_buffer.clone(),
                    start_line: context_start,
                });
                context_buffer.clear();
            }

            let conflict_start = line_number;
            index += 1;
            line_number += 1;

            let mut ours = String::new();
            let mut theirs = String::new();
            let mut base = String::new();
            let mut reading = "ours";
            let mut saw_separator = false;
            let mut saw_base = false;

            while index < lines.len() {
                let current = lines[index];
                if current.starts_with("||||||| ") {
                    reading = "base";
                    saw_base = true;
                    index += 1;
                    line_number += 1;
                    continue;
                }
                if current == "=======" {
                    reading = "theirs";
                    saw_separator = true;
                    index += 1;
                    line_number += 1;
                    continue;
                }
                if current.starts_with(">>>>>>> ") {
                    index += 1;
                    line_number += 1;
                    break;
                }

                match reading {
                    "ours" => {
                        ours.push_str(current);
                        ours.push('\n');
                    }
                    "base" => {
                        base.push_str(current);
                        base.push('\n');
                    }
                    "theirs" => {
                        theirs.push_str(current);
                        theirs.push('\n');
                    }
                    _ => {}
                }

                index += 1;
                line_number += 1;
            }

            if !saw_separator {
                return Err(anyhow!("Malformed conflict markers in {path}"));
            }

            chunks.push(ConflictChunk::Conflict {
                start_line: conflict_start,
                ours: ours.clone(),
                theirs: theirs.clone(),
                base: if saw_base { Some(base) } else { None },
                result: ours,
            });
            context_start = line_number;
            continue;
        }

        if context_buffer.is_empty() {
            context_start = line_number;
        }
        context_buffer.push_str(line);
        context_buffer.push('\n');
        index += 1;
        line_number += 1;
    }

    if !context_buffer.is_empty() {
        chunks.push(ConflictChunk::Context {
            text: context_buffer,
            start_line: context_start,
        });
    }

    Ok(ConflictFile {
        path: path.to_owned(),
        chunks,
    })
}

fn parse_status(output: &str, snapshot: &mut RepoSnapshot) {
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

        let path = line[3..].trim().to_owned();
        if code.contains('U') {
            snapshot.conflicted.push(FileChange {
                path,
                status: "Conflict".to_owned(),
            });
            continue;
        }

        let staged = matches!(code.as_bytes()[0] as char, 'M' | 'A' | 'D' | 'R' | 'C');
        let unstaged = code == "??" || matches!(code.as_bytes()[1] as char, 'M' | 'D');

        if staged {
            snapshot.staged.push(FileChange {
                path: path.clone(),
                status: describe_change(code),
            });
        }

        if unstaged {
            snapshot.unstaged.push(FileChange {
                path,
                status: describe_change(code),
            });
        }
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
            let upstream = parts
                .next()
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_owned);

            Some(BranchInfo {
                name,
                upstream,
                head,
            })
        })
        .collect()
}

fn parse_history(output: &str) -> Vec<HistoryEntry> {
    output
        .lines()
        .filter_map(|line| {
            let mut parts = line.split('\x1f');
            let graph = parts.next()?.to_owned();
            let hash = parts.next()?.to_owned();
            let author = parts.next()?.to_owned();
            let author_email = parts.next()?.to_owned();
            let date = parts.next()?.to_owned();
            let subject = parts.next()?.to_owned();
            let decorations = parts.next().unwrap_or_default().trim().to_owned();
            let refs = parse_refs(&decorations);

            Some(HistoryEntry {
                graph,
                hash,
                author,
                author_email,
                date,
                subject,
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
    let refs = parse_refs(&decorations);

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

fn parse_refs(decorations: &str) -> Vec<HistoryRef> {
    let trimmed = decorations
        .trim()
        .trim_start_matches('(')
        .trim_end_matches(')')
        .trim();
    if trimmed.is_empty() {
        return Vec::new();
    }

    let mut refs = Vec::new();
    for token in trimmed.split(',').map(str::trim).filter(|token| !token.is_empty()) {
        if let Some((left, right)) = token.split_once(" -> ") {
            if left == "HEAD" {
                refs.push(HistoryRef {
                    name: right.trim().to_owned(),
                    kind: classify_ref(right.trim()),
                    current: true,
                });
                continue;
            }

            if left.ends_with("/HEAD") {
                refs.push(HistoryRef {
                    name: right.trim().to_owned(),
                    kind: classify_ref(right.trim()),
                    current: false,
                });
                continue;
            }
        }

        refs.push(HistoryRef {
            name: token.to_owned(),
            kind: classify_ref(token),
            current: false,
        });
    }

    refs
}

fn classify_ref(token: &str) -> HistoryRefKind {
    if token == "HEAD" {
        HistoryRefKind::Head
    } else if let Some(rest) = token.strip_prefix("tag: ") {
        if !rest.trim().is_empty() {
            HistoryRefKind::Tag
        } else {
            HistoryRefKind::Other
        }
    } else if token.contains('/') {
        HistoryRefKind::RemoteBranch
    } else if token.chars().all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.')) {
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

fn run_git<const N: usize>(
    repo_path: Option<&str>,
    identity: &GitIdentity,
    args: [&str; N],
) -> Result<String> {
    let mut command = build_git_command(repo_path, identity);
    command.args(args);
    run_command(command, "git")
}

fn build_git_command(repo_path: Option<&str>, identity: &GitIdentity) -> Command {
    let mut command = Command::new("git");
    if let Some(repo_path) = repo_path {
        command.arg("-C").arg(repo_path);
    }

    if !identity.author_name.trim().is_empty() {
        command.env("GIT_AUTHOR_NAME", identity.author_name.trim());
        command.env("GIT_COMMITTER_NAME", identity.author_name.trim());
        command
            .arg("-c")
            .arg(format!("user.name={}", identity.author_name.trim()));
    }

    if !identity.author_email.trim().is_empty() {
        command.env("GIT_AUTHOR_EMAIL", identity.author_email.trim());
        command.env("GIT_COMMITTER_EMAIL", identity.author_email.trim());
        command
            .arg("-c")
            .arg(format!("user.email={}", identity.author_email.trim()));
    }

    if !identity.ssh_command.trim().is_empty() {
        command.env("GIT_SSH_COMMAND", identity.ssh_command.trim());
    }

    command
}

fn run_command(mut command: Command, context_label: &str) -> Result<String> {
    let output = command
        .output()
        .with_context(|| format!("Failed to execute {context_label}"))?;

    if output.status.success() {
        let stdout = String::from_utf8_lossy(&output.stdout).to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).to_string();
        let combined = [stdout.trim(), stderr.trim()]
            .into_iter()
            .filter(|part| !part.is_empty())
            .collect::<Vec<_>>()
            .join("\n");
        Ok(combined)
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_owned();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_owned();
        let message = if stderr.is_empty() { stdout } else { stderr };
        Err(anyhow!("{context_label} failed: {message}"))
    }
}
