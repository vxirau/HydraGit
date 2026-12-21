//! End-to-end checks against real repositories, for behavior where a mistake
//! costs someone their work.

use super::history::{load_commit_details, load_commit_file_diff, load_snapshot, load_working_tree_file_diff};
use super::*;
use crate::test_support::TempDir;
use std::fs;
use std::path::PathBuf;
use std::process::Command;

const OPTIONS: SnapshotOptions = SnapshotOptions { commit_limit: 50 };

struct Repo {
    root: TempDir,
    identity: GitIdentity,
}

impl Repo {
    fn new(label: &str) -> Self {
        let repo = Self {
            root: TempDir::new(label),
            identity: GitIdentity {
                author_name: "Me".to_owned(),
                author_email: "me@example.com".to_owned(),
                ssh_command: String::new(),
            },
        };
        repo.git(&["init", "-q", "-b", "main"]);
        repo.git(&["config", "user.name", "Someone Else"]);
        repo.git(&["config", "user.email", "else@example.com"]);
        repo.git(&["config", "commit.gpgsign", "false"]);
        repo.git(&["config", "core.autocrlf", "false"]);
        repo
    }

    fn with_commit(label: &str, files: &[(&str, &str)]) -> Self {
        let repo = Self::new(label);
        repo.commit("first", files);
        repo
    }

    fn path(&self) -> &str {
        self.root.path().to_str().unwrap()
    }

    fn file(&self, name: &str) -> PathBuf {
        self.root.path().join(name)
    }

    fn write(&self, name: &str, content: &str) {
        let path = self.file(name);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, content).unwrap();
    }

    fn read(&self, name: &str) -> String {
        fs::read_to_string(self.file(name)).unwrap()
    }

    fn commit(&self, message: &str, files: &[(&str, &str)]) -> String {
        for (name, content) in files {
            self.write(name, content);
        }
        self.git(&["add", "-A"]);
        self.git(&["commit", "-q", "-m", message]);
        self.git(&["rev-parse", "HEAD"])
    }

    fn git(&self, args: &[&str]) -> String {
        let output = Command::new("git")
            .arg("-C")
            .arg(self.root.path())
            .args(args)
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "git {args:?}: {}",
            String::from_utf8_lossy(&output.stderr)
        );
        String::from_utf8(output.stdout).unwrap().trim_end().to_owned()
    }

    fn status(&self) -> String {
        self.git(&["status", "--porcelain"])
    }

    fn snapshot(&self) -> RepoSnapshot {
        load_snapshot(self.path(), OPTIONS).unwrap()
    }

    fn discard(&self, files: &[&str], staged: bool) -> anyhow::Result<RepoSnapshot> {
        staging::discard_paths(self.path(), &self.identity, &owned(files), staged, OPTIONS)
    }

    fn resolve(&self, file: &str, content: &str) -> anyhow::Result<RepoSnapshot> {
        let fingerprint = staging::load_conflict_file(self.path(), file)?.fingerprint;
        self.save_resolution(file, content, &fingerprint)
    }

    fn save_resolution(&self, file_path: &str, content: &str, fingerprint: &str) -> anyhow::Result<RepoSnapshot> {
        let resolution = staging::Resolution { file_path, content, fingerprint, stage: true };
        staging::save_conflict_resolution(self.path(), &self.identity, &resolution, OPTIONS)
    }

    /// Runs a command that is expected to stop with a conflict.
    fn try_git(&self, args: &[&str]) {
        let _ = Command::new("git").arg("-C").arg(self.path()).args(args).output();
    }

    /// `main` and `other` change the same line of `file.txt`.
    fn diverged(label: &str) -> Self {
        let repo = Self::with_commit(label, &[("file.txt", "base\n")]);
        repo.git(&["checkout", "-q", "-b", "other"]);
        repo.commit("theirs", &[("file.txt", "theirs\n")]);
        repo.git(&["checkout", "-q", "main"]);
        repo.commit("ours", &[("file.txt", "ours\n")]);
        repo
    }
}

fn owned(files: &[&str]) -> Vec<String> {
    files.iter().map(|file| (*file).to_owned()).collect()
}

