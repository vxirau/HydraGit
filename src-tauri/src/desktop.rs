//! Application menu, window lifecycle, and folders handed over by the system.

use crate::state::AppState;
use std::path::{Path, PathBuf};
use tauri::image::Image;
use tauri::menu::{
    AboutMetadata, HELP_SUBMENU_ID, Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu,
    WINDOW_SUBMENU_ID,
};
use tauri::{AppHandle, Emitter, Manager, Wry};
use tauri_plugin_opener::OpenerExt;

const MAIN_WINDOW: &str = "main";
const MENU_EVENT: &str = "menu-action";
const CHANGE_EVENT: &str = "repository-changed";
const REPOSITORIES_EVENT: &str = "repositories-pending";
const PROJECT_URL: &str = env!("CARGO_PKG_REPOSITORY");

struct RepositoryMenuItems(Vec<MenuItem<Wry>>);

pub fn build_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let item = |id: &str, label: &str, shortcut: Option<&str>| {
        MenuItem::with_id(app, id, label, true, shortcut)
    };
    let mut repository_items = Vec::new();
    let mut repository_item = |id: &str, label: &str, shortcut: Option<&str>| {
        let item = MenuItem::with_id(app, id, label, false, shortcut)?;
        repository_items.push(item.clone());
        tauri::Result::Ok(item)
    };
    let separator = || PredefinedMenuItem::separator(app);

    let about = PredefinedMenuItem::about(
        app,
        Some("About HydraGit"),
        Some(AboutMetadata {
            name: Some("HydraGit".into()),
            version: Some(app.package_info().version.to_string()),
            copyright: Some("\u{00a9} 2026 Victor Xirau Guardans. MIT License.".into()),
            website: Some(PROJECT_URL.into()),
            icon: Image::from_bytes(include_bytes!("../icons/icon.png")).ok(),
            ..Default::default()
        }),
    )?;
    let settings = item("settings", "Settings\u{2026}", Some("CmdOrCtrl+,"))?;

    let file_menu = Submenu::with_items(
        app,
        "File",
        true,
        &[
            &item("new-tab", "New Tab", Some("CmdOrCtrl+T"))?,
            &separator()?,
            &item("create-repository", "New Repository\u{2026}", Some("CmdOrCtrl+N"))?,
            &item("open-repository", "Open Repository\u{2026}", Some("CmdOrCtrl+O"))?,
            &item("clone-repository", "Clone Repository\u{2026}", Some("CmdOrCtrl+Shift+O"))?,
            &separator()?,
            &item("close-tab", "Close Tab", Some("CmdOrCtrl+W"))?,
        ],
    )?;

    let edit_menu = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &separator()?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
            &separator()?,
            &repository_item("search-history", "Search History", Some("CmdOrCtrl+F"))?,
        ],
    )?;

    let view_menu = Submenu::with_items(
        app,
        "View",
        true,
        &[
            &repository_item("toggle-sidebar", "Toggle Sidebar", Some("CmdOrCtrl+B"))?,
            #[cfg(target_os = "macos")]
            &separator()?,
            #[cfg(target_os = "macos")]
            &PredefinedMenuItem::fullscreen(app, None)?,
        ],
    )?;

    let reveal_label = if cfg!(target_os = "macos") {
        "Show in Finder"
    } else {
        "Show in File Manager"
    };
    let repository_menu = Submenu::with_items(
        app,
        "Repository",
        true,
        &[
            &repository_item("refresh", "Refresh", Some("CmdOrCtrl+R"))?,
            &separator()?,
            &repository_item("fetch", "Fetch", Some("CmdOrCtrl+Shift+T"))?,
            &repository_item("pull", "Pull", Some("CmdOrCtrl+Shift+P"))?,
            &repository_item("push", "Push", Some("CmdOrCtrl+P"))?,
            &separator()?,
            &repository_item("new-branch", "New Branch\u{2026}", Some("CmdOrCtrl+Shift+N"))?,
            &repository_item("stage-all", "Stage All Changes", Some("CmdOrCtrl+Shift+A"))?,
            &repository_item("stash", "Stash Changes", Some("CmdOrCtrl+Shift+S"))?,
            &separator()?,
            &repository_item("reveal", reveal_label, Some("CmdOrCtrl+Shift+F"))?,
            &repository_item("terminal", "Open in Terminal", Some("Ctrl+`"))?,
            &repository_item("open-remote", "View on Remote Host", Some("CmdOrCtrl+Shift+G"))?,
        ],
    )?;

    let window_menu = Submenu::with_id_and_items(
        app,
        WINDOW_SUBMENU_ID,
        "Window",
        true,
        &[
            &PredefinedMenuItem::minimize(app, None)?,
            &PredefinedMenuItem::maximize(app, None)?,
            &separator()?,
            &repository_item("next-tab", "Next Tab", Some("Ctrl+Tab"))?,
            &repository_item("previous-tab", "Previous Tab", Some("Ctrl+Shift+Tab"))?,
            &separator()?,
            &PredefinedMenuItem::close_window(app, None)?,
        ],
    )?;

    let help_menu = Submenu::with_id_and_items(
        app,
        HELP_SUBMENU_ID,
        "Help",
        true,
        &[
            &item("help-website", "HydraGit on GitHub", None)?,
            &item("help-issue", "Report an Issue", None)?,
        ],
    )?;

    let menu = Menu::with_items(
        app,
        &[
            &file_menu,
            &edit_menu,
            &view_menu,
            &repository_menu,
            &window_menu,
            &help_menu,
        ],
    )?;

    #[cfg(target_os = "macos")]
    menu.prepend(&Submenu::with_items(
        app,
        "HydraGit",
        true,
        &[
            &about,
            &separator()?,
            &settings,
            &separator()?,
            &PredefinedMenuItem::services(app, None)?,
            &separator()?,
            &PredefinedMenuItem::hide(app, None)?,
            &PredefinedMenuItem::hide_others(app, None)?,
            &PredefinedMenuItem::show_all(app, None)?,
            &separator()?,
            &PredefinedMenuItem::quit(app, None)?,
        ],
    )?)?;
    // Windows and Linux have no application menu, so its items move to the menus
    // where people look for them there.
    #[cfg(not(target_os = "macos"))]
    {
        file_menu.append_items(&[
            &separator()?,
            &settings,
            &separator()?,
            &PredefinedMenuItem::quit(app, None)?,
        ])?;
        help_menu.append_items(&[&separator()?, &about])?;
    }

    app.manage(RepositoryMenuItems(repository_items));
    Ok(menu)
}

