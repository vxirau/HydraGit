//! Everything HydraGit does with the `git` executable goes through this module,
//! so environment, quoting, and output handling stay consistent.

use crate::git::GitIdentity;
use crate::state::lock_unpoisoned;
use anyhow::{Context, Result, anyhow};
use std::ffi::OsString;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

/// Output formats we parse must not depend on the user's Git configuration.
const STABLE_OUTPUT_CONFIG: [&str; 5] = [
    "color.ui=false",
    "core.quotePath=false",
    "log.showSignature=false",
    "diff.noprefix=false",
    "diff.mnemonicPrefix=false",
];

/// Runs a mutating command and returns its trimmed stdout.
pub fn run_git<S: AsRef<str>>(path: &str, identity: &GitIdentity, args: &[S]) -> Result<String> {
    let mut command = git_command(Some(path), identity);
    command.args(args.iter().map(AsRef::as_ref));
    run_command(command)
}

/// Runs a command that takes file paths. Git treats paths as glob patterns by
/// default, so discarding `[id].tsx` would also discard `i.tsx`.
///
/// This is opt-in instead of global because hooks inherit the setting, and hook
/// tools such as lint-staged rely on patterns.
pub fn run_git_on_paths<S: AsRef<str>>(
    repo: &str,
    identity: &GitIdentity,
    args: &[&str],
    paths: &[S],
) -> Result<String> {
    let mut command = git_command(Some(repo), identity);
    command
        .env("GIT_LITERAL_PATHSPECS", "1")
        // Acting on a submodule's entry must not reset the work inside it.
        .args(["-c", "submodule.recurse=false"])
        .args(args)
        .args(["--pathspec-from-file=-", "--pathspec-file-nul"]);
    // Paths go through stdin: a large selection overflows the argument list.
    let mut input = Vec::new();
    for path in paths {
        input.extend_from_slice(path.as_ref().as_bytes());
        input.push(0);
    }
    run_command_with_input(command, &input)
}

/// Runs a query and returns stdout exactly as Git wrote it. Warnings on stderr
/// never leak into the result, and significant whitespace is preserved.
pub fn read_git<S: AsRef<str>>(path: &str, args: &[S]) -> Result<String> {
    let mut command = base_command();
    command
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_LITERAL_PATHSPECS", "1")
        .arg("-C")
        .arg(path);
    for setting in STABLE_OUTPUT_CONFIG {
        command.arg("-c").arg(setting);
    }
    command.args(args.iter().map(AsRef::as_ref));
    let output = execute(command, None)?;
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

pub fn git_command(repo_path: Option<&str>, identity: &GitIdentity) -> Command {
    let mut command = base_command();
    if let Some(repo_path) = repo_path {
        command.arg("-C").arg(repo_path);
    }

    let name = identity.author_name.trim();
    if !name.is_empty() {
        command
            .env("GIT_AUTHOR_NAME", name)
            .env("GIT_COMMITTER_NAME", name)
            .arg("-c")
            .arg(format!("user.name={name}"));
    }

    let email = identity.author_email.trim();
    if !email.is_empty() {
        command
            .env("GIT_AUTHOR_EMAIL", email)
            .env("GIT_COMMITTER_EMAIL", email)
            .arg("-c")
            .arg(format!("user.email={email}"));
    }

    let ssh_command = identity.ssh_command.trim();
    if !ssh_command.is_empty() {
        command.env("GIT_SSH_COMMAND", ssh_command);
    }

    command
}

pub fn run_command(command: Command) -> Result<String> {
    let output = execute(command, None)?;
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_owned())
}

pub fn run_command_with_input(command: Command, input: &[u8]) -> Result<String> {
    let output = execute(command, Some(input))?;
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_owned())
}

/// Variables that point Git at a specific repository. Git sets them for aliases
/// and hooks, so HydraGit inherits them when started from one, and every action
/// would then land in that repository instead of the open one.
const REPOSITORY_VARIABLES: [&str; 14] = [
    "GIT_ALTERNATE_OBJECT_DIRECTORIES",
    "GIT_COMMON_DIR",
    "GIT_CONFIG",
    "GIT_CONFIG_COUNT",
    "GIT_CONFIG_PARAMETERS",
    "GIT_DIR",
    "GIT_GRAFT_FILE",
    "GIT_IMPLICIT_WORK_TREE",
    "GIT_INDEX_FILE",
    "GIT_NO_REPLACE_OBJECTS",
    "GIT_OBJECT_DIRECTORY",
    "GIT_PREFIX",
    "GIT_SHALLOW_FILE",
    "GIT_WORK_TREE",
];