fn paths(changes: &[FileChange]) -> Vec<&str> {
    changes.iter().map(|change| change.path.as_str()).collect()
}

// Discarding

#[test]
fn discard_treats_brackets_literally() {
    let repo = Repo::with_commit("glob", &[("[id].tsx", "a\n"), ("i.tsx", "a\n")]);
    repo.write("[id].tsx", "b\n");
    repo.write("i.tsx", "keep me\n");
    repo.discard(&["[id].tsx"], false).unwrap();
    assert_eq!(repo.read("[id].tsx"), "a\n");
    assert_eq!(repo.read("i.tsx"), "keep me\n");
}

#[test]
fn discarding_a_folder_name_never_deletes_the_folder() {
    let repo = Repo::with_commit("folder", &[("src/tracked.txt", "a\n")]);
    repo.write("src/untracked.txt", "new\n");
    repo.discard(&["src"], false).unwrap();
    assert_eq!(repo.read("src/tracked.txt"), "a\n");
    assert_eq!(repo.read("src/untracked.txt"), "new\n");
}

#[test]
fn discard_from_unstaged_keeps_the_staged_version() {
    let repo = Repo::with_commit("staged-kept", &[("a.txt", "one\n")]);
    repo.write("a.txt", "two\n");
    repo.git(&["add", "a.txt"]);
    repo.write("a.txt", "three\n");
    repo.discard(&["a.txt"], false).unwrap();
    assert_eq!(repo.read("a.txt"), "two\n");
    assert_eq!(repo.status(), "M  a.txt");
}

#[test]
fn discard_from_staged_restores_the_last_commit() {
    let repo = Repo::with_commit("staged", &[("a.txt", "one\n"), ("old name.txt", "text\nmore\n")]);
    repo.write("a.txt", "two\n");
    repo.write("added.txt", "new\n");
    repo.git(&["mv", "old name.txt", "new name.txt"]);
    repo.git(&["add", "-A"]);
    let snapshot = repo
        .discard(&["a.txt", "added.txt", "new name.txt"], true)
        .unwrap();
    assert!(snapshot.staged.is_empty() && snapshot.unstaged.is_empty());
    assert_eq!(repo.read("a.txt"), "one\n");
    assert_eq!(repo.read("old name.txt"), "text\nmore\n");
    assert!(!repo.file("added.txt").exists());
    assert!(!repo.file("new name.txt").exists());
}

#[test]
fn discard_restores_deleted_and_removes_untracked_files() {
    let repo = Repo::with_commit("deleted", &[("a.txt", "one\n")]);
    fs::remove_file(repo.file("a.txt")).unwrap();
    repo.write("dir/new.txt", "x\n");
    repo.discard(&["a.txt", "dir/new.txt"], false).unwrap();
    assert_eq!(repo.read("a.txt"), "one\n");
    assert!(!repo.file("dir/new.txt").exists());
}

#[test]
fn discard_refuses_nested_repositories_and_outside_paths() {
    let repo = Repo::with_commit("nested", &[("a.txt", "one\n")]);
    repo.write("a.txt", "two\n");
    git2::Repository::init(repo.file("vendor")).unwrap();
    repo.write("vendor/work.txt", "unpushed\n");
    assert!(repo.discard(&["a.txt", "vendor"], false).is_err());
    assert_eq!(repo.read("a.txt"), "two\n");
    assert_eq!(repo.read("vendor/work.txt"), "unpushed\n");

    for path in ["", ".", "..", "../x", "/etc/hosts", ".git/config", "a/../../x"] {
        assert!(repo.discard(&[path], false).is_err(), "{path:?}");
    }
    assert!(repo.file(".git/config").exists());
}

// Staging

#[test]
fn unstage_undoes_both_halves_of_a_rename() {
    let repo = Repo::with_commit("unstage", &[("old.txt", "text\nmore\n")]);
    repo.git(&["mv", "old.txt", "new.txt"]);
    assert_eq!(repo.snapshot().staged[0].status, "Renamed");
    let snapshot =
        staging::unstage_paths(repo.path(), &repo.identity, &owned(&["new.txt"]), OPTIONS).unwrap();
    assert!(snapshot.staged.is_empty());
    assert_eq!(paths(&snapshot.unstaged), ["old.txt", "new.txt"]);
}

