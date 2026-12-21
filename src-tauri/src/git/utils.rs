use super::runner::{git_command, read_git, run_command, run_git};
use crate::git::{GitIdentity, RepoSnapshot, SnapshotOptions};
use anyhow::{Context, Result, anyhow, bail};
use git2::{ErrorCode, Repository, RepositoryState};
use std::path::{Component, Path};

pub fn validate_repo(path: &str) -> Result<()> {
    let repo = Repository::open(path).map_err(|error| {
        if error.code() == ErrorCode::NotFound {
            anyhow!("{path} is not a Git working tree")
        } else {
            anyhow!("Unable to open {path}: {}", error.message())
        }
    })?;
    cleanup_icloud_duplicates(repo.path());
    Ok(())
}

/// Finds the working tree that contains `path`, so any folder inside a
/// repository can be opened, not just its root.
pub fn find_repo_root(path: &str) -> Result<String> {
    let repo = Repository::discover(path).map_err(|error| {
        if error.code() == ErrorCode::NotFound {
            anyhow!("{path} is not inside a Git repository")
        } else {
            anyhow!("Unable to open {path}: {}", error.message())
        }
    })?;
    let root = repo
        .workdir()
        .ok_or_else(|| anyhow!("{path} is a bare repository. Open a working tree instead"))?;
    Ok(crate::state::normalize_repo_path(&root.to_string_lossy()))
}

/// iCloud Drive leaves conflict copies such as `HEAD 2` or `refs/heads/main 2`
/// inside `.git`, which Git then reports as broken refs.
fn cleanup_icloud_duplicates(git_dir: &Path) {
    remove_icloud_copies(git_dir, false);
    remove_icloud_copies(&git_dir.join("refs"), true);
}

fn remove_icloud_copies(dir: &Path, recursive: bool) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_dir() {
            if recursive {
                remove_icloud_copies(&path, true);
            }
        } else if file_type.is_file()
            // When two Macs diverge, the "copy" can hold commits that nothing else
            // points to, so only an identical one is redundant.
            && icloud_original_name(&entry.file_name().to_string_lossy())
                .is_some_and(|original| is_same_content(&dir.join(original), &path))
        {
            let _ = std::fs::remove_file(&path);
        }
    }
}

fn is_same_content(left: &Path, right: &Path) -> bool {
    matches!((std::fs::read(left), std::fs::read(right)), (Ok(left), Ok(right)) if left == right)
}

/// `main 2` -> `main`, `config 3.lock` -> `config.lock`.
fn icloud_original_name(name: &str) -> Option<String> {
    let (stem, extension) = match name.rsplit_once('.') {
        Some((stem, extension)) if !stem.is_empty() => (stem, Some(extension)),
        _ => (name, None),
    };
    let (original, counter) = stem.rsplit_once(' ')?;
    if original.is_empty() || counter.is_empty() || !counter.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    Some(match extension {
        Some(extension) => format!("{original}.{extension}"),
        None => original.to_owned(),
    })
}

/// Rejects paths that would escape the working tree or reach into `.git`.
pub fn ensure_repo_relative(file: &str) -> Result<()> {
    let mut components = Path::new(file).components();
    let valid = match components.next() {
        Some(Component::Normal(first)) => {
            !first.eq_ignore_ascii_case(".git")
                && components.all(|part| matches!(part, Component::Normal(_)))
        }
        _ => false,
    };
    if valid {
        Ok(())
    } else {
        bail!("{file:?} is not a path inside this repository")
    }
}

/// Rejects a path that leaves the working tree through a symbolic link.
pub fn ensure_no_symlinked_parent(repo: &str, file: &str) -> Result<()> {
    let repo = Path::new(repo);
    for parent in Path::new(file).ancestors().skip(1) {
        if parent.as_os_str().is_empty() {
            break;
        }
        if std::fs::symlink_metadata(repo.join(parent)).is_ok_and(|metadata| metadata.is_symlink())
        {
            bail!("{file} is inside a symbolic link");
        }
    }
    Ok(())
}

/// Revisions come from the graph as hashes. Anything else could be read by Git
/// as an option.
pub fn ensure_commit_hash(hash: &str) -> Result<()> {
    if (4..=64).contains(&hash.len()) && hash.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        Ok(())
    } else {
        bail!("{hash:?} is not a commit hash")
    }
}