fn base_command() -> Command {
    let mut command = Command::new(git_executable());
    for variable in REPOSITORY_VARIABLES {
        command.env_remove(variable);
    }
    if let Some(path) = search_path() {
        command.env("PATH", path);
    }
    // There is no terminal to answer a prompt, so fail with Git's own message
    // instead of waiting forever.
    command.env("GIT_TERMINAL_PROMPT", "0");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

fn execute(mut command: Command, input: Option<&[u8]>) -> Result<Output> {
    command
        .stdin(if input.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = command
        .spawn()
        .context("Unable to run git. Check that Git is installed")?;

    // Feed stdin from its own thread: Git may fill its output pipe before it has
    // read all of its input.
    let writer = input.map(<[u8]>::to_vec).and_then(|input| {
        child
            .stdin
            .take()
            .map(|mut stdin| std::thread::spawn(move || stdin.write_all(&input)))
    });
    let stdout = Capture::start(child.stdout.take());
    let stderr = Capture::start(child.stderr.take());
    let status = child.wait().context("Unable to run git")?;
    let output = Output {
        status,
        stdout: stdout.finish(),
        stderr: stderr.finish(),
    };
    if let Some(writer) = writer {
        // A failed write means Git exited early; its own error is the useful one.
        let _ = writer.join();
    }

    if output.status.success() {
        return Ok(output);
    }

    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_owned();
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_owned();
    // Merge and commit report the actionable part on stdout ("CONFLICT ...",
    // "nothing to commit").
    let message = [stderr, stdout]
        .into_iter()
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("\n");
    if message.is_empty() {
        return Err(anyhow!("git exited with {}", output.status));
    }
    Err(anyhow!("{message}"))
}

/// Collects a child's output without waiting for the pipe to close. A hook that
/// starts a background process hands it the same pipe, and reading to the end
/// would then last as long as that process.
struct Capture {
    bytes: Arc<Mutex<Vec<u8>>>,
    finished: Receiver<()>,
}

impl Capture {
    fn start(pipe: Option<impl Read + Send + 'static>) -> Self {
        let bytes = Arc::new(Mutex::new(Vec::new()));
        let (sender, finished) = std::sync::mpsc::channel();
        if let Some(mut pipe) = pipe {
            let bytes = Arc::clone(&bytes);
            std::thread::spawn(move || {
                let mut buffer = [0; 64 * 1024];
                while let Ok(count @ 1..) = pipe.read(&mut buffer) {
                    lock_unpoisoned(&bytes).extend_from_slice(&buffer[..count]);
                }
                let _ = sender.send(());
            });
        }
        Self { bytes, finished }
    }

    /// Call once the child has exited. What it wrote is already in the pipe, so
    /// stop as soon as nothing more arrives.
    fn finish(self) -> Vec<u8> {
        let mut length = 0;
        while let Err(RecvTimeoutError::Timeout) =
            self.finished.recv_timeout(Duration::from_millis(400))
        {
            let current = lock_unpoisoned(&self.bytes).len();
            if current == length {
                break;
            }
            length = current;
        }
        std::mem::take(&mut *lock_unpoisoned(&self.bytes))
    }
}

fn git_executable() -> &'static str {
    static GIT: OnceLock<&'static str> = OnceLock::new();
    GIT.get_or_init(|| {
        if cfg!(windows) {
            return "git";
        }
        [
            "/opt/homebrew/bin/git",
            "/usr/local/bin/git",
            "/usr/bin/git",
        ]
        .into_iter()
        .find(|candidate| Path::new(candidate).is_file())
        .unwrap_or("git")
    })
}

/// The PATH for Git and anything it launches: hooks, credential helpers, LFS.
///
/// Apps opened from Finder or a desktop launcher get a minimal PATH, so hooks
/// that need `node` or `git-lfs` would fail here yet pass in a terminal.
fn search_path() -> Option<&'static OsString> {
    static SEARCH_PATH: OnceLock<Option<OsString>> = OnceLock::new();
    SEARCH_PATH
        .get_or_init(|| {
            if cfg!(windows) {
                return None;
            }
            let mut directories: Vec<PathBuf> = Vec::new();
            let inherited = std::env::var_os("PATH").unwrap_or_default();
            let login = login_shell_path().unwrap_or_default();
            let fallback = OsString::from(
                "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",
            );
            for source in [&login, &inherited, &fallback] {
                for directory in std::env::split_paths(source) {
                    if directory.is_absolute() && !directories.contains(&directory) {
                        directories.push(directory);
                    }
                }
            }
            std::env::join_paths(directories).ok()
        })
        .as_ref()
}

/// Asks the user's shell for its PATH. Skipped when launched from a terminal,
/// where the inherited PATH is already right.
#[cfg(unix)]
fn login_shell_path() -> Option<OsString> {
    use std::os::unix::ffi::OsStringExt;
    use std::time::Instant;

    if cfg!(test) || std::env::var_os("TERM").is_some() {
        return None;
    }

    const MARKER: &[u8] = b"__HYDRAGIT_PATH__";
    let shell = std::env::var_os("SHELL")?;
    let mut child = Command::new(shell)
        .args(["-ilc", "printf '__HYDRAGIT_PATH__%s__HYDRAGIT_PATH__' \"$PATH\""])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;

    let capture = Capture::start(child.stdout.take());
    // A slow or interactive shell profile must not hold up the app.
    let deadline = Instant::now() + Duration::from_secs(4);
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if Instant::now() < deadline => {
                std::thread::sleep(Duration::from_millis(20));
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }

    let stdout = capture.finish();
    let find = |from: usize| {
        stdout[from..]
            .windows(MARKER.len())
            .position(|window| window == MARKER)
            .map(|index| index + from)
    };
    let start = find(0)? + MARKER.len();
    let end = find(start)?;
    Some(OsString::from_vec(stdout[start..end].to_vec()))
}

#[cfg(not(unix))]
fn login_shell_path() -> Option<OsString> {
    None
}
