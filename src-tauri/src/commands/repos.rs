use crate::git::{
    CommitDetails, ConflictFile, ConflictSide, GitIdentity, RepoSnapshot, SnapshotOptions,
    branching, commit, history, staging, utils,
};
use crate::models::{AppPreferences, PersistedState};
use crate::state::AppState;
use anyhow::Result;
use std::path::Path;
use tauri::State;

#[tauri::command]
pub async fn open_repo(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    store
        .add_repo_tab(&profile_id, &repo_path)
        .map_err(|error| error.to_string())?;
    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
pub async fn clone_repo(
    state: State<'_, AppState>,
    profile_id: String,
    url: String,
    destination_parent: String,
    folder_name: String,
) -> Result<PersistedState, String> {
    let identity = {
        let store = state
            .store
            .lock()
            .map_err(|_| "State lock poisoned".to_owned())?;
        store
            .identity_for_profile(&profile_id)
            .map_err(|error| error.to_string())?
    };

    let destination = Path::new(&destination_parent).join(folder_name.trim());
    let destination_string = destination.to_string_lossy().to_string();
    tauri::async_runtime::spawn_blocking(move || {
        utils::clone_repo(&url, &destination_string, &identity)
    })
    .await
    .map_err(|error| error.to_string())?
    .map_err(|error| error.to_string())?;

    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    store
        .add_repo_tab(&profile_id, &destination.to_string_lossy())
        .map_err(|error| error.to_string())?;
    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
pub async fn init_repo(
    state: State<'_, AppState>,
    profile_id: String,
    destination_parent: String,
    folder_name: String,
) -> Result<PersistedState, String> {
    let (identity, default_branch_name) = {
        let store = state
            .store
            .lock()
            .map_err(|_| "State lock poisoned".to_owned())?;
        (
            store
                .identity_for_profile(&profile_id)
                .map_err(|error| error.to_string())?,
            store.persisted.preferences.default_branch_name.clone(),
        )
    };

    let destination = Path::new(&destination_parent).join(folder_name.trim());
    let destination_string = destination.to_string_lossy().to_string();
    tauri::async_runtime::spawn_blocking(move || {
        commit::init_repo(&destination_string, &identity, &default_branch_name)
    })
    .await
    .map_err(|error| error.to_string())?
    .map_err(|error| error.to_string())?;

    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    store
        .add_repo_tab(&profile_id, &destination.to_string_lossy())
        .map_err(|error| error.to_string())?;
    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
pub async fn select_tab(
    state: State<'_, AppState>,
    profile_id: String,
    tab_id: String,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    let profile_idx = store
        .profile_index(&profile_id)
        .map_err(|error| error.to_string())?;
    let profile = &mut store.persisted.profiles[profile_idx];
    if !profile.tabs.iter().any(|tab| tab.id == tab_id) {
        return Err(format!("Tab {tab_id} was not found"));
    }
    profile.active_tab_id = Some(tab_id);
    store.persisted.active_profile_id = Some(profile_id);
    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
pub async fn close_tab(
    state: State<'_, AppState>,
    profile_id: String,
    tab_id: String,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    let profile_idx = store
        .profile_index(&profile_id)
        .map_err(|error| error.to_string())?;
    let profile = &mut store.persisted.profiles[profile_idx];
    profile.tabs.retain(|tab| tab.id != tab_id);
    if profile.active_tab_id.as_deref() == Some(&tab_id) {
        profile.active_tab_id = profile.tabs.first().map(|tab| tab.id.clone());
    }
    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
pub async fn reorder_tab(
    state: State<'_, AppState>,
    profile_id: String,
    dragged_tab_id: String,
    target_tab_id: Option<String>,
    place_after: bool,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    store
        .reorder_repo_tab(
            &profile_id,
            &dragged_tab_id,
            target_tab_id.as_deref(),
            place_after,
        )
        .map_err(|error| error.to_string())?;
    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
pub async fn load_repo_snapshot(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
) -> Result<RepoSnapshot, String> {
    let _ = profile_id;
    let mut snapshot_options = {
        let store = state
            .store
            .lock()
            .map_err(|_| "State lock poisoned".to_owned())?;
        store.snapshot_options()
    };
    if let Some(limit) = commit_limit {
        snapshot_options.commit_limit = limit.clamp(50, 5000);
    }
    tauri::async_runtime::spawn_blocking(move || {
        history::load_snapshot(&repo_path, snapshot_options)
    })
    .await
    .map_err(|error| error.to_string())?
    .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn load_commit_details(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_hash: String,
) -> Result<CommitDetails, String> {
    let _ = state;
    let _ = profile_id;
    tauri::async_runtime::spawn_blocking(move || {
        history::load_commit_details(&repo_path, &commit_hash)
    })
    .await
    .map_err(|error| error.to_string())?
    .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn load_commit_file_diff(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_hash: String,
    file_path: String,
) -> Result<String, String> {
    let _ = state;
    let _ = profile_id;
    tauri::async_runtime::spawn_blocking(move || {
        history::load_commit_file_diff(&repo_path, &commit_hash, &file_path)
    })
    .await
    .map_err(|error| error.to_string())?
    .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn load_working_tree_file_diff(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    file_path: String,
    staged: bool,
    untracked: bool,
) -> Result<String, String> {
    let _ = state;
    let _ = profile_id;
    tauri::async_runtime::spawn_blocking(move || {
        history::load_working_tree_file_diff(&repo_path, &file_path, staged, untracked)
    })
    .await
    .map_err(|error| error.to_string())?
    .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn resolve_conflict_side(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    file_path: String,
    side: String,
) -> Result<RepoSnapshot, String> {
    let side = match side.as_str() {
        "ours" => ConflictSide::Ours,
        "theirs" => ConflictSide::Theirs,
        _ => return Err(format!("Unknown conflict side {side}")),
    };

    run_repo_action(
        state,
        profile_id,
        repo_path,
        move |identity, repo_path, preferences| {
            staging::resolve_conflict_side(
                &repo_path,
                &identity,
                &file_path,
                side,
                SnapshotOptions {
                    commit_limit: preferences.graph_commit_limit,
                },
            )
        },
    )
    .await
}

#[tauri::command]
pub async fn fetch_repo(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(
        state,
        profile_id,
        repo_path,
        |identity, repo_path, preferences| {
            utils::fetch(
                &repo_path,
                &identity,
                SnapshotOptions {
                    commit_limit: preferences.graph_commit_limit,
                },
                preferences.auto_prune,
            )
        },
    )
    .await
}

#[tauri::command]
pub async fn push_repo(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(
        state,
        profile_id,
        repo_path,
        |identity, repo_path, preferences| {
            utils::push(
                &repo_path,
                &identity,
                SnapshotOptions {
                    commit_limit: preferences.graph_commit_limit,
                },
            )
        },
    )
    .await
}

#[tauri::command]
pub async fn pull_repo(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(
        state,
        profile_id,
        repo_path,
        |identity, repo_path, preferences| {
            utils::pull(
                &repo_path,
                &identity,
                SnapshotOptions {
                    commit_limit: preferences.graph_commit_limit,
                },
                preferences.auto_prune,
            )
        },
    )
    .await
}

#[tauri::command]
pub async fn stage_all_changes(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(
        state,
        profile_id,
        repo_path,
        |identity, repo_path, preferences| {
            staging::stage_all(
                &repo_path,
                &identity,
                SnapshotOptions {
                    commit_limit: preferences.graph_commit_limit,
                },
            )
        },
    )
    .await
}

#[tauri::command]
pub async fn stage_file_change(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    file_path: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(
        state,
        profile_id,
        repo_path,
        move |identity, repo_path, preferences| {
            staging::stage_file(
                &repo_path,
                &identity,
                &file_path,
                SnapshotOptions {
                    commit_limit: preferences.graph_commit_limit,
                },
            )
        },
    )
    .await
}

#[tauri::command]
pub async fn unstage_file_change(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    file_path: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(
        state,
        profile_id,
        repo_path,
        move |identity, repo_path, preferences| {
            staging::unstage_file(
                &repo_path,
                &identity,
                &file_path,
                SnapshotOptions {
                    commit_limit: preferences.graph_commit_limit,
                },
            )
        },
    )
    .await
}

#[tauri::command]
pub async fn discard_path_change(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    file_path: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(
        state,
        profile_id,
        repo_path,
        move |identity, repo_path, preferences| {
            staging::discard_path(
                &repo_path,
                &identity,
                &file_path,
                SnapshotOptions {
                    commit_limit: preferences.graph_commit_limit,
                },
            )
        },
    )
    .await
}

#[tauri::command]
pub async fn ignore_path_change(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    file_path: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(
        state,
        profile_id,
        repo_path,
        move |identity, repo_path, preferences| {
            staging::ignore_path(
                &repo_path,
                &identity,
                &file_path,
                SnapshotOptions {
                    commit_limit: preferences.graph_commit_limit,
                },
            )
        },
    )
    .await
}

#[tauri::command]
pub async fn stash_changes(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(
        state,
        profile_id,
        repo_path,
        |identity, repo_path, preferences| {
            staging::stash(
                &repo_path,
                &identity,
                SnapshotOptions {
                    commit_limit: preferences.graph_commit_limit,
                },
            )
        },
    )
    .await
}

#[tauri::command]
pub async fn pop_stash(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(
        state,
        profile_id,
        repo_path,
        |identity, repo_path, preferences| {
            staging::pop_stash(
                &repo_path,
                &identity,
                SnapshotOptions {
                    commit_limit: preferences.graph_commit_limit,
                },
            )
        },
    )
    .await
}

#[tauri::command]
pub async fn checkout_branch(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    branch_name: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(
        state,
        profile_id,
        repo_path,
        move |identity, repo_path, preferences| {
            branching::checkout_branch(
                &repo_path,
                &identity,
                &branch_name,
                SnapshotOptions {
                    commit_limit: preferences.graph_commit_limit,
                },
            )
        },
    )
    .await
}

#[tauri::command]
pub async fn checkout_commit(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_hash: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(
        state,
        profile_id,
        repo_path,
        move |identity, repo_path, preferences| {
            branching::checkout_commit(
                &repo_path,
                &identity,
                &commit_hash,
                SnapshotOptions {
                    commit_limit: preferences.graph_commit_limit,
                },
            )
        },
    )
    .await
}

#[tauri::command]
pub async fn create_branch(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    branch_name: String,
    start_point: Option<String>,
) -> Result<RepoSnapshot, String> {
    run_repo_action(
        state,
        profile_id,
        repo_path,
        move |identity, repo_path, preferences| {
            branching::create_branch(
                &repo_path,
                &identity,
                &branch_name,
                start_point.as_deref(),
                SnapshotOptions {
                    commit_limit: preferences.graph_commit_limit,
                },
            )
        },
    )
    .await
}

#[tauri::command]
pub async fn commit_changes(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    summary: String,
    description: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(
        state,
        profile_id,
        repo_path,
        move |identity, repo_path, preferences| {
            commit::commit(
                &repo_path,
                &identity,
                &summary,
                &description,
                SnapshotOptions {
                    commit_limit: preferences.graph_commit_limit,
                },
            )
        },
    )
    .await
}

#[tauri::command]
pub async fn load_conflict_file(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    file_path: String,
) -> Result<ConflictFile, String> {
    let _ = state;
    let _ = profile_id;
    tauri::async_runtime::spawn_blocking(move || {
        staging::load_conflict_file(&repo_path, &file_path)
    })
    .await
    .map_err(|error| error.to_string())?
    .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn save_conflict_resolution(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    file_path: String,
    resolved_content: String,
    stage_after: bool,
) -> Result<RepoSnapshot, String> {
    run_repo_action(
        state,
        profile_id,
        repo_path,
        move |identity, repo_path, preferences| {
            staging::save_conflict_resolution(
                &repo_path,
                &identity,
                &file_path,
                &resolved_content,
                stage_after,
                SnapshotOptions {
                    commit_limit: preferences.graph_commit_limit,
                },
            )
        },
    )
    .await
}

async fn run_repo_action<F>(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    operation: F,
) -> Result<RepoSnapshot, String>
where
    F: FnOnce(GitIdentity, String, AppPreferences) -> Result<RepoSnapshot> + Send + 'static,
{
    let (identity, preferences) = {
        let store = state
            .store
            .lock()
            .map_err(|_| "State lock poisoned".to_owned())?;
        (
            store
                .identity_for_profile(&profile_id)
                .map_err(|error| error.to_string())?,
            store.persisted.preferences.clone(),
        )
    };

    tauri::async_runtime::spawn_blocking(move || {
        utils::sync_repo_identity(&repo_path, &identity)?;
        operation(identity, repo_path, preferences)
    })
    .await
    .map_err(|error| error.to_string())?
    .map_err(|error| error.to_string())
}
