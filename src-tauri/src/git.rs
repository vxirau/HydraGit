use anyhow::{anyhow, Context, Result};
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
    pub date: String,
    pub subject: String,
    pub decorations: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct FileChange {
    pub path: String,
    pub status: String,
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
    let output = run_git(
        Some(path),
        &GitIdentity::default(),
        ["rev-parse", "--is-inside-work-tree"],
    )?;

    if output.trim() == "true" {
        Ok(())
    } else {
        Err(anyhow!("{path} is not a Git working tree"))
    }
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
            "--pretty=format:%x1f%h%x1f%an%x1f%ad%x1f%s%x1f%d",
        ],
    )?;

    let mut snapshot = RepoSnapshot::default();
    parse_status(&status_output, &mut snapshot);
    snapshot.branches = parse_branches(&branches_output);
    snapshot.history = parse_history(&history_output);
    Ok(snapshot)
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
    identity: &GitIdentity,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    run_git(Some(path), identity, ["add", "-A"])?;
    load_snapshot(path, options)
}

pub fn stage_file(
    path: &str,
    identity: &GitIdentity,
    file: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    run_git_path(Some(path), identity, &["add", "--"], file)?;
    load_snapshot(path, options)
}

pub fn unstage_file(
    path: &str,
    identity: &GitIdentity,
    file: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    run_git_path(Some(path), identity, &["restore", "--staged", "--"], file)?;
    load_snapshot(path, options)
}

pub fn checkout_branch(
    path: &str,
    identity: &GitIdentity,
    branch: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    run_git(Some(path), identity, ["checkout", branch])?;
    load_snapshot(path, options)
}

pub fn create_branch(
    path: &str,
    identity: &GitIdentity,
    branch: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    run_git(Some(path), identity, ["checkout", "-b", branch])?;
    load_snapshot(path, options)
}

pub fn commit(
    path: &str,
    identity: &GitIdentity,
    summary: &str,
    description: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let mut command = build_git_command(Some(path), identity);
    command.arg("commit").arg("-m").arg(summary);
    if !description.trim().is_empty() {
        command.arg("-m").arg(description);
    }
    run_command(command, "git commit")?;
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

pub fn init_repo(destination: &str, identity: &GitIdentity, default_branch_name: &str) -> Result<()> {
    fs::create_dir_all(destination)
        .with_context(|| format!("Unable to create repository directory {destination}"))?;
    if default_branch_name.trim().is_empty() {
        run_git(Some(destination), identity, ["init"])?;
    } else {
        let mut command = build_git_command(Some(destination), identity);
        command.arg("init").arg("-b").arg(default_branch_name.trim());
        run_command(command, "git init")?;
    }
    Ok(())
}

pub fn read_repo_config_value(path: &str, key: &str) -> Result<Option<String>> {
    let output = run_git(
        Some(path),
        &GitIdentity::default(),
        ["config", "--get", key],
    );
    match output {
        Ok(value) => {
            let trimmed = value.trim().to_owned();
            if trimmed.is_empty() {
                Ok(None)
            } else {
                Ok(Some(trimmed))
            }
        }
        Err(_) => Ok(None),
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
    identity: &GitIdentity,
    file_path: &str,
    resolved_content: &str,
    stage_after: bool,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let absolute_path = Path::new(path).join(file_path);
    fs::write(&absolute_path, resolved_content)
        .with_context(|| format!("Unable to write resolved file {}", absolute_path.display()))?;

    if stage_after {
        run_git_path(Some(path), identity, &["add", "--"], file_path)?;
    }

    load_snapshot(path, options)
}

pub fn resolve_conflict_side(
    path: &str,
    identity: &GitIdentity,
    file_path: &str,
    side: ConflictSide,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let side_flag = match side {
        ConflictSide::Ours => "--ours",
        ConflictSide::Theirs => "--theirs",
    };
    run_git_path(
        Some(path),
        identity,
        &["checkout", side_flag, "--"],
        file_path,
    )?;
    run_git_path(Some(path), identity, &["add", "--"], file_path)?;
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
            let date = parts.next()?.to_owned();
            let subject = parts.next()?.to_owned();
            let decorations = parts.next().unwrap_or_default().trim().to_owned();

            Some(HistoryEntry {
                graph,
                hash,
                author,
                date,
                subject,
                decorations,
            })
        })
        .collect()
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

fn run_git_path(
    repo_path: Option<&str>,
    identity: &GitIdentity,
    args: &[&str],
    path: &str,
) -> Result<String> {
    let mut command = build_git_command(repo_path, identity);
    command.args(args).arg(path);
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
