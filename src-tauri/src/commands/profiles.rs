use crate::models::{
    ALL_INTEGRATION_PROVIDERS, CreateProfileInput, DisconnectIntegrationInput, PersistedState,
    Profile, ProviderIntegration, UpdateIntegrationInput, UpdateProfileInput,
    UpdateProfileSshInput, default_integrations,
};
use crate::ssh;
use crate::state::AppState;
use anyhow::Result;
use tauri::State;

#[tauri::command]
pub async fn create_profile(
    state: State<'_, AppState>,
    input: CreateProfileInput,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    if input.name.trim().is_empty() {
        return Err("Profile name is required".to_owned());
    }

    let profile = Profile {
        id: store.persisted.alloc_id("profile"),
        name: input.name.trim().to_owned(),
        profile_avatar_path: input.profile_avatar_path.trim().to_owned(),
        host: input.host,
        host_domain: input.host_domain.trim().to_owned(),
        author_name: input.author_name.trim().to_owned(),
        author_email: input.author_email.trim().to_owned(),
        use_ssh_agent: false,
        ssh_private_key_path: String::new(),
        ssh_public_key_path: String::new(),
        use_git_credential_manager: false,
        ssh_command: input.ssh_command.trim().to_owned(),
        integrations: default_integrations(),
        source: None,
        source_ref: None,
        tabs: Vec::new(),
        active_tab_id: None,
    };

    store.persisted.active_profile_id = Some(profile.id.clone());
    store.persisted.profiles.push(profile);
    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
pub async fn update_profile(
    state: State<'_, AppState>,
    input: UpdateProfileInput,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    if input.name.trim().is_empty() {
        return Err("Profile name is required".to_owned());
    }

    let profile_idx = store
        .profile_index(&input.profile_id)
        .map_err(|error| error.to_string())?;
    let profile = &mut store.persisted.profiles[profile_idx];
    profile.name = input.name.trim().to_owned();
    profile.profile_avatar_path = input.profile_avatar_path.trim().to_owned();
    profile.host = input.host;
    profile.host_domain = input.host_domain.trim().to_owned();
    profile.author_name = input.author_name.trim().to_owned();
    profile.author_email = input.author_email.trim().to_owned();
    profile.ssh_command = input.ssh_command.trim().to_owned();

    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
pub async fn update_profile_ssh(
    state: State<'_, AppState>,
    input: UpdateProfileSshInput,
) -> Result<PersistedState, String> {
    let (private_key_path, public_key_path) = ssh::sandbox_key_material(
        &input.profile_id,
        &input.ssh_private_key_path,
        &input.ssh_public_key_path,
    )
    .map_err(|error| error.to_string())?;

    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    let profile_idx = store
        .profile_index(&input.profile_id)
        .map_err(|error| error.to_string())?;
    let profile = &mut store.persisted.profiles[profile_idx];
    profile.use_ssh_agent = input.use_ssh_agent;
    profile.ssh_private_key_path = private_key_path;
    profile.ssh_public_key_path = public_key_path;
    profile.use_git_credential_manager = input.use_git_credential_manager;
    profile.ssh_command = String::new();

    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
pub async fn update_integration(
    state: State<'_, AppState>,
    input: UpdateIntegrationInput,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    let profile_idx = store
        .profile_index(&input.profile_id)
        .map_err(|error| error.to_string())?;
    let profile = &mut store.persisted.profiles[profile_idx];
    upsert_integration(
        &mut profile.integrations,
        ProviderIntegration {
            provider: input.provider,
            connected: true,
            base_url: input.base_url.trim().to_owned(),
            account_label: input.account_label.trim().to_owned(),
            username: input.username.trim().to_owned(),
            access_token: input.access_token.trim().to_owned(),
        },
    );

    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
pub async fn disconnect_integration(
    state: State<'_, AppState>,
    input: DisconnectIntegrationInput,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    let profile_idx = store
        .profile_index(&input.profile_id)
        .map_err(|error| error.to_string())?;
    let profile = &mut store.persisted.profiles[profile_idx];
    upsert_integration(
        &mut profile.integrations,
        ProviderIntegration {
            provider: input.provider,
            connected: false,
            base_url: String::new(),
            account_label: String::new(),
            username: String::new(),
            access_token: String::new(),
        },
    );

    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
pub async fn generate_profile_ssh_key(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<PersistedState, String> {
    let key_comment = {
        let store = state
            .store
            .lock()
            .map_err(|_| "State lock poisoned".to_owned())?;
        let profile_idx = store
            .profile_index(&profile_id)
            .map_err(|error| error.to_string())?;
        let profile = &store.persisted.profiles[profile_idx];
        if profile.author_email.trim().is_empty() {
            profile.name.clone()
        } else {
            profile.author_email.clone()
        }
    };

    let profile_id_for_task = profile_id.clone();
    let (private_key_path, public_key_path) = tauri::async_runtime::spawn_blocking(move || {
        ssh::generate_managed_keypair(&profile_id_for_task, &key_comment)
    })
    .await
    .map_err(|error| error.to_string())?
    .map_err(|error| error.to_string())?;

    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    let profile_idx = store
        .profile_index(&profile_id)
        .map_err(|error| error.to_string())?;
    let profile = &mut store.persisted.profiles[profile_idx];
    profile.use_ssh_agent = false;
    profile.ssh_private_key_path = private_key_path;
    profile.ssh_public_key_path = public_key_path;
    profile.ssh_command = String::new();
    store.save().map_err(|error| error.to_string())?;

    Ok(store.persisted.clone())
}

#[tauri::command]
pub async fn select_profile(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;
    store
        .profile_index(&profile_id)
        .map_err(|error| error.to_string())?;
    store.persisted.active_profile_id = Some(profile_id);
    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

#[tauri::command]
pub async fn delete_profile(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<PersistedState, String> {
    let mut store = state
        .store
        .lock()
        .map_err(|_| "State lock poisoned".to_owned())?;

    let profile_idx = store
        .profile_index(&profile_id)
        .map_err(|error| error.to_string())?;
    let was_active = store.persisted.active_profile_id.as_deref() == Some(profile_id.as_str());

    store.persisted.profiles.remove(profile_idx);
    if was_active {
        store.persisted.active_profile_id = store
            .persisted
            .profiles
            .first()
            .map(|profile| profile.id.clone());
    }

    store.save().map_err(|error| error.to_string())?;
    Ok(store.persisted.clone())
}

fn upsert_integration(integrations: &mut Vec<ProviderIntegration>, next: ProviderIntegration) {
    if let Some(existing) = integrations
        .iter_mut()
        .find(|integration| integration.provider == next.provider)
    {
        *existing = next;
        return;
    }

    integrations.push(next);
    integrations.sort_by_key(|integration| {
        ALL_INTEGRATION_PROVIDERS
            .iter()
            .position(|provider| provider == &integration.provider)
            .unwrap_or(usize::MAX)
    });
}
