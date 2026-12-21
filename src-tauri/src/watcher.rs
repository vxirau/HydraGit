//! Watches the repository on screen, so edits made elsewhere show up at once.

use crate::state::lock_unpoisoned;
use anyhow::{Context, Result};
use git2::Repository;
use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::mpsc::{Receiver, RecvTimeoutError, channel};
use std::time::{Duration, Instant};

/// Editors and Git write in bursts; report each burst once, when it settles.
const QUIET: Duration = Duration::from_millis(180);
/// A process that never stops writing still gets a regular refresh.
const LONGEST_WAIT: Duration = Duration::from_secs(2);

/// Dropping the watcher closes its channel, which ends its thread.
#[derive(Default)]
pub struct RepositoryWatcher(Mutex<Option<RecommendedWatcher>>);

impl RepositoryWatcher {
    pub fn stop(&self) {
        lock_unpoisoned(&self.0).take();
    }

    pub fn watch(&self, path: &str, on_change: impl Fn() + Send + 'static) -> Result<()> {
        self.stop();

        let repo = Repository::open(path)?;
        let filter = ChangeFilter::new(&repo)?;
        let (sender, receiver) = channel::<Vec<PathBuf>>();
        let mut watcher = notify::recommended_watcher(move |event: notify::Result<Event>| {
            if let Ok(event) = event {
                if !matches!(event.kind, EventKind::Access(_)) {
                    let _ = sender.send(event.paths);
                }
            }
        })
        .context("Unable to watch the repository")?;

        // Linux needs one watch per folder, and folders such as node_modules would
        // use up the system's limit. There, watch Git's own files only; the regular
        // refresh covers the rest.
        if cfg!(target_os = "linux") {
            watcher.watch(&filter.git_dir, RecursiveMode::NonRecursive)?;
        } else {
            watcher.watch(&filter.work_dir, RecursiveMode::Recursive)?;
            // Linked worktrees keep their Git files somewhere else.
            if !filter.git_dir.starts_with(&filter.work_dir) {
                watcher.watch(&filter.git_dir, RecursiveMode::Recursive)?;
            }
        }

        std::thread::spawn(move || report_changes(&receiver, &repo, &filter, on_change));
        *lock_unpoisoned(&self.0) = Some(watcher);
        Ok(())
    }
}

fn report_changes(
    changes: &Receiver<Vec<PathBuf>>,
    repo: &Repository,
    filter: &ChangeFilter,
    on_change: impl Fn(),
) {
    while let Ok(paths) = changes.recv() {
        let started = Instant::now();
        let mut relevant = paths.iter().any(|path| filter.is_relevant(repo, path));
        while started.elapsed() < LONGEST_WAIT {
            match changes.recv_timeout(QUIET) {
                Ok(paths) => {
                    relevant = relevant || paths.iter().any(|path| filter.is_relevant(repo, path));
                }
                Err(RecvTimeoutError::Timeout) => break,
                Err(RecvTimeoutError::Disconnected) => return,
            }
        }
        if relevant {
            on_change();
        }
    }
}

struct ChangeFilter {
    work_dir: PathBuf,
    git_dir: PathBuf,
}

impl ChangeFilter {
    fn new(repo: &Repository) -> Result<Self> {
        let work_dir = repo.workdir().context("Bare repositories have no files to watch")?;
        // The system reports real paths, without symbolic links.
        Ok(Self {
            work_dir: work_dir.canonicalize()?,
            git_dir: repo.path().canonicalize()?,
        })
    }

    fn is_relevant(&self, repo: &Repository, path: &Path) -> bool {
        if let Ok(inside_git) = path.strip_prefix(&self.git_dir) {
            // Objects and logs only change together with a ref or the index.
            let is_noise = inside_git.starts_with("objects")
                || inside_git.starts_with("logs")
                || path.extension().is_some_and(|extension| extension == "lock");
            return !is_noise && !inside_git.as_os_str().is_empty();
        }
        // Builds write thousands of ignored files that nobody sees here.
        path.strip_prefix(&self.work_dir)
            .is_ok_and(|file| !repo.is_path_ignored(file).unwrap_or(false))
    }
}

#[cfg(all(test, not(target_os = "linux")))]
mod tests {
    use super::*;
    use crate::test_support::TempDir;

    #[test]
    fn edits_are_reported_and_ignored_files_are_not() {
        let root = TempDir::new("watcher");
        Repository::init(root.path()).unwrap();
        std::fs::write(root.path().join(".gitignore"), "/target/\n").unwrap();
        std::fs::create_dir(root.path().join("target")).unwrap();
        // Let the system finish reporting the setup itself.
        std::thread::sleep(Duration::from_millis(600));

        let (sender, receiver) = channel();
        let watcher = RepositoryWatcher::default();
        watcher
            .watch(root.path().to_str().unwrap(), move || {
                let _ = sender.send(());
            })
            .unwrap();
        std::thread::sleep(Duration::from_millis(400));
        while receiver.try_recv().is_ok() {}

        std::fs::write(root.path().join("target/output"), "x").unwrap();
        assert!(receiver.recv_timeout(Duration::from_millis(1200)).is_err());
        std::fs::write(root.path().join("file.txt"), "x").unwrap();
        assert!(receiver.recv_timeout(Duration::from_secs(5)).is_ok());

        watcher.stop();
        assert!(receiver.recv_timeout(Duration::from_secs(3)).is_err());
    }
}
