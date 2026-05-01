use crate::git::{GitIdentity, RepoSnapshot, SnapshotOptions};
use anyhow::Result;

pub fn checkout_branch(
    path: &str,
    identity: &GitIdentity,
    branch: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    super::utils::run_git(Some(path), identity, ["checkout", branch])?;
    super::history::load_snapshot(path, options)
}

pub fn create_branch(
    path: &str,
    identity: &GitIdentity,
    branch: &str,
    start_point: Option<&str>,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let start_ref = start_point
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("HEAD");
    super::utils::run_git(Some(path), identity, ["checkout", "-b", branch, start_ref])?;
    super::history::load_snapshot(path, options)
}

pub fn checkout_commit(
    path: &str,
    identity: &GitIdentity,
    commit_hash: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    super::utils::run_git(Some(path), identity, ["checkout", "--detach", commit_hash])?;
    super::history::load_snapshot(path, options)
}
