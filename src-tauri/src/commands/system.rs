//! Integration with the desktop around HydraGit.

use super::display_error;
use crate::desktop;
use crate::git::remote;
use crate::git::utils::{ensure_commit_hash, ensure_repo_relative, read_repo_config_value};
use crate::state::AppState;
use crate::watcher::RepositoryWatcher;
use anyhow::{Context, Result, anyhow, bail};
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

const MAX_AVATAR_BYTES: u64 = 5 * 1024 * 1024;

/// Folders passed on the command line, dropped on the Dock icon, or opened from
/// the file manager since the last call.
#[tauri::command]
pub async fn take_pending_repositories(
    state: State<'_, AppState>,
) -> Result<Vec<String>, String> {
    Ok(state.take_queued_repositories())
}

/// Enables the menu items that only make sense with a repository on screen.
#[tauri::command]
pub async fn set_repository_menu_enabled(app: AppHandle, enabled: bool) -> Result<(), String> {
    desktop::set_repository_menu_enabled(&app, enabled).map_err(|error| error.to_string())
}

/// Reports changes in one repository, the one on screen. No path stops watching.
#[tauri::command]
pub async fn watch_repository(
    app: AppHandle,
    watcher: State<'_, RepositoryWatcher>,
    repo_path: Option<String>,
) -> Result<(), String> {
    let Some(repo_path) = repo_path else {
        watcher.stop();
        return Ok(());
    };
    let changed = repo_path.clone();
    watcher
        .watch(&repo_path, move || desktop::report_repository_change(&app, &changed))
        .map_err(display_error)
}

/// The window starts hidden and appears with its first frame already drawn.
#[tauri::command]
pub async fn show_window(app: AppHandle) -> Result<(), String> {
    desktop::show_main_window(&app);
    Ok(())
}

#[tauri::command]
pub async fn reveal_in_file_manager(
    app: AppHandle,
    repo_path: String,
    file_path: Option<String>,
) -> Result<(), String> {
    reveal_target(&repo_path, file_path.as_deref())
        .and_then(|target| Ok(app.opener().reveal_item_in_dir(target)?))
        .map_err(display_error)
}

fn reveal_target(repo_path: &str, file_path: Option<&str>) -> Result<PathBuf> {
    let repo = Path::new(repo_path);
    let Some(file_path) = file_path else {
        return Ok(repo.to_owned());
    };
    ensure_repo_relative(file_path)?;
    // A deleted file has nothing to show; its closest remaining folder does.
    repo.join(file_path)
        .ancestors()
        .take_while(|candidate| candidate.starts_with(repo))
        .find(|candidate| candidate.exists())
        .map(Path::to_owned)
        .ok_or_else(|| anyhow!("{repo_path} no longer exists"))
}

#[tauri::command]
pub async fn open_in_terminal(repo_path: String) -> Result<(), String> {
    launch_terminal(Path::new(&repo_path)).map_err(display_error)
}

fn launch_terminal(directory: &Path) -> Result<()> {
    if !directory.is_dir() {
        bail!("{} no longer exists", directory.display());
    }

    #[cfg(target_os = "macos")]
    let candidates = {
        let mut open = Command::new("/usr/bin/open");
        open.args(["-a", "Terminal"]).arg(directory);
        [open]
    };
    #[cfg(windows)]
    let candidates = {
        let mut terminal = Command::new("wt.exe");
        terminal.arg("-d").arg(directory);
        let mut prompt = Command::new("cmd.exe");
        prompt.args(["/C", "start", "cmd.exe"]);
        [terminal, prompt]
    };
    #[cfg(not(any(target_os = "macos", windows)))]
    let candidates = [
        "x-terminal-emulator",
        "gnome-terminal",
        "konsole",
        "xfce4-terminal",
        "xterm",
    ]
    .map(Command::new);

    for mut command in candidates {
        if let Ok(mut child) = command.current_dir(directory).spawn() {
            // Reap the launcher so it does not linger as a zombie process.
            std::thread::spawn(move || child.wait());
            return Ok(());
        }
    }
    bail!("No terminal application was found")
}

/// Opens the repository, or one of its commits, on the host it was cloned from.
#[tauri::command]
pub async fn open_on_remote(
    app: AppHandle,
    repo_path: String,
    commit_hash: Option<String>,
) -> Result<(), String> {
    remote_page(&repo_path, commit_hash.as_deref())
        .and_then(|url| Ok(app.opener().open_url(url, None::<&str>)?))
        .map_err(display_error)
}

fn remote_page(repo_path: &str, commit_hash: Option<&str>) -> Result<String> {
    let url = read_repo_config_value(repo_path, "remote.origin.url")?
        .context("This repository has no remote called origin")?;
    match commit_hash {
        Some(hash) => {
            ensure_commit_hash(hash)?;
            remote::commit_url(&url, hash)
        }
        None => remote::web_url(&url),
    }
    .context("The remote of this repository has no web page")
}

/// Loads a profile picture. The webview has no file system access of its own.
#[tauri::command]
pub async fn load_avatar(path: String) -> Result<tauri::ipc::Response, String> {
    read_avatar(Path::new(&path))
        .map(tauri::ipc::Response::new)
        .map_err(display_error)
}

fn read_avatar(path: &Path) -> Result<Vec<u8>> {
    let metadata = std::fs::metadata(path)?;
    if !metadata.is_file() || metadata.len() > MAX_AVATAR_BYTES {
        bail!("{} cannot be used as a picture", path.display());
    }
    let bytes = std::fs::read(path)?;
    let is_image = bytes.starts_with(b"\x89PNG")
        || bytes.starts_with(b"\xFF\xD8\xFF")
        || bytes.starts_with(b"GIF8")
        || (bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP".as_slice()));
    if !is_image {
        bail!("{} is not a PNG, JPEG, GIF, or WebP image", path.display());
    }
    Ok(bytes)
}
