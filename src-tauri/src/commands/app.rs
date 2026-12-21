use super::display_error;
use crate::models::{
    AppPreferences, MAX_SIDEBAR_WIDTH, MIN_SIDEBAR_WIDTH, PersistedState, UpdatePreferencesInput,
};
use crate::state::AppState;
use anyhow::{Result, bail};
use tauri::State;

#[tauri::command]
pub async fn get_state(state: State<'_, AppState>) -> Result<PersistedState, String> {
    Ok(state.lock().persisted.clone())
}

/// A problem found while loading settings, reported once.
#[tauri::command]
pub async fn take_startup_notice(state: State<'_, AppState>) -> Result<Option<String>, String> {
    Ok(state.lock().take_startup_notice())
}

#[tauri::command]
pub async fn reset_all_data(state: State<'_, AppState>) -> Result<PersistedState, String> {
    state
        .update(|store| {
            store.persisted = PersistedState {
                // SSH keys on disk are named after profile ids. Reusing an id
                // would hand a new profile the keys of a deleted one.
                next_id: store.persisted.next_id,
                ..PersistedState::default()
            };
            Ok(())
        })
        .map_err(display_error)
}

#[tauri::command]
pub async fn update_preferences(
    state: State<'_, AppState>,
    input: UpdatePreferencesInput,
) -> Result<PersistedState, String> {
    state
        .update(|store| {
            let default_branch_name = input.default_branch_name.trim();
            if !git2::Branch::name_is_valid(default_branch_name).unwrap_or(false) {
                bail!("{default_branch_name:?} is not a valid branch name");
            }

            store.persisted.preferences = AppPreferences {
                auto_fetch_interval_minutes: input.auto_fetch_interval_minutes.min(60),
                auto_prune: input.auto_prune,
                default_branch_name: default_branch_name.to_owned(),
                graph_commit_limit: input.graph_commit_limit.clamp(50, 5000),
                lazy_load_graph: input.lazy_load_graph,
                remember_tabs: input.remember_tabs,
                pull_strategy: input.pull_strategy,
                auto_stash: input.auto_stash,
                confirm_discard: input.confirm_discard,
                date_format: input.date_format,
                diff_tab_width: input.diff_tab_width.clamp(1, 8),
                left_sidebar_width: input
                    .left_sidebar_width
                    .clamp(MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH),
                right_sidebar_width: input
                    .right_sidebar_width
                    .clamp(MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH),
            };
            Ok(())
        })
        .map_err(display_error)
}
