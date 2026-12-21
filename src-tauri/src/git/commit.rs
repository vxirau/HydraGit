use super::runner::{git_command, run_command_with_input};
use super::staging::unmerged_entries;
use crate::git::{GitIdentity, RepoSnapshot, SnapshotOptions};
use anyhow::{Context, Result, bail};
use git2::{Repository, RepositoryState};
use std::fs;

/// Commits through the `git` executable so hooks, commit signing, and merge
/// bookkeeping behave exactly as they do in a terminal.
pub fn commit(
    path: &str,
    identity: &GitIdentity,
    summary: &str,
    description: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let summary = summary.trim();
    if summary.is_empty() {
        bail!("Commit summary is required");
    }

    let repo = Repository::open(path)?;
    if repo.head_detached().unwrap_or(false) {
        bail!("Cannot commit while HEAD is detached");
    }
    if !unmerged_entries(path)?.is_empty() {
        bail!("Resolve and stage all conflicted files before committing");
    }
    if !matches!(
        repo.state(),
        RepositoryState::Clean | RepositoryState::Merge
    ) {
        bail!("Another Git operation is in progress. Continue or abort it before creating a commit.");
    }

    let description = description.trim();
    let message = if description.is_empty() {
        summary.to_owned()
    } else {
        format!("{summary}\n\n{description}")
    };

    let mut command = git_command(Some(path), identity);
    // `whitespace` keeps lines starting with `#`, which are often issue numbers.
    command.args(["commit", "--cleanup=whitespace", "--file=-"]);
    run_command_with_input(command, message.as_bytes()).context("Commit failed")?;

    super::history::load_snapshot(path, options)
}

pub fn init_repo(destination: &str, default_branch_name: &str) -> Result<()> {
    fs::create_dir_all(destination)
        .with_context(|| format!("Unable to create repository directory {destination}"))?;
    let mut opts = git2::RepositoryInitOptions::new();
    opts.initial_head(default_branch_name.trim().trim_end_matches('/'));
    Repository::init_opts(destination, &opts)?;
    Ok(())
}
