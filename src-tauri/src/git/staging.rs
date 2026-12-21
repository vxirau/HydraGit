use super::history::{StatusEntry, read_status};
use super::runner::{read_git, run_git, run_git_on_paths};
use super::utils::{ensure_no_symlinked_parent, ensure_repo_relative};
use crate::git::{ConflictChunk, ConflictFile, ConflictSide, GitIdentity, RepoSnapshot, SnapshotOptions};
use anyhow::{Context, Result, anyhow, bail};
use git2::Repository;
use std::fs;
use std::io::{ErrorKind, Write};
use std::path::Path;

pub fn stage_all(
    path: &str,
    identity: &GitIdentity,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    run_git(path, identity, &["add", "-A"])?;
    super::history::load_snapshot(path, options)
}

pub fn stage_paths(
    path: &str,
    identity: &GitIdentity,
    files: &[String],
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    ensure_paths(files)?;
    if !files.is_empty() {
        run_git_on_paths(path, identity, &["add"], files)?;
    }
    super::history::load_snapshot(path, options)
}

pub fn unstage_paths(
    path: &str,
    identity: &GitIdentity,
    files: &[String],
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    ensure_paths(files)?;
    let entries = selected_entries(path, files)?;
    let mut targets = files.to_vec();
    // A staged rename is a deletion plus an addition; undo both halves.
    // The source of a copy is untouched, so it stays out of this.
    targets.extend(
        entries
            .into_iter()
            .filter(|entry| entry.index == 'R')
            .filter_map(|entry| entry.old_path),
    );

    if !targets.is_empty() {
        if has_commits(path)? {
            run_git_on_paths(path, identity, &["restore", "--staged"], &targets)?;
        } else {
            run_git_on_paths(
                path,
                identity,
                &["rm", "--cached", "-r", "-f", "--ignore-unmatch"],
                &targets,
            )?;
        }
    }
    super::history::load_snapshot(path, options)
}

/// Discards changes in the given files.
///
/// `staged` says which list the user acted on. Discarding from the unstaged
/// list keeps whatever is already staged for the same file.
pub fn discard_paths(
    path: &str,
    identity: &GitIdentity,
    files: &[String],
    staged: bool,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    ensure_paths(files)?;
    let entries = selected_entries(path, files)?;
    if entries.iter().any(StatusEntry::is_conflicted) {
        bail!("Resolve the conflict before discarding changes");
    }

    if staged {
        discard_staged(path, identity, entries)?;
    } else {
        discard_unstaged(path, identity, entries)?;
    }
    super::history::load_snapshot(path, options)
}

fn discard_staged(path: &str, identity: &GitIdentity, entries: Vec<StatusEntry>) -> Result<()> {
    let mut restore = Vec::new();
    let mut remove = Vec::new();
    for entry in entries {
        match entry.index {
            // The file does not exist in the last commit, so there is nothing to
            // restore it to.
            'A' | 'C' => remove.push(entry.path),
            'R' => {
                if let Some(old_path) = entry.old_path {
                    // Renaming `Readme` to `readme` keeps one file on many disks.
                    if !old_path.eq_ignore_ascii_case(&entry.path) {
                        ensure_vacant(path, &old_path)?;
                    }
                    restore.push(old_path);
                }
                remove.push(entry.path);
            }
            'D' => {
                ensure_vacant(path, &entry.path)?;
                restore.push(entry.path);
            }
            ' ' | '?' => {}
            _ => restore.push(entry.path),
        }
    }
    ensure_no_submodules(path, &remove)?;

    if !remove.is_empty() {
        run_git_on_paths(path, identity, &["rm", "-f", "--quiet"], &remove)?;
    }
    if !restore.is_empty() {
        run_git_on_paths(
            path,
            identity,
            &["restore", "--source=HEAD", "--staged", "--worktree"],
            &restore,
        )?;
    }
    Ok(())
}