#[test]
fn staging_works_before_the_first_commit_and_with_odd_names() {
    let repo = Repo::new("unborn");
    // Windows does not allow a colon in a file name.
    let colon = if cfg!(windows) { "b.txt" } else { ":b.txt" };
    let names = ["[a].txt", colon, "naïve file.txt", "-c.txt"];
    for name in names {
        repo.write(name, "x\n");
    }
    let snapshot =
        staging::stage_paths(repo.path(), &repo.identity, &owned(&names), OPTIONS).unwrap();
    assert_eq!(snapshot.staged.len(), 4);
    let snapshot =
        staging::unstage_paths(repo.path(), &repo.identity, &owned(&names), OPTIONS).unwrap();
    assert!(snapshot.staged.is_empty());
    assert_eq!(snapshot.unstaged.len(), 4);
}

#[test]
fn statuses_describe_each_side_separately() {
    let repo = Repo::with_commit("sides", &[("a.txt", "one\n")]);
    repo.write("b.txt", "new\n");
    repo.git(&["add", "b.txt"]);
    fs::remove_file(repo.file("b.txt")).unwrap();
    let snapshot = repo.snapshot();
    assert_eq!(snapshot.staged[0].status, "Added");
    assert_eq!(snapshot.unstaged[0].status, "Deleted");
}

#[test]
fn ignore_matches_only_the_chosen_file() {
    let repo = Repo::with_commit("ignore", &[("a.txt", "one\n")]);
    fs::write(repo.file(".gitignore"), b"caf\xe9").unwrap();
    for name in ["[x].log", "x.log", "sub/[x].log"] {
        repo.write(name, "x\n");
    }
    let snapshot =
        staging::ignore_path(repo.path(), "[x].log", OPTIONS).unwrap();
    assert_eq!(paths(&snapshot.unstaged), [".gitignore", "sub/[x].log", "x.log"]);
    assert_eq!(fs::read(repo.file(".gitignore")).unwrap(), b"caf\xe9\n/\\[x].log\n");
}

#[test]
fn stashing_nothing_says_so_and_stashes_stay_out_of_history() {
    let repo = Repo::with_commit("stash", &[("a.txt", "one\n")]);
    assert!(staging::stash(repo.path(), &repo.identity, OPTIONS).is_err());
    repo.write("a.txt", "two\n");
    repo.write("new.txt", "x\n");
    let snapshot = staging::stash(repo.path(), &repo.identity, OPTIONS).unwrap();
    assert_eq!(snapshot.history.len(), 1);
    assert!(snapshot.unstaged.is_empty());
    let snapshot = staging::pop_stash(repo.path(), &repo.identity, OPTIONS).unwrap();
    assert_eq!(paths(&snapshot.unstaged), ["a.txt", "new.txt"]);
}

// Committing

#[cfg(unix)]
#[test]
fn commit_runs_hooks_and_keeps_the_message_and_identity() {
    use std::os::unix::fs::PermissionsExt;
    let repo = Repo::with_commit("hooks", &[("a.txt", "one\n")]);
    let hook = repo.file(".git/hooks/pre-commit");
    fs::create_dir_all(hook.parent().unwrap()).unwrap();
    fs::write(&hook, "#!/bin/sh\necho 'lint failed' >&2\nexit 1\n").unwrap();
    fs::set_permissions(&hook, fs::Permissions::from_mode(0o755)).unwrap();
    repo.write("a.txt", "two\n");
    repo.git(&["add", "a.txt"]);

    let commit = || commit::commit(repo.path(), &repo.identity, "Fix it", "#12 is done\n", OPTIONS);
    let error = format!("{:#}", commit().unwrap_err());
    assert!(error.contains("lint failed"), "{error}");

    fs::remove_file(hook).unwrap();
    commit().unwrap();
    assert_eq!(repo.git(&["log", "-1", "--format=%B"]).trim(), "Fix it\n\n#12 is done");
    assert_eq!(repo.git(&["log", "-1", "--format=%an <%ce>"]), "Me <me@example.com>");
}

