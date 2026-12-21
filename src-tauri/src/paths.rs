use directories::ProjectDirs;
use std::path::PathBuf;

const ORGANIZATION: &str = "Project K";
const APPLICATION: &str = "HydraGit";
const CONFIG_DIR_OVERRIDE: &str = "HYDRAGIT_CONFIG_DIR";

/// Where HydraGit keeps its database, SSH material, and import archives.
///
/// `HYDRAGIT_CONFIG_DIR` keeps development and QA sessions fully separate from
/// the user's own profiles.
pub(crate) fn config_dir() -> Option<PathBuf> {
    config_dir_override().or_else(|| {
        ProjectDirs::from("com", ORGANIZATION, APPLICATION)
            .map(|dirs| dirs.config_dir().to_path_buf())
    })
}

pub(crate) fn is_isolated_session() -> bool {
    config_dir_override().is_some()
}

fn config_dir_override() -> Option<PathBuf> {
    std::env::var_os(CONFIG_DIR_OVERRIDE)
        .filter(|path| !path.is_empty())
        .map(PathBuf::from)
}
