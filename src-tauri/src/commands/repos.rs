use super::display_error;
use crate::git::{
    CommitDetails, ConflictFile, ConflictSide, GitIdentity, RepoSnapshot, SnapshotOptions,
    branching, commit, history, operations, staging, utils,
};
use crate::models::{AppPreferences, PersistedState};
use crate::state::{AppState, lock_unpoisoned};
use anyhow::{Result, anyhow, bail};
use std::path::{Component, Path};
use tauri::State;

#[tauri::command]
pub async fn open_repo(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
) -> Result<PersistedState, String> {
    state
        .update(|store| store.add_repo_tab(&profile_id, &repo_path))
        .map_err(display_error)
}

#[tauri::command]
pub async fn clone_repo(
    state: State<'_, AppState>,
    profile_id: String,
    url: String,
    destination_parent: String,
    folder_name: String,
) -> Result<PersistedState, String> {
    let identity = state
        .lock()
        .identity_for_profile(&profile_id)
        .map_err(display_error)?;
    let destination = new_repo_path(&destination_parent, &folder_name).map_err(display_error)?;

    let target = destination.clone();
    run_blocking(move || utils::clone_repo(url.trim(), &target, &identity)).await?;

    state
        .update(|store| store.add_repo_tab(&profile_id, &destination))
        .map_err(display_error)
}

#[tauri::command]
pub async fn init_repo(
    state: State<'_, AppState>,
    profile_id: String,
    destination_parent: String,
    folder_name: String,
) -> Result<PersistedState, String> {
    let default_branch_name = state
        .lock()
        .persisted
        .preferences
        .default_branch_name
        .clone();
    let destination = new_repo_path(&destination_parent, &folder_name).map_err(display_error)?;

    let target = destination.clone();
    run_blocking(move || commit::init_repo(&target, &default_branch_name)).await?;

    state
        .update(|store| store.add_repo_tab(&profile_id, &destination))
        .map_err(display_error)
}