#[test]
fn an_empty_commit_is_refused() {
    let repo = Repo::with_commit("empty", &[("a.txt", "one\n")]);
    assert!(commit::commit(repo.path(), &repo.identity, "Nothing", "", OPTIONS).is_err());
    assert_eq!(repo.git(&["rev-list", "--count", "HEAD"]), "1");
}

// Reading history and diffs

#[test]
fn output_does_not_depend_on_user_configuration() {
    let repo = Repo::with_commit("config", &[("naïve.txt", "one\n")]);
    for (key, value) in [
        ("color.ui", "always"),
        ("diff.noprefix", "true"),
        ("log.showSignature", "true"),
        ("core.quotePath", "true"),
    ] {
        repo.git(&["config", key, value]);
    }
    repo.write("naïve.txt", "two  \n");
    let snapshot = repo.snapshot();
    assert_eq!(snapshot.history[0].subject, "first");
    assert_eq!(snapshot.history[0].full_hash, repo.git(&["rev-parse", "HEAD"]));
    let patch = load_working_tree_file_diff(repo.path(), "naïve.txt", false, false).unwrap();
    assert!(patch.starts_with("diff --git a/naïve.txt b/naïve.txt\n"), "{patch}");
    // Trailing whitespace is part of the change.
    assert!(patch.ends_with("+two  \n"), "{patch:?}");
}

#[test]
fn commit_details_follow_renames() {
    let repo = Repo::with_commit("renames", &[("src/old name.txt", "1\n2\n3\n4\n5\n")]);
    repo.git(&["mv", "src/old name.txt", "src/new.txt"]);
    let hash = repo.commit("rename", &[("src/new.txt", "1\n2\n3\n4\nfive\n"), ("b.txt", "b\n")]);
    let details = load_commit_details(repo.path(), &hash).unwrap();
    assert_eq!((details.changed_files, details.additions, details.deletions), (2, 2, 1));
    let renamed = details.files.iter().find(|file| file.status == "Renamed").unwrap();
    assert_eq!(renamed.path, "src/new.txt");
    assert_eq!(renamed.old_path.as_deref(), Some("src/old name.txt"));
    let patch =
        load_commit_file_diff(repo.path(), &hash, &renamed.path, renamed.old_path.as_deref())
            .unwrap();
    assert!(patch.contains("rename from src/old name.txt"), "{patch}");
    assert!(patch.contains("+five"), "{patch}");
}

#[test]
fn merge_commits_show_what_they_brought_in() {
    let repo = Repo::with_commit("merge-details", &[("a.txt", "one\n")]);
    repo.git(&["checkout", "-q", "-b", "side"]);
    repo.commit("side", &[("side.txt", "s\n")]);
    repo.git(&["checkout", "-q", "main"]);
    repo.commit("main", &[("main.txt", "m\n")]);
    repo.git(&["merge", "-q", "--no-edit", "side"]);
    let hash = repo.git(&["rev-parse", "HEAD"]);
    let details = load_commit_details(repo.path(), &hash).unwrap();
    assert_eq!(details.parents.len(), 2);
    assert_eq!(details.files.len(), 1);
    assert_eq!(details.files[0].path, "side.txt");
    assert_eq!(details.files[0].status, "Added");
    let patch = load_commit_file_diff(repo.path(), &hash, "side.txt", None).unwrap();
    assert!(patch.contains("+s"), "{patch}");
}

#[test]
fn revisions_that_look_like_options_are_rejected() {
    let repo = Repo::with_commit("options", &[("a.txt", "one\n")]);
    let output = repo.file("written.txt");
    let option = format!("--output={}", output.display());
    assert!(load_commit_details(repo.path(), &option).is_err());
    assert!(branching::checkout_commit(repo.path(), &repo.identity, "-f", OPTIONS).is_err());
    assert!(branching::create_branch(repo.path(), &repo.identity, "-D", None, OPTIONS).is_err());
    assert!(!output.exists());
}

// Branches

#[test]
fn a_branch_named_like_a_file_checks_out_the_branch() {
    let repo = Repo::with_commit("ambiguous", &[("docs", "one\n")]);
    repo.git(&["branch", "docs"]);
    repo.write("docs", "uncommitted\n");
    let snapshot =
        branching::checkout_branch(repo.path(), &repo.identity, "docs", OPTIONS).unwrap();
    assert_eq!(snapshot.head_branch, "docs");
    assert_eq!(repo.read("docs"), "uncommitted\n");
}