pub fn ensure_clean_state(repo: &Repository) -> Result<()> {
    if repo.state() == RepositoryState::Clean {
        Ok(())
    } else {
        bail!("Finish or abort the current Git operation first")
    }
}

pub fn read_repo_config_value(path: &str, key: &str) -> Result<Option<String>> {
    let repo = Repository::open(path)?;
    let config = repo.config()?;
    match config.get_string(key) {
        Ok(value) => Ok(Some(value.trim().to_owned()).filter(|value| !value.is_empty())),
        Err(error) if error.code() == ErrorCode::NotFound => Ok(None),
        Err(error) => Err(error.into()),
    }
}

/// Gives a repository without its own identity the profile's, so commits made in a
/// terminal match. An identity someone already set there is theirs to change;
/// commands run by HydraGit use the profile's either way.
pub fn adopt_identity(path: &str, identity: &GitIdentity) -> Result<()> {
    let mut config = Repository::open(path)?.config()?.open_level(git2::ConfigLevel::Local)?;

    for (key, value) in [
        ("user.name", identity.author_name.trim()),
        ("user.email", identity.author_email.trim()),
    ] {
        if !value.is_empty() && config.get_entry(key).is_err() {
            config.set_str(key, value)?;
        }
    }

    Ok(())
}

pub fn fetch(
    path: &str,
    identity: &GitIdentity,
    options: SnapshotOptions,
    auto_prune: bool,
) -> Result<RepoSnapshot> {
    let mut args = vec!["fetch", "--all"];
    if auto_prune {
        args.push("--prune");
    }
    run_git(path, identity, &args).context("Fetch failed")?;
    super::history::load_snapshot(path, options)
}

fn current_branch(path: &str) -> Result<Option<String>> {
    let branch = read_git(path, &["branch", "--show-current"])?;
    Ok(Some(branch.trim().to_owned()).filter(|branch| !branch.is_empty()))
}

fn has_upstream(path: &str) -> bool {
    read_git(path, &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]).is_ok()
}

pub fn push(path: &str, identity: &GitIdentity, options: SnapshotOptions) -> Result<RepoSnapshot> {
    if current_branch(path)?.is_none() {
        bail!("Cannot push while HEAD is detached");
    }

    if has_upstream(path) {
        run_git(path, identity, &["push"]).context("Push failed")?;
    } else {
        let remote = publish_remote(path)?;
        run_git(path, identity, &["push", "-u", &remote, "HEAD"]).context("Push failed")?;
    }
    super::history::load_snapshot(path, options)
}

/// Where a branch without an upstream gets published.
fn publish_remote(path: &str) -> Result<String> {
    let output = read_git(path, &["remote"])?;
    let remotes: Vec<&str> = output.lines().map(str::trim).filter(|r| !r.is_empty()).collect();
    match remotes.as_slice() {
        [] => bail!("This repository has no remote to push to"),
        [only] => Ok((*only).to_owned()),
        many if many.contains(&"origin") => Ok("origin".to_owned()),
        _ => bail!("This repository has several remotes and none is called origin. Set an upstream for this branch first"),
    }
}

/// Builds the `git pull` argument list. Split out from `pull` so the flag
/// combinations can be tested without touching a real repository.
fn pull_args(
    auto_prune: bool,
    strategy: crate::models::PullStrategy,
    auto_stash: bool,
) -> Vec<&'static str> {
    let mut args = vec!["pull"];
    if auto_prune {
        args.push("--prune");
    }
    args.push(strategy.as_git_flag());
    // Make the app's strategy explicit, regardless of pull.ff in Git config.
    if strategy != crate::models::PullStrategy::FfOnly {
        args.push("--ff");
    }
    args.push("--no-edit");
    args.push(if auto_stash { "--autostash" } else { "--no-autostash" });
    args
}

pub fn pull(
    path: &str,
    identity: &GitIdentity,
    options: SnapshotOptions,
    auto_prune: bool,
    strategy: crate::models::PullStrategy,
    auto_stash: bool,
) -> Result<RepoSnapshot> {
    ensure_clean_state(&Repository::open(path)?)?;
    if current_branch(path)?.is_none() {
        bail!("Cannot pull while HEAD is detached");
    }
    if !has_upstream(path) {
        bail!("Current branch has no upstream. Push it first or set an upstream branch before pulling.");
    }

    run_git(path, identity, &pull_args(auto_prune, strategy, auto_stash)).context("Pull failed")?;
    super::history::load_snapshot(path, options)
}

