use super::runner::{git_command, read_git, run_command, run_git};
use super::utils::{ensure_clean_state, ensure_commit_hash};
use crate::git::{GitIdentity, RepoSnapshot, SnapshotOptions};
use anyhow::{Context, Result, bail};
use git2::Repository;

const KEEP_IGNORED: &str = "--no-overwrite-ignore";

fn ref_exists(path: &str, full_ref: &str) -> bool {
    read_git(path, &["show-ref", "--verify", "--quiet", full_ref]).is_ok()
}

fn ensure_branch_name(path: &str, branch: &str) -> Result<()> {
    // `--branch` also expands `@{-1}`, so compare against the input.
    match read_git(path, &["check-ref-format", "--branch", branch]) {
        Ok(name) if name.trim() == branch => Ok(()),
        _ => bail!("{branch:?} is not a valid branch name"),
    }
}

/// Resolves what to actually check out.
///
/// `git checkout origin/foo` detaches HEAD instead of switching to a branch, so
/// a remote-tracking ref has to become a local tracking branch. Local branches
/// may legitimately contain a slash (`cascade/foo`), so a local ref of the exact
/// name always wins over any remote interpretation.
///
/// The trailing `--` keeps Git from reading the name as a file path.
/// `--no-overwrite-ignore` protects local files, such as `.env`, that are ignored
/// here but tracked on the other branch.
fn checkout_args<'a>(path: &str, branch: &'a str) -> Vec<&'a str> {
    let is_local = |name: &str| ref_exists(path, &format!("refs/heads/{name}"));

    if !is_local(branch) && ref_exists(path, &format!("refs/remotes/{branch}")) {
        // Strip the remote name: origin/feature/x -> feature/x
        let local = branch.split_once('/').map_or(branch, |(_, rest)| rest);
        if is_local(local) {
            return vec!["checkout", KEEP_IGNORED, local, "--"];
        }
        return vec!["checkout", KEEP_IGNORED, "-b", local, "--track", branch, "--"];
    }

    vec!["checkout", KEEP_IGNORED, branch, "--"]
}

pub fn checkout_branch(
    path: &str,
    identity: &GitIdentity,
    branch: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    ensure_branch_name(path, branch)?;
    run_git(path, identity, &checkout_args(path, branch))
        .with_context(|| format!("Unable to check out {branch}"))?;
    super::history::load_snapshot(path, options)
}

pub fn create_branch(
    path: &str,
    identity: &GitIdentity,
    branch: &str,
    start_point: Option<&str>,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    ensure_branch_name(path, branch)?;
    let mut args = vec!["checkout", KEEP_IGNORED, "-b", branch];
    if let Some(start) = start_point.map(str::trim).filter(|start| !start.is_empty()) {
        ensure_commit_hash(start)?;
        args.extend([start, "--"]);
    }
    run_git(path, identity, &args).with_context(|| format!("Unable to create {branch}"))?;
    super::history::load_snapshot(path, options)
}

/// Deletes a local branch. Without `force`, Git refuses when that would leave
/// commits unreachable.
pub fn delete_branch(
    path: &str,
    identity: &GitIdentity,
    branch: &str,
    force: bool,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    ensure_branch_name(path, branch)?;
    let flag = if force { "-D" } else { "-d" };
    let mut command = git_command(Some(path), identity);
    // The UI offers to force the deletion when it sees "not fully merged".
    command
        .env("LC_ALL", "C")
        .env("LANGUAGE", "")
        .args(["branch", flag, "--", branch]);
    run_command(command)
        .with_context(|| format!("Unable to delete {branch}"))?;
    super::history::load_snapshot(path, options)
}

pub fn checkout_commit(
    path: &str,
    identity: &GitIdentity,
    commit_hash: &str,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    ensure_commit_hash(commit_hash)?;
    run_git(path, identity, &["checkout", KEEP_IGNORED, "--detach", commit_hash, "--"])?;
    super::history::load_snapshot(path, options)
}

