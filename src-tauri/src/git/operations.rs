//! Multi-step Git operations that can stop halfway and need the user: merge,
//! rebase, cherry-pick, and revert.

use super::runner::{git_command, read_git, run_command, run_git};
use super::staging::unmerged_entries;
use super::utils::{ensure_clean_state, ensure_commit_hash};
use crate::git::{GitIdentity, RepoOperation, RepoSnapshot, SnapshotOptions};
use anyhow::{Context, Result, anyhow, bail};
use git2::{Repository, RepositoryState};

pub fn current_operation(repo: &Repository) -> Option<RepoOperation> {
    match repo.state() {
        RepositoryState::Clean => None,
        RepositoryState::Merge => Some(RepoOperation::Merge),
        RepositoryState::Rebase
        | RepositoryState::RebaseInteractive
        | RepositoryState::RebaseMerge => Some(RepoOperation::Rebase),
        RepositoryState::CherryPick | RepositoryState::CherryPickSequence => {
            Some(RepoOperation::CherryPick)
        }
        RepositoryState::Revert | RepositoryState::RevertSequence => Some(RepoOperation::Revert),
        RepositoryState::Bisect
        | RepositoryState::ApplyMailbox
        | RepositoryState::ApplyMailboxOrRebase => Some(RepoOperation::Other),
    }
}

fn subcommand(operation: RepoOperation) -> Result<&'static str> {
    match operation {
        RepoOperation::Merge => Ok("merge"),
        RepoOperation::Rebase => Ok("rebase"),
        RepoOperation::CherryPick => Ok("cherry-pick"),
        RepoOperation::Revert => Ok("revert"),
        RepoOperation::Other => bail!("Finish this operation from the command line"),
    }
}

pub fn abort_operation(
    path: &str,
    identity: &GitIdentity,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let operation = current_operation(&Repository::open(path)?)
        .ok_or_else(|| anyhow!("There is no operation to abort"))?;
    let name = subcommand(operation)?;
    run_git(path, identity, &[name, "--abort"])
        .with_context(|| format!("Unable to abort the {name}"))?;
    super::history::load_snapshot(path, options)
}

pub fn continue_operation(
    path: &str,
    identity: &GitIdentity,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let repo = Repository::open(path)?;
    let operation =
        current_operation(&repo).ok_or_else(|| anyhow!("There is no operation to continue"))?;
    let name = subcommand(operation)?;
    if !unmerged_entries(path)?.is_empty() {
        bail!("Resolve all conflicted files before continuing");
    }

    // A resolution that keeps the current version leaves nothing to commit. Git
    // stops there with "now empty", so move past that commit instead.
    let nothing_staged = || read_git(path, &["diff", "--cached", "--quiet"]).is_ok();
    let step = match operation {
        RepoOperation::CherryPick | RepoOperation::Revert if nothing_staged() => "--skip",
        _ => "--continue",
    };

    let mut command = git_command(Some(path), identity);
    // Accept the prepared message: there is no terminal to open an editor in.
    command.env("GIT_EDITOR", "true").args([name, step]);
    run_command(command).with_context(|| format!("Unable to continue the {name}"))?;
    super::history::load_snapshot(path, options)
}

pub fn cherry_pick(
    path: &str,
    identity: &GitIdentity,
    commit_hash: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    apply_commit(path, identity, "cherry-pick", commit_hash, options)
}

pub fn revert(
    path: &str,
    identity: &GitIdentity,
    commit_hash: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    apply_commit(path, identity, "revert", commit_hash, options)
}

fn apply_commit(
    path: &str,
    identity: &GitIdentity,
    name: &str,
    commit_hash: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    ensure_commit_hash(commit_hash)?;
    let repo = Repository::open(path)?;
    ensure_clean_state(&repo)?;
    let is_merge = repo
        .revparse_single(commit_hash)?
        .peel_to_commit()?
        .parent_count()
        > 1;

    let mut args = vec![name];
    if is_merge {
        // Relative to the branch the merge landed on.
        args.extend(["-m", "1"]);
    }
    if name == "revert" {
        args.push("--no-edit");
    }
    args.push(commit_hash);
    run_git(path, identity, &args).with_context(|| format!("Unable to {name} {commit_hash}"))?;
    super::history::load_snapshot(path, options)
}