fn discard_unstaged(path: &str, identity: &GitIdentity, entries: Vec<StatusEntry>) -> Result<()> {
    let mut untracked = Vec::new();
    let mut restore = Vec::new();
    // Files added with `git add --intent-to-add`: Git knows the name, but has no
    // content to go back to.
    let mut remove = Vec::new();
    for entry in entries {
        match entry.worktree {
            '?' => {
                if Path::new(path).join(&entry.path).join(".git").exists() {
                    bail!(
                        "{} is a separate Git repository. Delete it yourself if you no longer need it",
                        entry.path
                    );
                }
                untracked.push(entry.path);
            }
            'D' => {
                ensure_vacant(path, &entry.path)?;
                restore.push(entry.path);
            }
            'A' | 'C' => remove.push(entry.path),
            'R' => {
                if let Some(old_path) = entry.old_path {
                    if !old_path.eq_ignore_ascii_case(&entry.path) {
                        ensure_vacant(path, &old_path)?;
                    }
                    restore.push(old_path);
                }
                remove.push(entry.path);
            }
            ' ' => {}
            _ => restore.push(entry.path),
        }
    }
    ensure_no_submodules(path, &remove)?;

    if !remove.is_empty() {
        run_git_on_paths(path, identity, &["rm", "-f", "--quiet"], &remove)?;
    }
    if !restore.is_empty() {
        run_git_on_paths(path, identity, &["restore", "--worktree"], &restore)?;
    }
    for file in untracked {
        let target = Path::new(path).join(&file);
        let removed = match fs::symlink_metadata(&target) {
            Ok(metadata) if metadata.is_dir() => fs::remove_dir_all(&target),
            Ok(_) => fs::remove_file(&target),
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
            Err(error) => Err(error),
        };
        removed.with_context(|| format!("Unable to remove {file}"))?;
    }
    Ok(())
}

/// Restoring a deleted file writes to its old path. Git clears whatever took that
/// place first, including a whole folder of new files.
fn ensure_vacant(repo: &str, file: &str) -> Result<()> {
    let repo = Path::new(repo);
    for (depth, candidate) in Path::new(file).ancestors().enumerate() {
        if candidate.as_os_str().is_empty() {
            break;
        }
        let Ok(metadata) = fs::symlink_metadata(repo.join(candidate)) else {
            continue;
        };
        if depth == 0 || !metadata.is_dir() {
            bail!(
                "Restoring {file} would replace {}, which is not part of this change. Move it away first",
                candidate.display()
            );
        }
    }
    Ok(())
}

/// Removing a submodule deletes its checkout, with any work that was only there.
fn ensure_no_submodules(repo: &str, files: &[String]) -> Result<()> {
    match files
        .iter()
        .find(|file| Path::new(repo).join(file).join(".git").exists())
    {
        Some(file) => bail!("{file} is a submodule. Unstage it, or remove it from the command line"),
        None => Ok(()),
    }
}

pub fn ignore_path(
    path: &str,
    file: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    ensure_repo_relative(file)?;
    // Ignore rules do nothing for tracked files. Untracking them here would stage a
    // deletion that removes the file for everyone else.
    if !read_git(path, &["ls-files", "-z", "--", file])?.is_empty() {
        bail!("{file} is already tracked by Git, so ignoring it has no effect");
    }
    // A link to a folder is not a folder to Git.
    let is_directory = fs::symlink_metadata(Path::new(path).join(file))
        .is_ok_and(|metadata| metadata.is_dir());
    let pattern = ignore_pattern(file, is_directory)?;

    let gitignore_path = Path::new(path).join(".gitignore");
    // Work on bytes and append, so an unusual encoding is never rewritten.
    let existing = match fs::read(&gitignore_path) {
        Ok(existing) => existing,
        Err(error) if error.kind() == ErrorKind::NotFound => Vec::new(),
        Err(error) => {
            return Err(error)
                .with_context(|| format!("Unable to read {}", gitignore_path.display()));
        }
    };
    let already_ignored = existing
        .split(|byte| *byte == b'\n')
        .any(|line| line.strip_suffix(b"\r").unwrap_or(line) == pattern.as_bytes());

    if !already_ignored {
        let separator = if existing.is_empty() || existing.ends_with(b"\n") {
            ""
        } else {
            "\n"
        };
        fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&gitignore_path)
            .and_then(|mut gitignore| gitignore.write_all(format!("{separator}{pattern}\n").as_bytes()))
            .with_context(|| format!("Unable to update {}", gitignore_path.display()))?;
    }

    super::history::load_snapshot(path, options)
}

