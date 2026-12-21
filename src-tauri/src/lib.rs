mod commands;
mod desktop;
mod git;
mod imports;
mod models;
mod paths;
mod ssh;
mod state;
mod storage;
#[cfg(test)]
mod test_support;
mod watcher;

use crate::state::AppState;
use std::path::Path;

pub fn run() {
    let mut builder = tauri::Builder::default();

    // An isolated QA session runs next to the user's own HydraGit, so it must
    // neither hand its folders over to it nor share its window position.
    if !paths::is_isolated_session() {
        use tauri_plugin_window_state::StateFlags;

        builder = builder
            // Has to come first: a second launch exits here.
            .plugin(tauri_plugin_single_instance::init(|app, args, directory| {
                desktop::show_main_window(app);
                desktop::open_repositories(
                    app,
                    desktop::folders_from_args(args, Path::new(&directory)),
                );
            }))
            .plugin(
                tauri_plugin_window_state::Builder::default()
                    .with_state_flags(StateFlags::all() - StateFlags::VISIBLE)
                    .build(),
            );
    }

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::new())
        .manage(watcher::RepositoryWatcher::default())
        .menu(desktop::build_menu)
        .on_menu_event(desktop::handle_menu_event)
        .on_window_event(|window, event| {
            // Closing the window keeps a Mac app running; the Dock brings it back.
            #[cfg(target_os = "macos")]
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                use tauri::Manager;
                api.prevent_close();
                let _ = window.app_handle().hide();
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (window, event);
        })
        .setup(|app| {
            let directory = std::env::current_dir().unwrap_or_default();
            let folders = desktop::folders_from_args(std::env::args(), &directory);
            desktop::open_repositories(app.handle(), folders);
            desktop::show_window_eventually(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app::get_state,
            commands::app::take_startup_notice,
            commands::app::reset_all_data,
            commands::app::update_preferences,
            commands::profiles::create_profile,
            commands::profiles::update_profile,
            commands::profiles::update_profile_ssh,
            commands::profiles::update_integration,
            commands::profiles::disconnect_integration,
            commands::profiles::generate_profile_ssh_key,
            commands::profiles::select_profile,
            commands::profiles::delete_profile,
            commands::imports::list_import_sources,
            commands::imports::preview_import,
            commands::imports::apply_imports,
            commands::repos::open_repo,
            commands::repos::clone_repo,
            commands::repos::init_repo,
            commands::repos::select_tab,
            commands::repos::close_tab,
            commands::repos::reorder_tab,
            commands::repos::load_repo_snapshot,
            commands::repos::load_commit_details,
            commands::repos::load_commit_file_diff,
            commands::repos::load_working_tree_file_diff,
            commands::repos::load_conflict_file,
            commands::repos::fetch_repo,
            commands::repos::push_repo,
            commands::repos::pull_repo,
            commands::repos::stage_all_changes,
            commands::repos::stage_paths_changes,
            commands::repos::unstage_paths_changes,
            commands::repos::discard_paths_changes,
            commands::repos::ignore_path_change,
            commands::repos::stash_changes,
            commands::repos::pop_stash,
            commands::repos::checkout_branch,
            commands::repos::checkout_commit,
            commands::repos::create_branch,
            commands::repos::delete_branch,
            commands::repos::commit_changes,
            commands::repos::undo_last_commit,
            commands::repos::cherry_pick_commit,
            commands::repos::revert_commit,
            commands::repos::abort_operation,
            commands::repos::continue_operation,
            commands::repos::save_conflict_resolution,
            commands::repos::resolve_conflict_side,
            commands::system::take_pending_repositories,
            commands::system::set_repository_menu_enabled,
            commands::system::watch_repository,
            commands::system::show_window,
            commands::system::reveal_in_file_manager,
            commands::system::open_in_terminal,
            commands::system::open_on_remote,
            commands::system::load_avatar,
        ])
        .build(tauri::generate_context!())
        .expect("error while starting HydraGit")
        .run(|app, event| {
            #[cfg(target_os = "macos")]
            match event {
                tauri::RunEvent::Opened { urls } => {
                    let folders = urls
                        .iter()
                        .filter_map(|url| url.to_file_path().ok())
                        .filter_map(|path| desktop::folder_containing(&path))
                        .collect();
                    desktop::open_repositories(app, folders);
                }
                tauri::RunEvent::Reopen { .. } => desktop::show_main_window(app),
                _ => {}
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app, event);
        });
}
