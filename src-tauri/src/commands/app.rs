use crate::models::{AppPreferences, PersistedState, UpdatePreferencesInput};
use crate::state::AppState;
use anyhow::Result;
use tauri::State;

#[tauri::command]
pub async fn get_state(state: State<'_, AppState>) -> Result<PersistedState, String> {
    let store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
pub async fn reset_all_data(state: State<'_, AppState>) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    // Reset to default state
    store.persisted = PersistedState::default();
    
    // Save the empty state
    store.save().map_err(|error| error.to_string())?;
    
    Ok(store.persisted.clone())
}

#[tauri::command]
pub async fn update_preferences(
    state: State<'_, AppState>,
    input: UpdatePreferencesInput,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    let default_branch_name = input.default_branch_name.trim();
    if default_branch_name.is_empty() {
        return Err("Default branch name is required".to_owned());
    }

    store.persisted.preferences = AppPreferences {
        auto_fetch_interval_minutes: input.auto_fetch_interval_minutes.min(60),
        auto_prune: input.auto_prune,
        default_branch_name: default_branch_name.to_owned(),
        graph_commit_limit: input.graph_commit_limit.clamp(50, 5000),
        lazy_load_graph: input.lazy_load_graph,
        remember_tabs: input.remember_tabs,
    };

    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}