/// The folder name comes from a text field, so make sure it stays one folder
/// inside the chosen parent.
fn new_repo_path(parent: &str, folder_name: &str) -> Result<String> {
    let parent = Path::new(parent.trim());
    let folder_name = folder_name.trim();
    let mut components = Path::new(folder_name).components();
    if !matches!(
        (components.next(), components.next()),
        (Some(Component::Normal(_)), None)
    ) {
        bail!("{folder_name:?} is not a valid folder name");
    }
    if !parent.is_absolute() || !parent.is_dir() {
        bail!("{} is not a folder", parent.display());
    }
    Ok(parent.join(folder_name).to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn select_tab(
    state: State<'_, AppState>,
    profile_id: String,
    tab_id: String,
) -> Result<PersistedState, String> {
    state
        .update(|store| {
            let profile = store.profile_mut(&profile_id)?;
            if !profile.tabs.iter().any(|tab| tab.id == tab_id) {
                bail!("Tab {tab_id} was not found");
            }
            profile.active_tab_id = Some(tab_id);
            store.persisted.active_profile_id = Some(profile_id);
            Ok(())
        })
        .map_err(display_error)
}

#[tauri::command]
pub async fn close_tab(
    state: State<'_, AppState>,
    profile_id: String,
    tab_id: String,
) -> Result<PersistedState, String> {
    state
        .update(|store| store.close_repo_tab(&profile_id, &tab_id))
        .map_err(display_error)
}

#[tauri::command]
pub async fn reorder_tab(
    state: State<'_, AppState>,
    profile_id: String,
    dragged_tab_id: String,
    target_tab_id: Option<String>,
    place_after: bool,
) -> Result<PersistedState, String> {
    state
        .update(|store| {
            store.reorder_repo_tab(
                &profile_id,
                &dragged_tab_id,
                target_tab_id.as_deref(),
                place_after,
            )
        })
        .map_err(display_error)
}

#[tauri::command]
pub async fn load_repo_snapshot(
    state: State<'_, AppState>,
    repo_path: String,
    commit_limit: Option<usize>,
) -> Result<RepoSnapshot, String> {
    let options = snapshot_options(&state.lock().persisted.preferences, commit_limit);
    run_blocking(move || history::load_snapshot(&repo_path, options)).await
}

#[tauri::command]
pub async fn load_commit_details(
    repo_path: String,
    commit_hash: String,
) -> Result<CommitDetails, String> {
    run_blocking(move || history::load_commit_details(&repo_path, &commit_hash)).await
}

#[tauri::command]
pub async fn load_commit_file_diff(
    repo_path: String,
    commit_hash: String,
    file_path: String,
    old_path: Option<String>,
) -> Result<String, String> {
    run_blocking(move || {
        history::load_commit_file_diff(&repo_path, &commit_hash, &file_path, old_path.as_deref())
    })
    .await
}

#[tauri::command]
pub async fn load_working_tree_file_diff(
    repo_path: String,
    file_path: String,
    staged: bool,
    untracked: bool,
) -> Result<String, String> {
    run_blocking(move || {
        history::load_working_tree_file_diff(&repo_path, &file_path, staged, untracked)
    })
    .await
}

#[tauri::command]
pub async fn load_conflict_file(
    repo_path: String,
    file_path: String,
) -> Result<ConflictFile, String> {
    run_blocking(move || staging::load_conflict_file(&repo_path, &file_path)).await
}

#[tauri::command]
pub async fn fetch_repo(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
) -> Result<RepoSnapshot, String> {
    run_remote_action(state, profile_id, repo_path, commit_limit, |repo| {
        utils::fetch(&repo.path, &repo.identity, repo.options, repo.preferences.auto_prune)
    })
    .await
}

#[tauri::command]
pub async fn push_repo(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
) -> Result<RepoSnapshot, String> {
    run_remote_action(state, profile_id, repo_path, commit_limit, |repo| {
        utils::push(&repo.path, &repo.identity, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn pull_repo(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, |repo| {
        utils::pull(&repo.path, &repo.identity, repo.options, repo.preferences.auto_prune, repo.preferences.pull_strategy, repo.preferences.auto_stash)
    })
    .await
}

#[tauri::command]
pub async fn stage_all_changes(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, |repo| {
        staging::stage_all(&repo.path, &repo.identity, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn stage_paths_changes(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
    file_paths: Vec<String>,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, move |repo| {
        staging::stage_paths(&repo.path, &repo.identity, &file_paths, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn unstage_paths_changes(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
    file_paths: Vec<String>,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, move |repo| {
        staging::unstage_paths(&repo.path, &repo.identity, &file_paths, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn discard_paths_changes(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
    file_paths: Vec<String>,
    staged: bool,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, move |repo| {
        staging::discard_paths(&repo.path, &repo.identity, &file_paths, staged, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn ignore_path_change(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
    file_path: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, move |repo| {
        staging::ignore_path(&repo.path, &file_path, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn stash_changes(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, |repo| {
        staging::stash(&repo.path, &repo.identity, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn pop_stash(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, |repo| {
        staging::pop_stash(&repo.path, &repo.identity, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn checkout_branch(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
    branch_name: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, move |repo| {
        branching::checkout_branch(&repo.path, &repo.identity, &branch_name, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn checkout_commit(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
    commit_hash: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, move |repo| {
        branching::checkout_commit(&repo.path, &repo.identity, &commit_hash, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn create_branch(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
    branch_name: String,
    start_point: Option<String>,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, move |repo| {
        branching::create_branch(&repo.path, &repo.identity, &branch_name, start_point.as_deref(), repo.options)
    })
    .await
}

#[tauri::command]
pub async fn delete_branch(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
    branch_name: String,
    force: bool,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, move |repo| {
        branching::delete_branch(&repo.path, &repo.identity, &branch_name, force, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn commit_changes(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
    summary: String,
    description: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, move |repo| {
        commit::commit(&repo.path, &repo.identity, &summary, &description, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn undo_last_commit(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, |repo| {
        branching::undo_last_commit(&repo.path, &repo.identity, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn cherry_pick_commit(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
    commit_hash: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, move |repo| {
        operations::cherry_pick(&repo.path, &repo.identity, &commit_hash, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn revert_commit(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
    commit_hash: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, move |repo| {
        operations::revert(&repo.path, &repo.identity, &commit_hash, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn abort_operation(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, |repo| {
        operations::abort_operation(&repo.path, &repo.identity, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn continue_operation(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, |repo| {
        operations::continue_operation(&repo.path, &repo.identity, repo.options)
    })
    .await
}

// Each argument is a named field of the message from the UI.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn save_conflict_resolution(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
    file_path: String,
    resolved_content: String,
    stage_after: bool,
    fingerprint: String,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, move |repo| {
        staging::save_conflict_resolution(&repo.path, &repo.identity, &staging::Resolution { file_path: &file_path, content: &resolved_content, fingerprint: &fingerprint, stage: stage_after }, repo.options)
    })
    .await
}

#[tauri::command]
pub async fn resolve_conflict_side(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
    file_path: String,
    side: ConflictSide,
) -> Result<RepoSnapshot, String> {
    run_repo_action(state, profile_id, repo_path, commit_limit, move |repo| {
        staging::resolve_conflict_side(&repo.path, &repo.identity, &file_path, side, repo.options)
    })
    .await
}

struct RepoContext {
    path: String,
    identity: GitIdentity,
    preferences: AppPreferences,
    options: SnapshotOptions,
}

fn snapshot_options(preferences: &AppPreferences, commit_limit: Option<usize>) -> SnapshotOptions {
    SnapshotOptions {
        commit_limit: commit_limit.unwrap_or(preferences.graph_commit_limit),
    }
}

fn repo_context(
    state: &AppState,
    profile_id: &str,
    path: String,
    commit_limit: Option<usize>,
) -> Result<RepoContext, String> {
    let store = state.lock();
    let preferences = store.persisted.preferences.clone();
    Ok(RepoContext {
        path,
        identity: store
            .identity_for_profile(profile_id)
            .map_err(display_error)?,
        options: snapshot_options(&preferences, commit_limit),
        preferences,
    })
}

/// Runs an action that changes the index or working tree. Only one runs at a
/// time per repository.
async fn run_repo_action<F>(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
    action: F,
) -> Result<RepoSnapshot, String>
where
    F: FnOnce(&RepoContext) -> Result<RepoSnapshot> + Send + 'static,
{
    let context = repo_context(&state, &profile_id, repo_path, commit_limit)?;
    let lock = state.repo_lock(&context.path);
    run_blocking(move || {
        let _guard = lock_unpoisoned(&lock);
        utils::adopt_identity(&context.path, &context.identity)?;
        action(&context)
    })
    .await
}

/// Runs an action that only talks to a remote and updates refs. These can take
/// minutes and must not block staging or committing meanwhile.
async fn run_remote_action<F>(
    state: State<'_, AppState>,
    profile_id: String,
    repo_path: String,
    commit_limit: Option<usize>,
    action: F,
) -> Result<RepoSnapshot, String>
where
    F: FnOnce(&RepoContext) -> Result<RepoSnapshot> + Send + 'static,
{
    let context = repo_context(&state, &profile_id, repo_path, commit_limit)?;
    run_blocking(move || action(&context)).await
}

async fn run_blocking<T, F>(task: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(task)
        .await
        .unwrap_or_else(|error| Err(anyhow!("The operation stopped unexpectedly: {error}")))
        .map_err(display_error)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn new_repositories_stay_inside_the_chosen_folder() {
        let parent = std::env::temp_dir();
        let parent = parent.to_str().unwrap();
        assert!(new_repo_path(parent, " my-repo ").unwrap().ends_with("my-repo"));
        for name in ["", ".", "..", "../x", "a/b", "/etc"] {
            assert!(new_repo_path(parent, name).is_err(), "{name:?}");
        }
        assert!(new_repo_path("relative", "x").is_err());
    }
}