/// A pattern that matches exactly this path: anchored to the repository root,
/// with glob characters escaped.
fn ignore_pattern(file: &str, is_directory: bool) -> Result<String> {
    if file.contains(['\n', '\r']) {
        bail!("File names with line breaks cannot be added to .gitignore");
    }
    let mut pattern = String::from("/");
    for character in file.trim_end_matches('/').chars() {
        if matches!(character, '\\' | '*' | '?' | '[') {
            pattern.push('\\');
        }
        pattern.push(character);
    }
    if is_directory {
        pattern.push('/');
    } else if pattern.ends_with(' ') {
        pattern.insert(pattern.len() - 1, '\\');
    }
    Ok(pattern)
}

pub fn stash(path: &str, identity: &GitIdentity, options: SnapshotOptions) -> Result<RepoSnapshot> {
    if read_status(path)?.is_empty() {
        bail!("There are no changes to stash");
    }
    run_git(
        path,
        identity,
        &[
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
    let before = read_status(path)?;
    // `--index` brings staged changes back as staged. Git refuses it, without
    // touching anything, when they no longer apply.
    if let Err(error) = run_git(path, identity, &["stash", "pop", "--index"]) {
        if read_status(path)? != before {
            return Err(error);
        }
        run_git(path, identity, &["stash", "pop"])?;
    }
    super::history::load_snapshot(path, options)
}

pub fn load_conflict_file(repo_path: &str, file_path: &str) -> Result<ConflictFile> {
    ensure_repo_relative(file_path)?;
    let bytes = match fs::read(Path::new(repo_path).join(file_path)) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == ErrorKind::NotFound => {
            bail!("{file_path} was deleted on one side. Keep the current or the incoming version")
        }
        Err(error) => {
            return Err(error).with_context(|| format!("Unable to read {file_path}"));
        }
    };
    let fingerprint = fingerprint(&bytes)?;
    let raw = String::from_utf8(bytes).map_err(|_| {
        anyhow!("{file_path} is not a text file. Keep the current or the incoming version")
    })?;
    parse_conflict_file(file_path, &raw, fingerprint)
}

fn fingerprint(content: &[u8]) -> Result<String> {
    Ok(git2::Oid::hash_object(git2::ObjectType::Blob, content)?.to_string())
}

pub struct Resolution<'a> {
    pub file_path: &'a str,
    pub content: &'a str,
    pub fingerprint: &'a str,
    pub stage: bool,
}

pub fn save_conflict_resolution(
    path: &str,
    identity: &GitIdentity,
    resolution: &Resolution<'_>,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let file_path = resolution.file_path;
    ensure_repo_relative(file_path)?;
    ensure_no_symlinked_parent(path, file_path)?;
    if !unmerged_entries(path)?.iter().any(|entry| entry.path == file_path) {
        bail!("{file_path} is no longer conflicted. Refresh the repository.");
    }

    let absolute_path = Path::new(path).join(file_path);
    if fs::symlink_metadata(&absolute_path).is_ok_and(|metadata| metadata.is_symlink()) {
        bail!("{file_path} is a symbolic link. Keep the current or the incoming version");
    }
    let current = fs::read(&absolute_path).with_context(|| format!("Unable to read {file_path}"))?;
    if fingerprint(&current)? != resolution.fingerprint {
        bail!("{file_path} changed since you opened it. Close the resolver and open it again");
    }
    fs::write(&absolute_path, resolution.content)
        .with_context(|| format!("Unable to write {file_path}"))?;

    if resolution.stage {
        // `git add` applies the repository's filters (LFS, line endings).
        run_git_on_paths(path, identity, &["add"], &[file_path])?;
    }

    super::history::load_snapshot(path, options)
}

pub fn resolve_conflict_side(
    path: &str,
    identity: &GitIdentity,
    file_path: &str,
    side: ConflictSide,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    ensure_repo_relative(file_path)?;
    let conflict: Vec<UnmergedEntry> = unmerged_entries(path)?
        .into_iter()
        .filter(|entry| entry.path == file_path)
        .collect();
    if conflict.is_empty() {
        bail!("{file_path} is no longer conflicted. Refresh the repository.");
    }
    let (stage, flag) = match side {
        ConflictSide::Ours => ("2", "--ours"),
        ConflictSide::Theirs => ("3", "--theirs"),
    };
    // Read the conflict stages, which also exist for stash/rebase conflicts.
    match conflict.iter().find(|entry| entry.stage == stage) {
        // `git add` would record whatever commit the submodule has checked out.
        Some(entry) if entry.mode == SUBMODULE_MODE => {
            let entry = format!("{SUBMODULE_MODE},{},{file_path}", entry.object);
            run_git(path, identity, &["update-index", "--add", "--cacheinfo", &entry])?;
        }
        Some(_) => {
            run_git_on_paths(path, identity, &["checkout", flag], &[file_path])?;
            run_git_on_paths(path, identity, &["add"], &[file_path])?;
        }
        // An absent side means the selected resolution is a deletion.
        None => {
            run_git_on_paths(path, identity, &["rm", "--quiet"], &[file_path])?;
        }
    }
    super::history::load_snapshot(path, options)
}

