use crate::models::Profile;
use crate::{APP_AUTHOR, APP_ORG};
use anyhow::{Result, anyhow, bail};
use directories::ProjectDirs;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const PROFILE_KEY_BASENAME: &str = "id_ed25519";
const IMPORTED_KEY_BASENAME: &str = "id_imported";

pub(crate) fn effective_ssh_command(profile: &Profile) -> String {
    if !profile.ssh_command.trim().is_empty() {
        return profile.ssh_command.trim().to_owned();
    }

    let mut parts = vec!["ssh".to_owned(), "-F /dev/null".to_owned()];

    if let Ok(known_hosts_path) = managed_known_hosts_path() {
        parts.push(format!(
            "-o UserKnownHostsFile={}",
            shell_quote(known_hosts_path.to_string_lossy().as_ref())
        ));
        parts.push("-o GlobalKnownHostsFile=/dev/null".to_owned());
        parts.push("-o StrictHostKeyChecking=accept-new".to_owned());
    }

    if !profile.use_ssh_agent {
        parts.push("-o IdentityAgent=none".to_owned());
    }

    if !profile.ssh_private_key_path.trim().is_empty() {
        parts.push(format!(
            "-i {}",
            shell_quote(profile.ssh_private_key_path.trim())
        ));
        parts.push("-o IdentitiesOnly=yes".to_owned());
    }

    parts.join(" ")
}

pub(crate) fn sandbox_key_material(
    profile_id: &str,
    private_key_path: &str,
    public_key_path: &str,
) -> Result<(String, String)> {
    let private_key_path = private_key_path.trim();
    let public_key_path = public_key_path.trim();

    if private_key_path.is_empty() && public_key_path.is_empty() {
        return Ok((String::new(), String::new()));
    }

    let profile_dir = managed_profile_ssh_dir(profile_id)?;
    let private_target = profile_dir.join(IMPORTED_KEY_BASENAME);
    let public_target = profile_dir.join(format!("{IMPORTED_KEY_BASENAME}.pub"));

    let stored_private = if private_key_path.is_empty() {
        String::new()
    } else {
        let source = PathBuf::from(private_key_path);
        if !source.is_file() {
            bail!("SSH private key was not found at {}", source.display());
        }
        copy_if_needed(&source, &private_target)?;
        secure_private_key(&private_target)?;
        private_target.to_string_lossy().to_string()
    };

    let public_source = if public_key_path.is_empty() {
        infer_public_key_path(private_key_path)
    } else {
        Some(PathBuf::from(public_key_path))
    };

    let stored_public = if let Some(source) = public_source {
        if !source.is_file() {
            bail!("SSH public key was not found at {}", source.display());
        }
        copy_if_needed(&source, &public_target)?;
        secure_public_key(&public_target)?;
        public_target.to_string_lossy().to_string()
    } else {
        String::new()
    };

    Ok((stored_private, stored_public))
}

pub(crate) fn generate_managed_keypair(
    profile_id: &str,
    key_comment: &str,
) -> Result<(String, String)> {
    let profile_dir = managed_profile_ssh_dir(profile_id)?;
    let private_key_path = profile_dir.join(PROFILE_KEY_BASENAME);
    let public_key_path = profile_dir.join(format!("{PROFILE_KEY_BASENAME}.pub"));

    if private_key_path.exists() || public_key_path.exists() {
        return Err(anyhow!(
            "SSH key already exists for this profile at {}",
            private_key_path.display()
        ));
    }

    let output = Command::new("ssh-keygen")
        .arg("-t")
        .arg("ed25519")
        .arg("-C")
        .arg(key_comment)
        .arg("-f")
        .arg(&private_key_path)
        .arg("-N")
        .arg("")
        .output()
        .map_err(|error| anyhow!("Failed to execute ssh-keygen: {error}"))?;

    if !output.status.success() {
        return Err(anyhow!(
            "{}",
            String::from_utf8_lossy(&output.stderr).trim().to_owned()
        ));
    }

    secure_private_key(&private_key_path)?;
    secure_public_key(&public_key_path)?;

    Ok((
        private_key_path.to_string_lossy().to_string(),
        public_key_path.to_string_lossy().to_string(),
    ))
}

pub(crate) fn managed_known_hosts_path() -> Result<PathBuf> {
    let ssh_dir = hydragit_ssh_dir()?;
    let known_hosts_path = ssh_dir.join("known_hosts");
    if !known_hosts_path.exists() {
        fs::write(&known_hosts_path, "")?;
    }
    secure_public_key(&known_hosts_path)?;
    Ok(known_hosts_path)
}

fn hydragit_ssh_dir() -> Result<PathBuf> {
    let project_dirs = ProjectDirs::from("com", APP_ORG, APP_AUTHOR)
        .ok_or_else(|| anyhow!("Unable to resolve HydraGit application directories"))?;
    let ssh_dir = project_dirs.config_dir().join("ssh");
    fs::create_dir_all(&ssh_dir)?;
    secure_dir(&ssh_dir)?;
    Ok(ssh_dir)
}

fn managed_profile_ssh_dir(profile_id: &str) -> Result<PathBuf> {
    let profile_dir = hydragit_ssh_dir()?.join("profiles").join(profile_id);
    fs::create_dir_all(&profile_dir)?;
    secure_dir(&profile_dir)?;
    Ok(profile_dir)
}

fn infer_public_key_path(private_key_path: &str) -> Option<PathBuf> {
    if private_key_path.trim().is_empty() {
        return None;
    }

    let candidate = PathBuf::from(format!("{private_key_path}.pub"));
    candidate.is_file().then_some(candidate)
}

fn copy_if_needed(source: &Path, target: &Path) -> Result<()> {
    if source == target {
        return Ok(());
    }

    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
        secure_dir(parent)?;
    }

    fs::copy(source, target)?;
    Ok(())
}

fn shell_quote(value: &str) -> String {
    if value.is_empty() {
        return "''".to_owned();
    }

    if !value.contains([' ', '\'', '"', '\\', '$', '(', ')', '&', ';', '|', '<', '>']) {
        return value.to_owned();
    }

    format!("'{}'", value.replace('\'', r"'\''"))
}

fn secure_private_key(path: &Path) -> Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o600))?;
    }

    Ok(())
}

fn secure_public_key(path: &Path) -> Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o644))?;
    }

    Ok(())
}

fn secure_dir(path: &Path) -> Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o700))?;
    }

    Ok(())
}