#[test]
fn deleting_an_unmerged_branch_needs_force() {
    let repo = Repo::diverged("delete-branch");
    let delete =
        |force| branching::delete_branch(repo.path(), &repo.identity, "other", force, OPTIONS);
    assert!(format!("{:#}", delete(false).unwrap_err()).contains("not fully merged"));
    assert_eq!(delete(true).unwrap().branches.len(), 1);
}

#[test]
fn icloud_copies_go_away_only_next_to_their_original() {
    let repo = Repo::with_commit("icloud", &[("a.txt", "one\n")]);
    let hash = repo.git(&["rev-parse", "HEAD"]);
    let refs = repo.file(".git/refs/heads");
    fs::copy(refs.join("main"), refs.join("main 2")).unwrap();
    fs::write(refs.join("main 3"), "1111111111111111111111111111111111111111\n").unwrap();
    fs::write(refs.join("lost 2"), &hash).unwrap();
    fs::create_dir_all(repo.file(".git/hooks")).unwrap();
    fs::write(repo.file(".git/hooks/step"), "").unwrap();
    fs::write(repo.file(".git/hooks/step 2"), "mine").unwrap();
    utils::validate_repo(repo.path()).unwrap();
    assert!(!refs.join("main 2").exists());
    assert!(refs.join("main 3").exists(), "a diverged copy may be the only pointer to its commits");
    assert!(refs.join("lost 2").exists());
    assert!(repo.file(".git/hooks/step 2").exists());
}

// Conflicts and multi-step operations

fn conflict_file(content: &str) -> ConflictFile {
    let root = TempDir::new("conflict-parse");
    fs::write(root.path().join("f"), content).unwrap();
    staging::load_conflict_file(root.path().to_str().unwrap(), "f").unwrap()
}

#[test]
fn conflicts_keep_line_endings_headings_and_the_last_line() {
    let file = conflict_file(
        "top\r\n<<<<<<< HEAD\r\nours\r\n||||||| base\r\nbase\r\n=======\r\nTitle\r\n=======\r\ntheirs\r\n>>>>>>> x\r\nend",
    );
    let [
        ConflictChunk::Context { text: top, .. },
        ConflictChunk::Conflict { ours, theirs, base, start_line, .. },
        ConflictChunk::Context { text: end, start_line: end_line },
    ] = file.chunks.as_slice()
    else {
        panic!("{file:?}");
    };
    assert_eq!((top.as_str(), end.as_str()), ("top\r\n", "end"));
    assert_eq!(ours, "ours\r\n");
    assert_eq!(base.as_deref(), Some("base\r\n"));
    assert_eq!(theirs, "Title\r\n=======\r\ntheirs\r\n");
    assert_eq!((*start_line, *end_line), (2, 11));
}

#[test]
fn a_rebase_that_stops_can_continue_or_abort() {
    let repo = Repo::diverged("rebase");
    let ours = repo.git(&["rev-parse", "HEAD"]);
    let rebase = || {
        let _ = Command::new("git").arg("-C").arg(repo.path()).args(["rebase", "other"]).output();
    };

    rebase();
    let snapshot = repo.snapshot();
    assert_eq!(snapshot.operation, Some(RepoOperation::Rebase));
    assert_eq!(paths(&snapshot.conflicted), ["file.txt"]);
    assert!(operations::continue_operation(repo.path(), &repo.identity, OPTIONS).is_err());
    let snapshot = operations::abort_operation(repo.path(), &repo.identity, OPTIONS).unwrap();
    assert_eq!(snapshot.operation, None);
    assert_eq!(repo.git(&["rev-parse", "HEAD"]), ours);

    rebase();
    repo.resolve("file.txt", "both\n").unwrap();
    let snapshot = operations::continue_operation(repo.path(), &repo.identity, OPTIONS).unwrap();
    assert_eq!((snapshot.operation, snapshot.head_branch.as_str()), (None, "main"));
    assert_eq!(repo.git(&["log", "--format=%s"]), "ours\ntheirs\nfirst");
    assert_eq!(repo.read("file.txt"), "both\n");
}