const SUBMODULE_MODE: &str = "160000";

pub struct UnmergedEntry {
    mode: String,
    object: String,
    stage: String,
    pub path: String,
}

/// Conflicted index entries. Read through Git, because libgit2 cannot open the
/// index of sparse or split-index repositories.
pub fn unmerged_entries(path: &str) -> Result<Vec<UnmergedEntry>> {
    let output = read_git(path, &["ls-files", "--unmerged", "-z", "--full-name"])?;
    Ok(output
        .split('\0')
        .filter_map(|record| {
            let (info, path) = record.split_once('\t')?;
            let mut fields = info.split(' ').map(str::to_owned);
            Some(UnmergedEntry {
                mode: fields.next()?,
                object: fields.next()?,
                stage: fields.next()?,
                path: path.to_owned(),
            })
        })
        .collect())
}

fn ensure_paths(files: &[String]) -> Result<()> {
    files.iter().try_for_each(|file| ensure_repo_relative(file))
}

fn has_commits(path: &str) -> Result<bool> {
    Ok(Repository::open(path)?.head().is_ok())
}

fn selected_entries(path: &str, files: &[String]) -> Result<Vec<StatusEntry>> {
    let selected: std::collections::HashSet<&str> = files.iter().map(String::as_str).collect();
    Ok(read_status(path)?
        .into_iter()
        .filter(|entry| selected.contains(entry.path.as_str()))
        .collect())
}

/// Splits a conflicted file into context and conflict chunks.
///
/// Lines keep their original endings, so concatenating the context chunks and
/// the chosen sides reproduces the rest of the file byte for byte.
fn parse_conflict_file(path: &str, raw: &str, fingerprint: String) -> Result<ConflictFile> {
    enum Side {
        Ours,
        Base,
        Theirs,
    }

    let is_marker = |line: &str, marker: &str| {
        let line = line.trim_end_matches(['\r', '\n']);
        line == marker || line.strip_prefix(marker).is_some_and(|rest| rest.starts_with(' '))
    };
    let malformed = || anyhow!("Malformed conflict markers in {path}");

    let mut chunks = Vec::new();
    let mut context = String::new();
    let mut context_start = 1usize;
    let mut lines = raw.split_inclusive('\n').enumerate();

    while let Some((index, line)) = lines.next() {
        if !is_marker(line, "<<<<<<<") {
            if context.is_empty() {
                context_start = index + 1;
            }
            context.push_str(line);
            continue;
        }

        if !context.is_empty() {
            chunks.push(ConflictChunk::Context {
                text: std::mem::take(&mut context),
                start_line: context_start,
            });
        }

        let mut side = Side::Ours;
        let (mut ours, mut theirs) = (String::new(), String::new());
        let mut base: Option<String> = None;
        loop {
            let (_, line) = lines.next().ok_or_else(malformed)?;
            // Only look for the marker that can come next: "=======" is also a
            // valid Markdown heading underline inside the incoming text.
            match side {
                Side::Ours if is_marker(line, "|||||||") => {
                    base = Some(String::new());
                    side = Side::Base;
                }
                Side::Ours | Side::Base if is_marker(line, "=======") => side = Side::Theirs,
                Side::Theirs if is_marker(line, ">>>>>>>") => break,
                Side::Ours => ours.push_str(line),
                Side::Base => base.get_or_insert_default().push_str(line),
                Side::Theirs => theirs.push_str(line),
            }
        }

        chunks.push(ConflictChunk::Conflict {
            start_line: index + 1,
            result: ours.clone(),
            ours,
            theirs,
            base,
        });
    }

    if !context.is_empty() {
        chunks.push(ConflictChunk::Context {
            text: context,
            start_line: context_start,
        });
    }

    Ok(ConflictFile {
        path: path.to_owned(),
        fingerprint,
        chunks,
    })
}
