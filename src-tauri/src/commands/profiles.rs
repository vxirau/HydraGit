use super::display_error;
use crate::models::{
    ALL_INTEGRATION_PROVIDERS, CreateProfileInput, DisconnectIntegrationInput, PersistedState,
    Profile, ProviderIntegration, UpdateIntegrationInput, UpdateProfileInput,
    UpdateProfileSshInput,
};
use crate::ssh;
use crate::state::AppState;
use anyhow::{Result, bail};
use tauri::State;

fn required_name(name: &str) -> Result<String> {
    let name = name.trim();
    if name.is_empty() {
        bail!("Profile name is required");
    }
    Ok(name.to_owned())
}

#[tauri::command]
pub async fn create_profile(
    state: State<'_, AppState>,
    input: CreateProfileInput,
) -> Result<PersistedState, String> {
    state
        .update(|store| {
            let name = required_name(&input.name)?;
            let id = store.persisted.alloc_id("profile");
            store.persisted.active_profile_id = Some(id.clone());
            store.persisted.profiles.push(Profile {
                profile_avatar_path: input.profile_avatar_path.trim().to_owned(),
                host: input.host,
                host_domain: input.host_domain.trim().to_owned(),
                author_name: input.author_name.trim().to_owned(),
                author_email: input.author_email.trim().to_owned(),
                ssh_command: input.ssh_command.trim().to_owned(),
                ..Profile::new(id, name)
            });
            Ok(())
        })
        .map_err(display_error)
}

#[tauri::command]
pub async fn update_profile(
    state: State<'_, AppState>,
    input: UpdateProfileInput,
) -> Result<PersistedState, String> {
    state
        .update(|store| {
            let name = required_name(&input.name)?;
            let profile = store.profile_mut(&input.profile_id)?;
            profile.name = name;
            profile.profile_avatar_path = input.profile_avatar_path.trim().to_owned();
            profile.host = input.host;
            profile.host_domain = input.host_domain.trim().to_owned();
            profile.author_name = input.author_name.trim().to_owned();
            profile.author_email = input.author_email.trim().to_owned();
            profile.ssh_command = input.ssh_command.trim().to_owned();
            Ok(())
        })
        .map_err(display_error)
}

#[tauri::command]
pub async fn update_profile_ssh(
    state: State<'_, AppState>,
    input: UpdateProfileSshInput,
) -> Result<PersistedState, String> {
    state
        .update(|store| {
            let profile = store.profile_mut(&input.profile_id)?;
            let (private_key_path, public_key_path) = ssh::sandbox_key_material(
                &input.profile_id,
                &input.ssh_private_key_path,
                &input.ssh_public_key_path,
            )?;
            profile.use_ssh_agent = input.use_ssh_agent;
            profile.ssh_private_key_path = private_key_path;
            profile.ssh_public_key_path = public_key_path;
            profile.use_git_credential_manager = input.use_git_credential_manager;
            profile.ssh_command = String::new();
            Ok(())
        })
        .map_err(display_error)
}

#[tauri::command]
pub async fn update_integration(
    state: State<'_, AppState>,
    input: UpdateIntegrationInput,
) -> Result<PersistedState, String> {
    state
        .update(|store| {
            let profile = store.profile_mut(&input.profile_id)?;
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
            Ok(())
        })
        .map_err(display_error)
}

#[tauri::command]
pub async fn disconnect_integration(
    state: State<'_, AppState>,
    input: DisconnectIntegrationInput,
) -> Result<PersistedState, String> {
    state
        .update(|store| {
            let profile = store.profile_mut(&input.profile_id)?;
            upsert_integration(
                &mut profile.integrations,
                ProviderIntegration::disconnected(input.provider),
            );
            Ok(())
        })
        .map_err(display_error)
}

#[tauri::command]
pub async fn generate_profile_ssh_key(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<PersistedState, String> {
    state
        .update(|store| {
            let profile = store.profile_mut(&profile_id)?;
            let comment = if profile.author_email.trim().is_empty() {
                &profile.name
            } else {
                &profile.author_email
            };
            let (private_key_path, public_key_path) =
                ssh::generate_managed_keypair(&profile_id, comment)?;
            profile.use_ssh_agent = false;
            profile.ssh_private_key_path = private_key_path;
            profile.ssh_public_key_path = public_key_path;
            profile.ssh_command = String::new();
            Ok(())
        })
        .map_err(display_error)
}

#[tauri::command]
pub async fn select_profile(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<PersistedState, String> {
    state
        .update(|store| {
            store.profile_index(&profile_id)?;
            store.persisted.active_profile_id = Some(profile_id);
            Ok(())
        })
        .map_err(display_error)
}

#[tauri::command]
pub async fn delete_profile(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<PersistedState, String> {
    state
        .update(|store| {
            let index = store.profile_index(&profile_id)?;
            store.persisted.profiles.remove(index);
            if store.persisted.active_profile_id.as_deref() == Some(profile_id.as_str()) {
                store.persisted.active_profile_id = store
                    .persisted
                    .profiles
                    .first()
                    .map(|profile| profile.id.clone());
            }
            Ok(())
        })
        .map_err(display_error)
}

pub(crate) fn upsert_integration(
    integrations: &mut Vec<ProviderIntegration>,
    next: ProviderIntegration,
) {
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
