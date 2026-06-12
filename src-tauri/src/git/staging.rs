use crate::git::{ConflictFile, ConflictSide, GitIdentity, RepoSnapshot, SnapshotOptions};
use anyhow::{Context, Result, anyhow};
use git2::Repository;
use std::fs;
use std::path::Path;

pub fn stage_all(
    path: &str,
    identity: &GitIdentity,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    super::utils::run_git(Some(path), identity, ["add", "-A"])?;
    super::history::load_snapshot(path, options)
}

pub fn stage_file(
    path: &str,
    identity: &GitIdentity,
    file: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    super::utils::run_git(Some(path), identity, ["add", "--", file])?;
    super::history::load_snapshot(path, options)
}

pub fn unstage_file(
    path: &str,
    identity: &GitIdentity,
    file: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let repo = Repository::open(path)?;
    if repo.head().is_ok() {
        super::utils::run_git(Some(path), identity, ["restore", "--staged", "--", file])?;
    } else {
        super::utils::run_git(
            Some(path),
            identity,
            ["rm", "--cached", "--ignore-unmatch", "--", file],
        )?;
    }
    super::history::load_snapshot(path, options)
}

pub fn discard_path(
    path: &str,
    identity: &GitIdentity,
    file: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let status = super::utils::run_git_readonly(
        Some(path),
        &GitIdentity::default(),
        ["status", "--porcelain=v1", "--", file],
    )?;
    let is_untracked = status.lines().any(|line| line.starts_with("??"));

    if is_untracked {
        let absolute_path = Path::new(path).join(file);
        if absolute_path.is_dir() {
            fs::remove_dir_all(&absolute_path)
                .with_context(|| format!("Unable to remove untracked folder {}", file))?;
        } else if absolute_path.exists() {
            fs::remove_file(&absolute_path)
                .with_context(|| format!("Unable to remove untracked file {}", file))?;
        }
    } else {
        super::utils::run_git(
            Some(path),
            identity,
            ["restore", "--staged", "--worktree", "--", file],
        )?;
    }

    super::history::load_snapshot(path, options)
}

pub fn ignore_path(
    path: &str,
    identity: &GitIdentity,
    file: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let pattern = if Path::new(path).join(file).is_dir() {
        format!("{}/", file.trim_end_matches('/'))
    } else {
        file.to_owned()
    };
    let gitignore_path = Path::new(path).join(".gitignore");
    let existing = fs::read_to_string(&gitignore_path).unwrap_or_default();
    let already_ignored = existing
        .lines()
        .map(str::trim)
        .any(|line| line == pattern || line == file);

    if !already_ignored {
        let prefix = if existing.is_empty() || existing.ends_with('\n') {
            ""
        } else {
            "\n"
        };
        fs::write(&gitignore_path, format!("{existing}{prefix}{pattern}\n"))
            .with_context(|| format!("Unable to update {}", gitignore_path.display()))?;
    }

    if Path::new(path).join(file).exists() {
        let _ = super::utils::run_git(
            Some(path),
            identity,
            ["rm", "--cached", "-r", "--ignore-unmatch", "--", file],
        );
    }

    super::history::load_snapshot(path, options)
}

pub fn stash(path: &str, identity: &GitIdentity, options: SnapshotOptions) -> Result<RepoSnapshot> {
    super::utils::run_git(
        Some(path),
        identity,
        [
            "stash",
            "push",
            "--include-untracked",
            "-m",
            "HydraGit stash",
        ],
    )?;
    super::history::load_snapshot(path, options)
}

pub fn pop_stash(
    path: &str,
    identity: &GitIdentity,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    super::utils::run_git(Some(path), identity, ["stash", "pop"])?;
    super::history::load_snapshot(path, options)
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

    super::history::load_snapshot(path, options)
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
    let their_commit =
        repo.find_commit(their_ref.target().ok_or_else(|| anyhow!("No MERGE_HEAD"))?)?;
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
    super::history::load_snapshot(path, options)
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
                chunks.push(super::ConflictChunk::Context {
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

            chunks.push(super::ConflictChunk::Conflict {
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
        chunks.push(super::ConflictChunk::Context {
            text: context_buffer,
            start_line: context_start,
        });
    }

    Ok(ConflictFile {
        path: path.to_owned(),
        chunks,
    })
}