#[test]
fn cherry_pick_keeps_the_author_and_survives_conflicts() {
    let repo = Repo::diverged("cherry-pick");
    let clean = {
        repo.git(&["checkout", "-q", "other"]);
        let hash = repo.commit("extra", &[("extra.txt", "x\n")]);
        repo.git(&["checkout", "-q", "main"]);
        hash
    };
    operations::cherry_pick(repo.path(), &repo.identity, &clean, OPTIONS).unwrap();
    assert_eq!(repo.git(&["log", "-1", "--format=%an|%cn"]), "Someone Else|Me");

    let conflicting = repo.git(&["rev-parse", "other^"]);
    let error = operations::cherry_pick(repo.path(), &repo.identity, &conflicting, OPTIONS);
    assert!(format!("{:#}", error.unwrap_err()).contains("CONFLICT"));
    assert_eq!(repo.snapshot().operation, Some(RepoOperation::CherryPick));

    // Keeping the current version leaves nothing to commit.
    staging::resolve_conflict_side(repo.path(), &repo.identity, "file.txt", ConflictSide::Ours, OPTIONS)
        .unwrap();
    let snapshot = operations::continue_operation(repo.path(), &repo.identity, OPTIONS).unwrap();
    assert_eq!(snapshot.operation, None);
    assert_eq!(repo.read("file.txt"), "ours\n");
    assert_eq!(repo.git(&["log", "-1", "--format=%s"]), "extra");
}

#[test]
fn revert_handles_plain_and_merge_commits() {
    let repo = Repo::with_commit("revert", &[("a.txt", "one\n")]);
    let second = repo.commit("second", &[("a.txt", "two\n")]);
    operations::revert(repo.path(), &repo.identity, &second, OPTIONS).unwrap();
    assert_eq!(repo.read("a.txt"), "one\n");

    repo.git(&["checkout", "-q", "-b", "side"]);
    repo.commit("side", &[("side.txt", "s\n")]);
    repo.git(&["checkout", "-q", "main"]);
    repo.git(&["merge", "-q", "--no-ff", "--no-edit", "side"]);
    let merge = repo.git(&["rev-parse", "HEAD"]);
    operations::revert(repo.path(), &repo.identity, &merge, OPTIONS).unwrap();
    assert!(!repo.file("side.txt").exists());
}

#[test]
fn a_merge_can_be_aborted() {
    let repo = Repo::diverged("merge-abort");
    let _ = Command::new("git").arg("-C").arg(repo.path()).args(["merge", "other"]).output();
    assert!(repo.snapshot().merge_in_progress);
    assert!(branching::undo_last_commit(repo.path(), &repo.identity, OPTIONS).is_err());
    let snapshot = operations::abort_operation(repo.path(), &repo.identity, OPTIONS).unwrap();
    assert!(!snapshot.merge_in_progress);
    assert_eq!(repo.read("file.txt"), "ours\n");
    assert_eq!(repo.status(), "");
}

// Found by independent review

#[test]
fn restoring_a_deleted_file_never_replaces_what_took_its_place() {
    let repo = Repo::with_commit("occupied", &[("conf", "one\n"), ("dir/a", "a\n"), ("b", "b\n")]);
    fs::remove_file(repo.file("conf")).unwrap();
    repo.write("conf/new.txt", "unsaved\n");
    fs::remove_dir_all(repo.file("dir")).unwrap();
    repo.write("dir", "a file now\n");
    assert!(repo.discard(&["conf"], false).is_err());
    assert!(repo.discard(&["dir/a"], false).is_err());
    repo.git(&["rm", "-q", "--cached", "conf"]);
    assert!(repo.discard(&["conf"], true).is_err());

    repo.git(&["mv", "b", "c"]);
    repo.write("b", "new b\n");
    assert!(repo.discard(&["c"], true).is_err());

    assert_eq!(repo.read("conf/new.txt"), "unsaved\n");
    assert_eq!(repo.read("dir"), "a file now\n");
    assert_eq!((repo.read("b"), repo.read("c")), ("new b\n".to_owned(), "b\n".to_owned()));
}