pub fn undo_last_commit(
    path: &str,
    identity: &GitIdentity,
    options: SnapshotOptions,
) -> Result<RepoSnapshot> {
    let repo = Repository::open(path)?;
    ensure_clean_state(&repo)?;
    if repo.head_detached()? {
        bail!("Cannot undo a commit while HEAD is detached");
    }
    if repo.head()?.peel_to_commit()?.parent_count() == 0 {
        bail!("The current commit has no parent to restore");
    }

    // Soft: the commit's changes come back staged, and anything staged or edited
    // since then keeps its own version.
    run_git(path, identity, &["reset", "--soft", "HEAD^"])?;
    super::history::load_snapshot(path, options)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::process::Command;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn checking_out_a_remote_branch_creates_a_tracking_branch_instead_of_detaching() {
        let root = temp_repo_path("checkout-remote");
        let remote = root.join("remote.git");
        let repo_path = root.join("work");
        fs::create_dir_all(&root).unwrap();
        git(&root, ["init", "--bare", remote.to_str().unwrap()]);
        fs::create_dir_all(&repo_path).unwrap();
        git(&repo_path, ["init", "-b", "main"]);
        git(&repo_path, ["config", "user.name", "HydraGit Test"]);
        git(&repo_path, ["config", "user.email", "hydragit@example.com"]);
        fs::write(repo_path.join("sample.txt"), "first\n").unwrap();
        git(&repo_path, ["add", "sample.txt"]);
        git(&repo_path, ["commit", "-m", "first"]);
        git(&repo_path, ["remote", "add", "origin", remote.to_str().unwrap()]);
        git(&repo_path, ["push", "-u", "origin", "main"]);
        // A branch that exists only on the remote.
        git(&repo_path, ["checkout", "-b", "feature"]);
        fs::write(repo_path.join("feature.txt"), "x\n").unwrap();
        git(&repo_path, ["add", "feature.txt"]);
        git(&repo_path, ["commit", "-m", "feature"]);
        git(&repo_path, ["push", "-u", "origin", "feature"]);
        git(&repo_path, ["checkout", "main"]);
        git(&repo_path, ["branch", "-D", "feature"]);

        let snapshot = checkout_branch(
            repo_path.to_str().unwrap(),
            &GitIdentity::default(),
            "origin/feature",
            SnapshotOptions { commit_limit: 50 },
        )
        .unwrap();

        // Plain `git checkout origin/feature` would leave HEAD detached here.
        assert_eq!(snapshot.head_branch, "feature");
        assert_eq!(
            git_output(&repo_path, ["rev-parse", "--abbrev-ref", "feature@{u}"]),
            "origin/feature"
        );
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn checking_out_a_local_branch_containing_a_slash_stays_local() {
        let repo_path = temp_repo_path("checkout-slash");
        fs::create_dir_all(&repo_path).unwrap();
        git(&repo_path, ["init", "-b", "main"]);
        git(&repo_path, ["config", "user.name", "HydraGit Test"]);
        git(&repo_path, ["config", "user.email", "hydragit@example.com"]);
        fs::write(repo_path.join("sample.txt"), "first\n").unwrap();
        git(&repo_path, ["add", "sample.txt"]);
        git(&repo_path, ["commit", "-m", "first"]);
        git(&repo_path, ["branch", "cascade/repository-path"]);

        let snapshot = checkout_branch(
            repo_path.to_str().unwrap(),
            &GitIdentity::default(),
            "cascade/repository-path",
            SnapshotOptions { commit_limit: 50 },
        )
        .unwrap();

        // The slash must not be mistaken for a remote prefix.
        assert_eq!(snapshot.head_branch, "cascade/repository-path");
        fs::remove_dir_all(repo_path).unwrap();
    }

    #[test]
    fn undo_last_commit_keeps_branch_and_working_tree_changes() {
        let repo_path = temp_repo_path("undo");
        fs::create_dir_all(&repo_path).unwrap();
        git(&repo_path, ["init", "-b", "main"]);
        git(&repo_path, ["config", "user.name", "HydraGit Test"]);
        git(&repo_path, ["config", "user.email", "hydragit@example.com"]);
        fs::write(repo_path.join("sample.txt"), "first\n").unwrap();
        git(&repo_path, ["add", "sample.txt"]);
        git(&repo_path, ["commit", "-m", "first"]);
        fs::write(repo_path.join("sample.txt"), "second\n").unwrap();
        git(&repo_path, ["add", "sample.txt"]);
        git(&repo_path, ["commit", "-m", "second"]);

        let snapshot = undo_last_commit(
            repo_path.to_str().unwrap(),
            &GitIdentity::default(),
            SnapshotOptions { commit_limit: 50 },
        )
        .unwrap();

        assert_eq!(snapshot.head_branch, "main");
        assert_eq!(git_output(&repo_path, ["rev-list", "--count", "HEAD"]), "1");
        assert!(snapshot.staged.iter().any(|change| change.path == "sample.txt"));
        fs::remove_dir_all(repo_path).unwrap();
    }

    fn temp_repo_path(label: &str) -> std::path::PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir().join(format!("hydragit-{label}-{}-{nonce}", std::process::id()))
    }

    fn git<const N: usize>(repo_path: &std::path::Path, args: [&str; N]) {
        let status = Command::new("git")
            .arg("-C")
            .arg(repo_path)
            .args(args)
            .status()
            .unwrap();
        assert!(status.success());
    }

    fn git_output<const N: usize>(repo_path: &std::path::Path, args: [&str; N]) -> String {
        let output = Command::new("git")
            .arg("-C")
            .arg(repo_path)
            .args(args)
            .output()
            .unwrap();
        assert!(output.status.success());
        String::from_utf8(output.stdout).unwrap().trim().to_owned()
    }
}
