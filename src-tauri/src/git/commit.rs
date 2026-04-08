use crate::git::{GitIdentity, RepoSnapshot, SnapshotOptions};
use anyhow::{anyhow, Context, Result};
use git2::{Repository, Signature};
use std::fs;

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
    let author =
        if !identity.author_name.trim().is_empty() && !identity.author_email.trim().is_empty() {
            Signature::new(
                &identity.author_name,
                &identity.author_email,
                &git2::Time::new(0, 0),
            )?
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

    super::history::load_snapshot(path, options)
}

pub fn init_repo(
    destination: &str,
    _identity: &GitIdentity,
    default_branch_name: &str,
) -> Result<()> {
    fs::create_dir_all(destination)
        .with_context(|| format!("Unable to create repository directory {destination}"))?;
    let mut opts = git2::RepositoryInitOptions::new();
    opts.initial_head(default_branch_name.trim().trim_end_matches('/'));
    Repository::init_opts(destination, &opts)?;
    Ok(())
}