#[test]
fn a_change_of_case_can_be_discarded() {
    let repo = Repo::with_commit("case", &[("Readme", "one\n")]);
    repo.git(&["mv", "Readme", "readme"]);
    let snapshot = repo.discard(&["readme"], true).unwrap();
    assert!(snapshot.staged.is_empty() && snapshot.unstaged.is_empty());
    assert_eq!(repo.read("Readme"), "one\n");
}

#[test]
fn ignoring_leaves_tracked_files_alone_and_checkout_keeps_ignored_ones() {
    let repo = Repo::with_commit("env", &[(".env", "committed\n"), ("src/a", "a\n")]);
    repo.git(&["branch", "old"]);
    repo.write(".env", "my secrets\n");
    assert!(staging::ignore_path(repo.path(), ".env", OPTIONS).is_err());
    assert!(staging::ignore_path(repo.path(), "src", OPTIONS).is_err());
    assert_eq!(repo.status(), " M .env");

    repo.git(&["rm", "-q", "--cached", ".env"]);
    fs::write(repo.file(".gitignore"), ".env\n").unwrap();
    repo.git(&["add", ".gitignore"]);
    repo.git(&["commit", "-q", "-m", "ignore"]);
    assert!(branching::checkout_branch(repo.path(), &repo.identity, "old", OPTIONS).is_err());
    assert_eq!(repo.read(".env"), "my secrets\n");
}

#[test]
fn a_submodule_conflict_records_the_chosen_commit() {
    let repo = Repo::with_commit("submodule", &[("a.txt", "a\n")]);
    let link = |digit: &str| format!("160000,{},sub", digit.repeat(40));
    let bump = |digit: &str| {
        repo.git(&["update-index", "--add", "--cacheinfo", &link(digit)]);
        repo.git(&["commit", "-q", "-m", digit]);
    };
    bump("1");
    repo.git(&["checkout", "-q", "-b", "other"]);
    bump("2");
    repo.git(&["checkout", "-q", "main"]);
    bump("3");
    repo.try_git(&["merge", "other"]);
    staging::resolve_conflict_side(repo.path(), &repo.identity, "sub", ConflictSide::Theirs, OPTIONS)
        .unwrap();
    assert!(repo.git(&["ls-files", "-s", "sub"]).contains(&"2".repeat(40)));
}

#[test]
fn a_resolution_never_overwrites_newer_work() {
    let repo = Repo::diverged("stale-resolution");
    repo.try_git(&["merge", "other"]);
    let opened = staging::load_conflict_file(repo.path(), "file.txt").unwrap().fingerprint;
    repo.write("file.txt", "fixed in an editor\n");
    assert!(repo.save_resolution("file.txt", "stale\n", &opened).is_err());
    repo.git(&["add", "file.txt"]);
    assert!(repo.save_resolution("file.txt", "stale\n", &opened).is_err());
    assert_eq!(repo.read("file.txt"), "fixed in an editor\n");
}

#[test]
fn undo_and_stash_keep_staged_and_unstaged_versions_apart() {
    let repo = Repo::with_commit("versions", &[("a.txt", "one\n")]);
    repo.commit("second", &[("b.txt", "b\n")]);
    repo.write("a.txt", "staged\n");
    repo.git(&["add", "a.txt"]);
    repo.write("a.txt", "edited\n");

    staging::stash(repo.path(), &repo.identity, OPTIONS).unwrap();
    staging::pop_stash(repo.path(), &repo.identity, OPTIONS).unwrap();
    assert_eq!(repo.git(&["show", ":a.txt"]), "staged");
    branching::undo_last_commit(repo.path(), &repo.identity, OPTIONS).unwrap();
    assert_eq!(repo.git(&["show", ":a.txt"]), "staged");
    assert_eq!(repo.read("a.txt"), "edited\n");
}

#[test]
fn an_identity_set_in_the_repository_is_kept() {
    let repo = Repo::with_commit("identity", &[("a.txt", "one\n")]);
    utils::adopt_identity(repo.path(), &repo.identity).unwrap();
    assert_eq!(repo.git(&["config", "--local", "user.email"]), "else@example.com");
    repo.git(&["config", "--local", "--unset", "user.email"]);
    utils::adopt_identity(repo.path(), &repo.identity).unwrap();
    assert_eq!(repo.git(&["config", "--local", "user.email"]), "me@example.com");
}

