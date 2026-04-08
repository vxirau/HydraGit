use crate::git::{ConflictFile, ConflictSide, GitIdentity, RepoSnapshot, SnapshotOptions};
use anyhow::{anyhow, Context, Result};
use git2::Repository;
use std::fs;
use std::path::Path;

pub fn stage_all(
    path: &str,
    _identity: &GitIdentity,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let repo = Repository::open(path)?;
    let mut index = repo.index()?;
    index.add_all(["*"], git2::IndexAddOption::DEFAULT, None)?;
    index.write()?;
    super::history::load_snapshot(path, options)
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
    super::history::load_snapshot(path, options)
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
