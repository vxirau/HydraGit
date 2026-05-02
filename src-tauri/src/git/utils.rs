use crate::git::GitIdentity;
use anyhow::{anyhow, Context, Result};
use git2::{ErrorCode, Repository};
use std::path::Path;
use std::process::Command;

pub fn validate_repo(path: &str) -> Result<()> {
    Repository::open(path)
        .map(|_| ())
        .with_context(|| format!("{path} is not a Git working tree"))
}

pub fn read_repo_config_value(path: &str, key: &str) -> Result<Option<String>> {
    let repo = Repository::open(path)?;
    let config = repo.config()?;
    match config.get_string(key) {
        Ok(value) => {
            let trimmed = value.trim().to_owned();
            if trimmed.is_empty() {
                Ok(None)
            } else {
                Ok(Some(trimmed))
            }
        }
        Err(e) => {
            if e.code() == ErrorCode::NotFound {
                Ok(None)
            } else {
                Err(e.into())
            }
        }
    }
}

pub fn sync_repo_identity(path: &str, identity: &GitIdentity) -> Result<()> {
    let repo = Repository::open(path)?;
    let mut config = repo.config()?;

    if !identity.author_name.trim().is_empty() {
        config.set_str("user.name", identity.author_name.trim())?;
    }

    if !identity.author_email.trim().is_empty() {
        config.set_str("user.email", identity.author_email.trim())?;
    }

    Ok(())
}

pub fn fetch(
    path: &str,
    identity: &GitIdentity,
    options: super::SnapshotOptions,
    auto_prune: bool,
) -> Result<super::RepoSnapshot> {
    let args = if auto_prune {
        vec!["fetch", "--all", "--prune"]
    } else {
        vec!["fetch", "--all"]
    };
    let mut command = build_git_command(Some(path), identity);
    command.args(args);
    run_command(command, "git fetch")?;
    super::history::load_snapshot(path, options)
}

pub fn push(
    path: &str,
    identity: &GitIdentity,
    options: super::SnapshotOptions,
) -> Result<super::RepoSnapshot> {
    let current_branch = run_git(Some(path), identity, ["branch", "--show-current"])?;
    if current_branch.trim().is_empty() {
        return Err(anyhow!("Cannot push while HEAD is detached"));
    }

    let has_upstream = run_git(
        Some(path),
        identity,
        ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"],
    )
    .is_ok();

    if has_upstream {
        run_git(Some(path), identity, ["push"])?;
    } else {
        run_git(Some(path), identity, ["push", "-u", "origin", "HEAD"])?;
    }
    super::history::load_snapshot(path, options)
}

pub fn pull(
    path: &str,
    identity: &GitIdentity,
    options: super::SnapshotOptions,
    auto_prune: bool,
) -> Result<super::RepoSnapshot> {
    let current_branch = run_git(Some(path), identity, ["branch", "--show-current"])?;
    if current_branch.trim().is_empty() {
        return Err(anyhow!("Cannot pull while HEAD is detached"));
    }

    run_git(
        Some(path),
        identity,
        ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"],
    )
    .with_context(|| {
        "Current branch has no upstream. Push it first or set an upstream branch before pulling."
    })?;

    let args = if auto_prune {
        vec!["pull", "--prune", "--no-rebase"]
    } else {
        vec!["pull", "--no-rebase"]
    };
    let mut command = build_git_command(Some(path), identity);
    command.args(args);
    run_command(command, "git pull")?;
    super::history::load_snapshot(path, options)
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

pub fn run_git<const N: usize>(
    repo_path: Option<&str>,
    identity: &GitIdentity,
    args: [&str; N],
) -> Result<String> {
    let mut command = build_git_command(repo_path, identity);
    command.args(args);
    run_command(command, "git")
}

pub fn build_git_command(repo_path: Option<&str>, identity: &GitIdentity) -> Command {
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

pub fn run_command(mut command: Command, context_label: &str) -> Result<String> {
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