#[test]
fn intent_to_add_files_are_removed_when_discarded() {
    let repo = Repo::with_commit("intent", &[("a.txt", "one\n")]);
    repo.write("new.txt", "draft\n");
    repo.git(&["add", "-N", "new.txt"]);
    let snapshot = repo.discard(&["new.txt"], false).unwrap();
    assert!(snapshot.unstaged.is_empty());
    assert!(!repo.file("new.txt").exists());
}

#[test]
fn branches_that_share_a_tag_name_or_contain_a_comma_stay_usable() {
    let repo = Repo::with_commit("ref-names", &[("a.txt", "one\n")]);
    for args in [["branch", "v1"], ["tag", "v1"], ["branch", "a,b"]] {
        repo.git(&args);
    }
    let snapshot = repo.snapshot();
    let mut names: Vec<_> = snapshot.branches.iter().map(|branch| branch.name.as_str()).collect();
    names.sort_unstable();
    assert_eq!(names, ["a,b", "main", "v1"]);
    assert!(snapshot.history[0].refs.iter().any(|item| item.name == "a,b"));
    let snapshot = branching::checkout_branch(repo.path(), &repo.identity, "v1", OPTIONS).unwrap();
    assert_eq!(snapshot.head_branch, "v1");
}

#[test]
fn sparse_index_repositories_can_commit() {
    let repo = Repo::with_commit("sparse", &[("keep/a.txt", "a\n"), ("skip/b/c.txt", "b\n")]);
    repo.git(&["sparse-checkout", "set", "--cone", "--sparse-index", "keep"]);
    repo.write("keep/a.txt", "changed\n");
    repo.git(&["add", "keep/a.txt"]);
    commit::commit(repo.path(), &repo.identity, "Sparse", "", OPTIONS).unwrap();
}

#[cfg(unix)]
#[test]
fn a_hook_that_leaves_a_process_behind_does_not_block() {
    use std::os::unix::fs::PermissionsExt;
    let repo = Repo::with_commit("daemon", &[("a.txt", "one\n")]);
    let hook = repo.file(".git/hooks/post-commit");
    fs::create_dir_all(hook.parent().unwrap()).unwrap();
    fs::write(&hook, "#!/bin/sh\nsleep 20 &\n").unwrap();
    fs::set_permissions(&hook, fs::Permissions::from_mode(0o755)).unwrap();
    repo.write("a.txt", "two\n");
    repo.git(&["add", "a.txt"]);
    let started = std::time::Instant::now();
    commit::commit(repo.path(), &repo.identity, "Quick", "", OPTIONS).unwrap();
    assert!(started.elapsed().as_secs() < 10);
}

#[test]
fn changes_carry_line_counts_for_each_side() {
    let repo = Repo::with_commit("line-counts", &[("a b.txt", "1\n2\n3\n"), ("old.txt", "x\ny\nz\nw\n")]);
    repo.write("a b.txt", "1\ntwo\n3\n");
    repo.git(&["add", "a b.txt"]);
    repo.write("a b.txt", "1\ntwo\n3\n4\n5\n");
    repo.git(&["mv", "old.txt", "new.txt"]);
    repo.write("draft.txt", "one\ntwo\n");
    fs::write(repo.file("image.bin"), [0u8, 159, 146, 150]).unwrap();

    let snapshot = repo.snapshot();
    let lines = |changes: &[FileChange], path: &str| {
        let change = changes.iter().find(|change| change.path == path).unwrap();
        (change.additions, change.deletions)
    };
    assert_eq!(lines(&snapshot.staged, "a b.txt"), (Some(1), Some(1)));
    assert_eq!(lines(&snapshot.unstaged, "a b.txt"), (Some(2), Some(0)));
    assert_eq!(lines(&snapshot.staged, "new.txt"), (Some(0), Some(0)));
    assert_eq!(lines(&snapshot.unstaged, "draft.txt"), (Some(2), Some(0)));
    assert_eq!(lines(&snapshot.unstaged, "image.bin"), (None, None));
}