pub fn clone_repo(url: &str, destination: &str, identity: &GitIdentity) -> Result<()> {
    let destination_path = Path::new(destination);
    let parent = destination_path
        .parent()
        .ok_or_else(|| anyhow!("Unable to determine parent folder for {destination}"))?;
    let mut command = git_command(None, identity);
    command
        .current_dir(parent)
        .args(["clone", "--"])
        .arg(url)
        .arg(destination);
    run_command(command).context("Clone failed")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::PullStrategy;
    use std::fs;
    use std::process::Command;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn pull_args_map_each_strategy_to_its_git_flag() {
        assert_eq!(
            pull_args(false, PullStrategy::Merge, false),
            ["pull", "--no-rebase", "--ff", "--no-edit", "--no-autostash"]
        );
        assert_eq!(
            pull_args(false, PullStrategy::Rebase, false),
            ["pull", "--rebase", "--ff", "--no-edit", "--no-autostash"]
        );
        assert_eq!(
            pull_args(false, PullStrategy::FfOnly, false),
            ["pull", "--ff-only", "--no-edit", "--no-autostash"]
        );
    }

    #[test]
    fn pull_args_combine_prune_and_autostash() {
        assert_eq!(
            pull_args(true, PullStrategy::Rebase, true),
            ["pull", "--prune", "--rebase", "--ff", "--no-edit", "--autostash"]
        );
        // Exactly one strategy flag must ever be present, or git errors out.
        let args = pull_args(true, PullStrategy::Merge, true);
        let strategy_flags = args
            .iter()
            .filter(|arg| ["--no-rebase", "--rebase", "--ff-only"].contains(arg))
            .count();
        assert_eq!(strategy_flags, 1);
    }

    #[test]
    fn push_preserves_the_checked_out_branch() {
        let root = temp_path("push");
        let remote = root.join("remote.git");
        let worktree = root.join("worktree");
        fs::create_dir_all(&root).unwrap();
        command(None, ["init", "--bare", remote.to_str().unwrap()]);
        command(None, ["init", "-b", "main", worktree.to_str().unwrap()]);
        command(Some(&worktree), ["config", "user.name", "HydraGit Test"]);
        command(
            Some(&worktree),
            ["config", "user.email", "hydragit@example.com"],
        );
        fs::write(worktree.join("sample.txt"), "first\n").unwrap();
        command(Some(&worktree), ["add", "sample.txt"]);
        command(Some(&worktree), ["commit", "-m", "first"]);
        command(
            Some(&worktree),
            ["remote", "add", "origin", remote.to_str().unwrap()],
        );
        command(Some(&worktree), ["push", "-u", "origin", "main"]);
        fs::write(worktree.join("sample.txt"), "second\n").unwrap();
        command(Some(&worktree), ["add", "sample.txt"]);
        command(Some(&worktree), ["commit", "-m", "second"]);

        let snapshot = push(
            worktree.to_str().unwrap(),
            &GitIdentity::default(),
            super::super::SnapshotOptions { commit_limit: 50 },
        )
        .unwrap();

        assert_eq!(snapshot.head_branch, "main");
        assert_eq!(output(Some(&worktree), ["branch", "--show-current"]), "main");
        fs::remove_dir_all(root).unwrap();
    }

    struct PullFixture {
        root: std::path::PathBuf,
        local: std::path::PathBuf,
        incoming: std::path::PathBuf,
    }

    impl PullFixture {
        fn new(label: &str) -> Self {
            let root = temp_path(label);
            let remote = root.join("remote.git");
            let local = root.join("local");
            let incoming = root.join("incoming");
            fs::create_dir_all(&root).unwrap();
            command(None, ["init", "--bare", remote.to_str().unwrap()]);
            command(Some(&remote), ["symbolic-ref", "HEAD", "refs/heads/main"]);
            // Git for Windows converts line endings by default.
            command(None, ["-c", "core.autocrlf=false", "clone", "-c", "core.autocrlf=false", remote.to_str().unwrap(), local.to_str().unwrap()]);
            command(Some(&local), ["config", "user.name", "HydraGit Test"]);
            command(Some(&local), ["config", "user.email", "hydragit@example.com"]);
            Self::commit_file(&local, "shared.txt", "base\n");
            command(Some(&local), ["push", "-u", "origin", "main"]);
            command(None, ["-c", "core.autocrlf=false", "clone", "-c", "core.autocrlf=false", remote.to_str().unwrap(), incoming.to_str().unwrap()]);
            command(Some(&incoming), ["config", "user.name", "HydraGit Test"]);
            command(Some(&incoming), ["config", "user.email", "hydragit@example.com"]);
            // A GUI pull must not require an interactive editor.
            command(Some(&local), ["config", "core.editor", "false"]);
            Self { root, local, incoming }
        }

        fn commit_file(repo: &Path, name: &str, content: &str) {
            fs::write(repo.join(name), content).unwrap();
            command(Some(repo), ["add", name]);
            command(Some(repo), ["commit", "-m", name]);
        }

        fn publish(&self, name: &str, content: &str) {
            Self::commit_file(&self.incoming, name, content);
            command(Some(&self.incoming), ["push"]);
        }

        fn pull(&self, strategy: PullStrategy, auto_stash: bool) -> Result<super::super::RepoSnapshot> {
            pull(self.local.to_str().unwrap(), &GitIdentity::default(),
                super::super::SnapshotOptions { commit_limit: 50 }, true, strategy, auto_stash)
        }
    }

    impl Drop for PullFixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    #[test]
    fn pull_fast_forwards_and_preserves_uncommitted_changes() {
        let fixture = PullFixture::new("pull-ff");
        fixture.publish("incoming.txt", "remote\n");
        command(Some(&fixture.local), ["config", "pull.ff", "false"]);
        fs::write(fixture.local.join("shared.txt"), "uncommitted\n").unwrap();
        let snapshot = fixture.pull(PullStrategy::Merge, true).unwrap();
        assert_eq!(snapshot.head_branch, "main");
        assert_eq!(snapshot.behind, 0);
        assert_eq!(output(Some(&fixture.local), ["rev-parse", "HEAD"]), output(Some(&fixture.incoming), ["rev-parse", "HEAD"]));
        assert_eq!(fs::read_to_string(fixture.local.join("shared.txt")).unwrap(), "uncommitted\n");
        assert!(fixture.local.join("incoming.txt").exists());
        assert_eq!(output(Some(&fixture.local), ["stash", "list"]), "");
    }

    #[test]
    fn pull_merge_overrides_ff_only_config_and_needs_no_editor() {
        let fixture = PullFixture::new("pull-diverged");
        PullFixture::commit_file(&fixture.local, "local.txt", "local\n");
        fixture.publish("incoming.txt", "remote\n");
        command(Some(&fixture.local), ["config", "pull.ff", "only"]);
        let snapshot = fixture.pull(PullStrategy::Merge, false).unwrap();
        assert_eq!(snapshot.behind, 0);
        assert!(fixture.local.join("local.txt").exists());
        assert!(fixture.local.join("incoming.txt").exists());
        assert_eq!(output(Some(&fixture.local), ["show", "-s", "--format=%P", "HEAD"]).split_whitespace().count(), 2);
    }

    #[test]
    fn ff_only_refuses_divergence_without_changing_the_local_commit() {
        let fixture = PullFixture::new("pull-ff-only");
        PullFixture::commit_file(&fixture.local, "local.txt", "local\n");
        fixture.publish("incoming.txt", "remote\n");
        let before = output(Some(&fixture.local), ["rev-parse", "HEAD"]);
        assert!(fixture.pull(PullStrategy::FfOnly, false).is_err());
        assert_eq!(output(Some(&fixture.local), ["rev-parse", "HEAD"]), before);
        assert!(!fixture.local.join("incoming.txt").exists());
    }

    #[test]
    fn resolved_pull_records_both_parents_and_clears_merge_state() {
        let fixture = PullFixture::new("pull-conflict");
        PullFixture::commit_file(&fixture.local, "shared.txt", "local\n");
        fixture.publish("shared.txt", "remote\n");
        let local_parent = output(Some(&fixture.local), ["rev-parse", "HEAD"]);
        let remote_parent = output(Some(&fixture.incoming), ["rev-parse", "HEAD"]);
        assert!(fixture.pull(PullStrategy::Merge, false).is_err());
        let options = super::super::SnapshotOptions { commit_limit: 50 };
        let conflicts = super::super::history::load_snapshot(fixture.local.to_str().unwrap(), options).unwrap();
        assert_eq!(conflicts.conflicted.len(), 1);
        assert!(conflicts.merge_in_progress);
        assert!(conflicts.merge_message.is_some());
        assert!(fixture.pull(PullStrategy::Merge, false).is_err());
        assert!(super::super::commit::commit(fixture.local.to_str().unwrap(), &GitIdentity::default(), "Unresolved", "", options).is_err());
        assert_eq!(output(Some(&fixture.local), ["rev-parse", "HEAD"]), local_parent);
        // Keeping ours has no staged tree delta, but still needs a merge commit.
        super::super::staging::resolve_conflict_side(fixture.local.to_str().unwrap(), &GitIdentity::default(), "shared.txt", super::super::ConflictSide::Ours, options).unwrap();
        let snapshot = super::super::commit::commit(fixture.local.to_str().unwrap(), &GitIdentity::default(), "Resolve incoming changes", "", options).unwrap();
        assert_eq!(output(Some(&fixture.local), ["show", "-s", "--format=%P", "HEAD"]), format!("{local_parent} {remote_parent}"));
        assert!(!fixture.local.join(".git/MERGE_HEAD").exists());
        assert_eq!(snapshot.behind, 0);
        assert!(snapshot.conflicted.is_empty());
        assert!(!snapshot.merge_in_progress);
        assert!(snapshot.merge_message.is_none());
    }

    #[test]
    fn pull_rebase_replays_local_commits_without_a_merge() {
        let fixture = PullFixture::new("pull-rebase");
        PullFixture::commit_file(&fixture.local, "local.txt", "local\n");
        fixture.publish("incoming.txt", "remote\n");
        command(Some(&fixture.local), ["config", "pull.ff", "only"]);
        let snapshot = fixture.pull(PullStrategy::Rebase, false).unwrap();
        assert_eq!(snapshot.behind, 0);
        assert_eq!(snapshot.ahead, 1);
        assert!(!snapshot.merge_in_progress);
        assert_eq!(output(Some(&fixture.local), ["rev-parse", "HEAD^"]), output(Some(&fixture.incoming), ["rev-parse", "HEAD"]));
        assert!(fixture.local.join("local.txt").exists());
    }

    #[test]
    fn disabled_autostash_preserves_dirty_files_even_when_git_config_enables_it() {
        let fixture = PullFixture::new("pull-dirty");
        fixture.publish("shared.txt", "incoming\n");
        fs::write(fixture.local.join("shared.txt"), "uncommitted\n").unwrap();
        command(Some(&fixture.local), ["config", "merge.autostash", "true"]);
        let before = output(Some(&fixture.local), ["rev-parse", "HEAD"]);
        assert!(fixture.pull(PullStrategy::Merge, false).is_err());
        assert_eq!(output(Some(&fixture.local), ["rev-parse", "HEAD"]), before);
        assert_eq!(fs::read_to_string(fixture.local.join("shared.txt")).unwrap(), "uncommitted\n");
        assert_eq!(output(Some(&fixture.local), ["stash", "list"]), "");
    }

    #[test]
    fn completing_a_conflicted_merge_reapplies_its_autostash() {
        let fixture = PullFixture::new("pull-merge-autostash");
        PullFixture::commit_file(&fixture.local, "notes.txt", "committed\n");
        PullFixture::commit_file(&fixture.local, "shared.txt", "local\n");
        fs::write(fixture.local.join("notes.txt"), "uncommitted notes\n").unwrap();
        fixture.publish("shared.txt", "remote\n");
        assert!(fixture.pull(PullStrategy::Merge, true).is_err());
        command(Some(&fixture.local), ["checkout", "--ours", "--", "shared.txt"]);
        command(Some(&fixture.local), ["add", "shared.txt"]);
        let snapshot = super::super::commit::commit(fixture.local.to_str().unwrap(), &GitIdentity::default(), "Resolve merge", "", super::super::SnapshotOptions { commit_limit: 50 }).unwrap();
        assert!(!snapshot.merge_in_progress);
        assert_eq!(fs::read_to_string(fixture.local.join("notes.txt")).unwrap(), "uncommitted notes\n");
        assert!(!fixture.local.join(".git/MERGE_AUTOSTASH").exists());
        assert!(snapshot.unstaged.iter().any(|file| file.path == "notes.txt"));
    }

    #[test]
    fn add_add_conflicts_are_visible_and_can_keep_the_incoming_version() {
        let fixture = PullFixture::new("pull-add-add");
        PullFixture::commit_file(&fixture.local, "new.txt", "local addition\n");
        fixture.publish("new.txt", "remote addition\n");
        assert!(fixture.pull(PullStrategy::Merge, false).is_err());
        let options = super::super::SnapshotOptions { commit_limit: 50 };
        let snapshot = super::super::history::load_snapshot(fixture.local.to_str().unwrap(), options).unwrap();
        assert_eq!(snapshot.conflicted.len(), 1);
        assert_eq!(snapshot.conflicted[0].path, "new.txt");
        let resolved = super::super::staging::resolve_conflict_side(fixture.local.to_str().unwrap(), &GitIdentity::default(), "new.txt", super::super::ConflictSide::Theirs, options).unwrap();
        assert!(resolved.conflicted.is_empty());
        assert_eq!(fs::read_to_string(fixture.local.join("new.txt")).unwrap(), "remote addition\n");
    }

    #[test]
    fn incoming_deletion_can_resolve_a_modify_delete_conflict() {
        let fixture = PullFixture::new("pull-delete");
        PullFixture::commit_file(&fixture.local, "shared.txt", "local edit\n");
        command(Some(&fixture.incoming), ["rm", "shared.txt"]);
        command(Some(&fixture.incoming), ["commit", "-m", "Delete shared file"]);
        command(Some(&fixture.incoming), ["push"]);
        assert!(fixture.pull(PullStrategy::Merge, false).is_err());
        let options = super::super::SnapshotOptions { commit_limit: 50 };
        let snapshot = super::super::staging::resolve_conflict_side(fixture.local.to_str().unwrap(), &GitIdentity::default(), "shared.txt", super::super::ConflictSide::Theirs, options).unwrap();
        assert!(snapshot.conflicted.is_empty());
        assert!(!fixture.local.join("shared.txt").exists());
        let finished = super::super::commit::commit(fixture.local.to_str().unwrap(), &GitIdentity::default(), "Merge deletion", "", options).unwrap();
        assert!(!finished.merge_in_progress);
        assert_eq!(finished.behind, 0);
    }

    #[test]
    fn stash_conflicts_can_resolve_without_merge_head() {
        let fixture = PullFixture::new("stash-conflict");
        fs::write(fixture.local.join("shared.txt"), "stashed edit\n").unwrap();
        command(Some(&fixture.local), ["stash", "push"]);
        fixture.publish("shared.txt", "remote edit\n");
        fixture.pull(PullStrategy::Merge, false).unwrap();
        let options = super::super::SnapshotOptions { commit_limit: 50 };
        assert!(super::super::staging::pop_stash(fixture.local.to_str().unwrap(), &GitIdentity::default(), options).is_err());
        assert!(!fixture.local.join(".git/MERGE_HEAD").exists());
        let resolved = super::super::staging::resolve_conflict_side(fixture.local.to_str().unwrap(), &GitIdentity::default(), "shared.txt", super::super::ConflictSide::Theirs, options).unwrap();
        assert!(resolved.conflicted.is_empty());
        assert_eq!(fs::read_to_string(fixture.local.join("shared.txt")).unwrap(), "stashed edit\n");
        // Git keeps a conflicted stash as a recovery copy.
        assert!(!output(Some(&fixture.local), ["stash", "list"]).is_empty());
    }

    fn temp_path(label: &str) -> std::path::PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir().join(format!("hydragit-{label}-{}-{nonce}", std::process::id()))
    }

    fn command<const N: usize>(cwd: Option<&std::path::Path>, args: [&str; N]) {
        let mut command = Command::new("git");
        if let Some(cwd) = cwd {
            command.arg("-C").arg(cwd);
        }
        let status = command.args(args).status().unwrap();
        assert!(status.success());
    }

    fn output<const N: usize>(cwd: Option<&std::path::Path>, args: [&str; N]) -> String {
        let mut command = Command::new("git");
        if let Some(cwd) = cwd {
            command.arg("-C").arg(cwd);
        }
        let output = command.args(args).output().unwrap();
        assert!(output.status.success());
        String::from_utf8(output.stdout).unwrap().trim().to_owned()
    }
}
