mod commands;
mod git;
mod imports;
mod models;
mod ssh;
mod state;
mod storage;

use crate::commands::{
    apply_imports, checkout_branch, checkout_commit, clone_repo, close_tab, commit_changes,
    create_branch, create_profile, delete_profile, discard_path_change, disconnect_integration,
    fetch_repo, generate_profile_ssh_key, get_state, ignore_path_change, init_repo,
    list_import_sources, load_commit_details, load_commit_file_diff, load_conflict_file,
    load_repo_snapshot, load_working_tree_file_diff, open_repo, pop_stash, preview_import,
    pull_repo, push_repo, reorder_tab, reset_all_data, resolve_conflict_side,
    save_conflict_resolution, select_profile, select_tab, stage_all_changes, stage_file_change,
    stash_changes, unstage_file_change, update_integration, update_preferences, update_profile,
    update_profile_ssh,
};
use crate::state::AppState;
use tauri::image::Image;
use tauri::menu::{AboutMetadata, Menu, PredefinedMenuItem, Submenu};

pub(crate) const APP_ORG: &str = "Project K";
pub(crate) const APP_AUTHOR: &str = "HydraGit";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .menu(|handle| {
            let icon = Image::from_bytes(include_bytes!("../icons/icon.png")).ok();

            let about_metadata = AboutMetadata {
                name: Some("HydraGit".into()),
                version: Some("0.1.0".into()),
                short_version: Some("0.1".into()),
                copyright: Some("\u{00a9} 2026 Project K. All rights reserved.".into()),
                credits: Some("Made by Victor Xirau".into()),
                icon,
                ..Default::default()
            };

            let app_menu = Submenu::with_items(
                handle,
                "HydraGit",
                true,
                &[
                    &PredefinedMenuItem::about(
                        handle,
                        Some("About HydraGit"),
                        Some(about_metadata),
                    )?,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::services(handle, None)?,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::hide(handle, None)?,
                    &PredefinedMenuItem::hide_others(handle, None)?,
                    &PredefinedMenuItem::show_all(handle, None)?,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::quit(handle, None)?,
                ],
            )?;

            let file_menu = Submenu::with_items(
                handle,
                "File",
                true,
                &[&PredefinedMenuItem::close_window(handle, None)?],
            )?;

            let edit_menu = Submenu::with_items(
                handle,
                "Edit",
                true,
                &[
                    &PredefinedMenuItem::undo(handle, None)?,
                    &PredefinedMenuItem::redo(handle, None)?,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::cut(handle, None)?,
                    &PredefinedMenuItem::copy(handle, None)?,
                    &PredefinedMenuItem::paste(handle, None)?,
                    &PredefinedMenuItem::select_all(handle, None)?,
                ],
            )?;

            let view_menu = Submenu::with_items(
                handle,
                "View",
                true,
                &[&PredefinedMenuItem::fullscreen(handle, None)?],
            )?;

            let window_menu = Submenu::with_items(
                handle,
                "Window",
                true,
                &[
                    &PredefinedMenuItem::minimize(handle, None)?,
                    &PredefinedMenuItem::maximize(handle, None)?,
                ],
            )?;

            let help_menu = Submenu::with_items(
                handle,
                "Help",
                true,
                &[&PredefinedMenuItem::about(
                    handle,
                    Some("About HydraGit"),
                    None,
                )?],
            )?;

            Menu::with_items(
                handle,
                &[
                    &app_menu,
                    &file_menu,
                    &edit_menu,
                    &view_menu,
                    &window_menu,
                    &help_menu,
                ],
            )
        })
        .manage(AppState::new())
        .invoke_handler(tauri::generate_handler![
            get_state,
            update_preferences,
            reset_all_data,
            create_profile,
            update_profile,
            update_profile_ssh,
            update_integration,
            disconnect_integration,
            generate_profile_ssh_key,
            select_profile,
            delete_profile,
            open_repo,
            list_import_sources,
            preview_import,
            apply_imports,
            clone_repo,
            init_repo,
            select_tab,
            close_tab,
            reorder_tab,
            load_repo_snapshot,
            load_commit_details,
            load_commit_file_diff,
            load_working_tree_file_diff,
            fetch_repo,
            pull_repo,
            push_repo,
            stage_all_changes,
            stage_file_change,
            unstage_file_change,
            discard_path_change,
            ignore_path_change,
            stash_changes,
            pop_stash,
            checkout_branch,
            checkout_commit,
            create_branch,
            commit_changes,
            load_conflict_file,
            save_conflict_resolution,
            resolve_conflict_side
        ])
        .run(tauri::generate_context!())
        .expect("error while running HydraGit");
}
