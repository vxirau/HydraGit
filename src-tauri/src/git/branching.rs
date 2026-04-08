use crate::git::{GitIdentity, RepoSnapshot, SnapshotOptions};
use anyhow::{anyhow, Result};
use git2::Repository;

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
    let commit = repo.find_commit(
        reference
            .target()
            .ok_or_else(|| anyhow!("No branch target"))?,
    )?;

    // Checkout the tree
    let tree = commit.tree()?;
    let tree_object = tree.as_object();
    repo.checkout_tree(
        tree_object,
        Some(git2::build::CheckoutBuilder::new().force()),
    )?;

    // Move HEAD to the branch
    repo.set_head(&ref_name)?;

    super::history::load_snapshot(path, options)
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
    let start_ref = start_point
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("HEAD");
    let object = repo.revparse_single(start_ref)?;
    let commit = object.peel_to_commit()?;

    // Create the branch
    let new_branch = repo.branch(branch, &commit, false)?;
    let branch_ref = new_branch
        .get()
        .name()
        .ok_or_else(|| anyhow!("Invalid branch name"))?;

    // Checkout the new branch
    let tree = commit.tree()?;
    let tree_object = tree.as_object();
    repo.checkout_tree(
        tree_object,
        Some(git2::build::CheckoutBuilder::new().force()),
    )?;
    repo.set_head(branch_ref)?;

    super::history::load_snapshot(path, options)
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
    repo.checkout_tree(
        tree_object,
        Some(git2::build::CheckoutBuilder::new().force()),
    )?;

    // Set detached HEAD
    repo.set_head_detached(commit.id())?;

    super::history::load_snapshot(path, options)
}