pub fn set_repository_menu_enabled(app: &AppHandle, enabled: bool) -> tauri::Result<()> {
    if let Some(items) = app.try_state::<RepositoryMenuItems>() {
        for item in &items.0 {
            item.set_enabled(enabled)?;
        }
    }
    Ok(())
}

pub fn handle_menu_event(app: &AppHandle, event: MenuEvent) {
    match event.id().as_ref() {
        "help-website" => open_url(app, PROJECT_URL.to_owned()),
        "help-issue" => open_url(app, format!("{PROJECT_URL}/issues/new")),
        action => {
            show_main_window(app);
            let _ = app.emit_to(MAIN_WINDOW, MENU_EVENT, action);
        }
    }
}

fn open_url(app: &AppHandle, url: String) {
    let _ = app.opener().open_url(url, None::<&str>);
}

pub fn show_main_window(app: &AppHandle) {
    #[cfg(target_os = "macos")]
    let _ = app.show();
    if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn report_repository_change(app: &AppHandle, repo_path: &str) {
    let _ = app.emit_to(MAIN_WINDOW, CHANGE_EVENT, repo_path);
}

/// Shows the window even if the interface never reports that it is ready, so a
/// failure there is visible instead of looking like the app did not start.
pub fn show_window_eventually(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(3));
        let is_hidden = app
            .get_webview_window(MAIN_WINDOW)
            .is_some_and(|window| !window.is_visible().unwrap_or(true));
        if is_hidden {
            show_main_window(&app);
        }
    });
}

/// Hands folders to the UI. They wait in the queue until it asks for them, so
/// nothing is lost while the window is still loading.
pub fn open_repositories(app: &AppHandle, paths: Vec<String>) {
    if paths.is_empty() {
        return;
    }
    app.state::<AppState>().queue_repositories(paths);
    let _ = app.emit_to(MAIN_WINDOW, REPOSITORIES_EVENT, ());
}

/// Folders named on the command line, as in `hydragit .`.
pub fn folders_from_args<I>(args: I, working_directory: &Path) -> Vec<String>
where
    I: IntoIterator<Item = String>,
{
    args.into_iter()
        .skip(1)
        .filter(|argument| !argument.starts_with('-'))
        .filter_map(|argument| folder_containing(&working_directory.join(argument)))
        .collect()
}

/// Accepts a file too, and uses the folder it is in.
pub fn folder_containing(path: &Path) -> Option<String> {
    let path: PathBuf = path.canonicalize().ok()?;
    let folder = if path.is_dir() { &path } else { path.parent()? };
    let folder = folder.to_string_lossy();
    // Windows canonical paths carry a prefix that Git does not understand.
    Some(folder.strip_prefix(r"\\?\").unwrap_or(&folder).to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::TempDir;

    #[test]
    fn command_line_folders_resolve_against_the_working_directory() {
        let root = TempDir::new("args");
        std::fs::create_dir(root.path().join("repo")).unwrap();
        std::fs::write(root.path().join("file.txt"), "").unwrap();
        let args = ["hydragit", "repo", "--flag", "missing", "file.txt"].map(str::to_owned);

        let folders = folders_from_args(args, root.path());
        // Compare real paths, because Windows adds a prefix to them.
        let folders: Vec<_> = folders
            .iter()
            .map(|folder| Path::new(folder).canonicalize().unwrap())
            .collect();
        assert_eq!(folders, [root.path().join("repo"), root.path().to_owned()]);
    }
}
