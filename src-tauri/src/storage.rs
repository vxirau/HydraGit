use crate::models::{
    AppPreferences, DateFormat, GitHost, IntegrationProvider, PersistedState, Profile,
    ProviderIntegration, PullStrategy, RecentRepo, RepoTab, default_integrations,
};
use anyhow::{Context, Result};
use rusqlite::{Connection, OptionalExtension, Transaction, params};
use std::path::{Path, PathBuf};
use std::time::Duration;

const SCHEMA_VERSION: i64 = 2;

pub struct ConfigDatabase {
    db_path: PathBuf,
    legacy_json_path: PathBuf,
}

pub struct LoadedState {
    pub state: PersistedState,
    pub notice: Option<String>,
}

impl ConfigDatabase {
    pub fn new(config_dir: &Path) -> Self {
        Self {
            db_path: config_dir.join("state.db"),
            legacy_json_path: config_dir.join("state.json"),
        }
    }

    /// Loads the saved state. A corrupt database is moved aside, never deleted,
    /// and the returned notice says where it went.
    pub fn load(&self) -> Result<LoadedState> {
        match self.load_state() {
            Ok(state) => Ok(LoadedState {
                state,
                notice: None,
            }),
            Err(error) if is_corrupt(&error) => {
                let backup = self.set_aside()?;
                Ok(LoadedState {
                    state: self.load_state()?,
                    notice: Some(format!(
                        "HydraGit's settings were damaged, so it started with new ones. The old file is at {}",
                        backup.display()
                    )),
                })
            }
            Err(error) => Err(error),
        }
    }

    fn load_state(&self) -> Result<PersistedState> {
        let mut connection = self.open_connection()?;
        self.initialize_schema(&connection)?;

        if !self.has_persisted_state(&connection)? {
            self.migrate_legacy_json_if_needed(&mut connection)?;
        }

        self.read_state(&connection)
    }

    pub fn save(&self, state: &PersistedState) -> Result<()> {
        let mut connection = self.open_connection()?;
        let transaction = connection.transaction()?;
        self.write_state(&transaction, state)?;
        transaction.commit()?;
        Ok(())
    }

    fn set_aside(&self) -> Result<PathBuf> {
        let timestamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        let backup = self.db_path.with_extension(format!("db.damaged-{timestamp}"));
        std::fs::rename(&self.db_path, &backup)
            .with_context(|| format!("Unable to move {}", self.db_path.display()))?;
        // The write-ahead log belongs to the old file and may hold its last changes.
        for suffix in ["-wal", "-shm"] {
            let _ = std::fs::rename(with_suffix(&self.db_path, suffix), with_suffix(&backup, suffix));
        }
        Ok(backup)
    }

    fn open_connection(&self) -> Result<Connection> {
        if let Some(parent) = self.db_path.parent() {
            std::fs::create_dir_all(parent).with_context(|| {
                format!("Unable to create config directory {}", parent.display())
            })?;
        }

        let connection = Connection::open(&self.db_path).with_context(|| {
            format!("Unable to open config database {}", self.db_path.display())
        })?;
        connection.busy_timeout(Duration::from_secs(5))?;
        restrict_to_owner(&self.db_path)?;
        connection.pragma_update(None, "foreign_keys", "ON")?;
        connection.pragma_update(None, "journal_mode", "WAL")?;
        connection.pragma_update(None, "synchronous", "NORMAL")?;
        Ok(connection)
    }

    fn initialize_schema(&self, connection: &Connection) -> Result<()> {
        connection.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS schema_meta (
              key TEXT PRIMARY KEY,
              value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS app_state (
              id INTEGER PRIMARY KEY CHECK (id = 1),
              next_id INTEGER NOT NULL,
              active_profile_id TEXT
            );

            CREATE TABLE IF NOT EXISTS preferences (
              id INTEGER PRIMARY KEY CHECK (id = 1),
              auto_fetch_interval_minutes INTEGER NOT NULL,
              auto_prune INTEGER NOT NULL,
              default_branch_name TEXT NOT NULL,
              graph_commit_limit INTEGER NOT NULL,
              lazy_load_graph INTEGER NOT NULL,
              remember_tabs INTEGER NOT NULL,
              pull_strategy TEXT NOT NULL DEFAULT 'merge',
              auto_stash INTEGER NOT NULL DEFAULT 0,
              confirm_discard INTEGER NOT NULL DEFAULT 1,
              date_format TEXT NOT NULL DEFAULT 'relative',
              diff_tab_width INTEGER NOT NULL DEFAULT 4,
              left_sidebar_width INTEGER NOT NULL DEFAULT 288,
              right_sidebar_width INTEGER NOT NULL DEFAULT 380
            );

            CREATE TABLE IF NOT EXISTS profiles (
              id TEXT PRIMARY KEY,
              position INTEGER NOT NULL,
              name TEXT NOT NULL,
              profile_avatar_path TEXT NOT NULL DEFAULT '',
              host TEXT NOT NULL,
              host_domain TEXT NOT NULL,
              author_name TEXT NOT NULL,
              author_email TEXT NOT NULL,
              use_ssh_agent INTEGER NOT NULL,
              ssh_private_key_path TEXT NOT NULL,
              ssh_public_key_path TEXT NOT NULL,
              use_git_credential_manager INTEGER NOT NULL,
              ssh_command TEXT NOT NULL,
              source TEXT,
              source_ref TEXT,
              active_tab_id TEXT
            );

            CREATE TABLE IF NOT EXISTS repo_tabs (
              id TEXT PRIMARY KEY,
              profile_id TEXT NOT NULL,
              position INTEGER NOT NULL,
              name TEXT NOT NULL,
              path TEXT NOT NULL,
              FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS profile_integrations (
              profile_id TEXT NOT NULL,
              provider TEXT NOT NULL,
              position INTEGER NOT NULL,
              connected INTEGER NOT NULL,
              base_url TEXT NOT NULL,
              account_label TEXT NOT NULL,
              username TEXT NOT NULL,
              access_token TEXT NOT NULL,
              PRIMARY KEY (profile_id, provider),
              FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS recent_repos (
              position INTEGER PRIMARY KEY,
              name TEXT NOT NULL,
              path TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_profiles_position ON profiles(position);
            CREATE INDEX IF NOT EXISTS idx_repo_tabs_profile_position ON repo_tabs(profile_id, position);
            CREATE INDEX IF NOT EXISTS idx_profile_integrations_profile_position ON profile_integrations(profile_id, position);
            "#,
        )?;

        self.ensure_profile_avatar_column(connection)?;
        self.ensure_preferences_columns(connection)?;

        connection.execute(
            "INSERT INTO schema_meta(key, value) VALUES ('schema_version', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            [SCHEMA_VERSION.to_string()],
        )?;

        Ok(())
    }

    fn has_persisted_state(&self, connection: &Connection) -> Result<bool> {
        let next_id = connection
            .query_row("SELECT next_id FROM app_state WHERE id = 1", [], |row| {
                row.get::<_, i64>(0)
            })
            .optional()?;
        Ok(next_id.is_some())
    }

    fn ensure_profile_avatar_column(&self, connection: &Connection) -> Result<()> {
        let mut statement = connection.prepare("PRAGMA table_info(profiles)")?;
        let column_rows = statement.query_map([], |row| row.get::<_, String>(1))?;
        let mut has_profile_avatar_path = false;

        for column_name in column_rows {
            if column_name? == "profile_avatar_path" {
                has_profile_avatar_path = true;
                break;
            }
        }

        if !has_profile_avatar_path {
            connection.execute(
                "ALTER TABLE profiles ADD COLUMN profile_avatar_path TEXT NOT NULL DEFAULT ''",
                [],
            )?;
        }

        Ok(())
    }

    /// Preferences added after the initial schema. Existing databases predate these
    /// columns, so add any that are missing with the same defaults as a fresh install.
    fn ensure_preferences_columns(&self, connection: &Connection) -> Result<()> {
        let mut statement = connection.prepare("PRAGMA table_info(preferences)")?;
        let existing: Vec<String> = statement
            .query_map([], |row| row.get::<_, String>(1))?
            .collect::<std::result::Result<Vec<_>, _>>()?;

        for (column, definition) in [
            ("pull_strategy", "TEXT NOT NULL DEFAULT 'merge'"),
            ("auto_stash", "INTEGER NOT NULL DEFAULT 0"),
            ("confirm_discard", "INTEGER NOT NULL DEFAULT 1"),
            ("date_format", "TEXT NOT NULL DEFAULT 'relative'"),
            ("diff_tab_width", "INTEGER NOT NULL DEFAULT 4"),
            ("left_sidebar_width", "INTEGER NOT NULL DEFAULT 288"),
            ("right_sidebar_width", "INTEGER NOT NULL DEFAULT 380"),
        ] {
            if !existing.iter().any(|name| name == column) {
                connection.execute(
                    &format!("ALTER TABLE preferences ADD COLUMN {column} {definition}"),
                    [],
                )?;
            }
        }

        Ok(())
    }

    fn migrate_legacy_json_if_needed(&self, connection: &mut Connection) -> Result<()> {
        if !self.legacy_json_path.exists() {
            return Ok(());
        }

        let raw = std::fs::read_to_string(&self.legacy_json_path).with_context(|| {
            format!(
                "Unable to read legacy config file {}",
                self.legacy_json_path.display()
            )
        })?;
        let Ok(legacy_state) = serde_json::from_str::<PersistedState>(&raw) else {
            // Keep it for its owner, but do not trip over it on every launch.
            std::fs::rename(
                &self.legacy_json_path,
                self.legacy_json_path.with_extension("json.damaged"),
            )?;
            return Ok(());
        };

        let transaction = connection.transaction()?;
        self.write_state(&transaction, &legacy_state)?;
        transaction.commit()?;
        Ok(())
    }

    fn read_state(&self, connection: &Connection) -> Result<PersistedState> {
        let app_state = connection
            .query_row(
                "SELECT next_id, active_profile_id FROM app_state WHERE id = 1",
                [],
                |row| {
                    Ok((
                        row.get::<_, i64>(0)? as u64,
                        row.get::<_, Option<String>>(1)?,
                    ))
                },
            )
            .optional()?;

        let Some((next_id, active_profile_id)) = app_state else {
            return Ok(PersistedState::default());
        };

        let preferences = connection
            .query_row(
                "SELECT auto_fetch_interval_minutes, auto_prune, default_branch_name, graph_commit_limit, lazy_load_graph, remember_tabs,
                        pull_strategy, auto_stash, confirm_discard, date_format, diff_tab_width,
                        left_sidebar_width, right_sidebar_width
                 FROM preferences WHERE id = 1",
                [],
                |row| {
                    Ok(AppPreferences {
                        auto_fetch_interval_minutes: row.get::<_, i64>(0)? as u32,
                        auto_prune: row.get::<_, i64>(1)? != 0,
                        default_branch_name: row.get(2)?,
                        graph_commit_limit: row.get::<_, i64>(3)? as usize,
                        lazy_load_graph: row.get::<_, i64>(4)? != 0,
                        remember_tabs: row.get::<_, i64>(5)? != 0,
                        pull_strategy: parse_pull_strategy(&row.get::<_, String>(6)?),
                        auto_stash: row.get::<_, i64>(7)? != 0,
                        confirm_discard: row.get::<_, i64>(8)? != 0,
                        date_format: parse_date_format(&row.get::<_, String>(9)?),
                        diff_tab_width: row.get::<_, i64>(10)? as u8,
                        left_sidebar_width: row.get::<_, i64>(11)? as u32,
                        right_sidebar_width: row.get::<_, i64>(12)? as u32,
                    })
                },
            )
            .optional()?
            .unwrap_or_default();

        let mut profiles_stmt = connection.prepare(
            "SELECT id, name, profile_avatar_path, host, host_domain, author_name, author_email,
                    use_ssh_agent, ssh_private_key_path, ssh_public_key_path,
                    use_git_credential_manager, ssh_command, source, source_ref, active_tab_id
             FROM profiles
             ORDER BY position ASC",
        )?;

        let mut profiles = Vec::new();
        let profile_rows = profiles_stmt.query_map([], |row| {
            Ok(Profile {
                id: row.get(0)?,
                name: row.get(1)?,
                profile_avatar_path: row.get(2)?,
                host: parse_git_host(&row.get::<_, String>(3)?),
                host_domain: row.get(4)?,
                author_name: row.get(5)?,
                author_email: row.get(6)?,
                use_ssh_agent: row.get::<_, i64>(7)? != 0,
                ssh_private_key_path: row.get(8)?,
                ssh_public_key_path: row.get(9)?,
                use_git_credential_manager: row.get::<_, i64>(10)? != 0,
                ssh_command: row.get(11)?,
                integrations: Vec::new(),
                source: row.get(12)?,
                source_ref: row.get(13)?,
                tabs: Vec::new(),
                active_tab_id: row.get(14)?,
            })
        })?;

        for profile_row in profile_rows {
            let mut profile = profile_row?;
            profile.tabs = self.load_tabs(connection, &profile.id)?;
            profile.integrations = self.load_integrations(connection, &profile.id)?;
            profiles.push(profile);
        }

        let mut recent_stmt =
            connection.prepare("SELECT name, path FROM recent_repos ORDER BY position ASC")?;
        let recent_rows = recent_stmt.query_map([], |row| {
            Ok(RecentRepo {
                name: row.get(0)?,
                path: row.get(1)?,
            })
        })?;
        let mut recent_repos = Vec::new();
        for recent in recent_rows {
            recent_repos.push(recent?);
        }

        Ok(PersistedState {
            next_id,
            active_profile_id,
            profiles,
            recent_repos,
            preferences,
        })
    }

    fn load_tabs(&self, connection: &Connection, profile_id: &str) -> Result<Vec<RepoTab>> {
        let mut statement = connection.prepare(
            "SELECT id, name, path FROM repo_tabs WHERE profile_id = ?1 ORDER BY position ASC",
        )?;
        let rows = statement.query_map([profile_id], |row| {
            Ok(RepoTab {
                id: row.get(0)?,
                name: row.get(1)?,
                path: row.get(2)?,
            })
        })?;

        let mut tabs = Vec::new();
        for row in rows {
            tabs.push(row?);
        }
        Ok(tabs)
    }

    fn load_integrations(
        &self,
        connection: &Connection,
        profile_id: &str,
    ) -> Result<Vec<ProviderIntegration>> {
        let mut statement = connection.prepare(
            "SELECT provider, connected, base_url, account_label, username, access_token
             FROM profile_integrations
             WHERE profile_id = ?1
             ORDER BY position ASC",
        )?;
        let rows = statement.query_map([profile_id], |row| {
            Ok(ProviderIntegration {
                provider: parse_integration_provider(&row.get::<_, String>(0)?),
                connected: row.get::<_, i64>(1)? != 0,
                base_url: row.get(2)?,
                account_label: row.get(3)?,
                username: row.get(4)?,
                access_token: row.get(5)?,
            })
        })?;

        let mut integrations = default_integrations();
        for row in rows {
            let integration = row?;
            if let Some(existing) = integrations
                .iter_mut()
                .find(|existing| existing.provider == integration.provider)
            {
                *existing = integration;
            } else {
                integrations.push(integration);
            }
        }

        Ok(integrations)
    }

    fn write_state(&self, transaction: &Transaction<'_>, state: &PersistedState) -> Result<()> {
        transaction.execute("DELETE FROM recent_repos", [])?;
        transaction.execute("DELETE FROM profile_integrations", [])?;
        transaction.execute("DELETE FROM repo_tabs", [])?;
        transaction.execute("DELETE FROM profiles", [])?;

        transaction.execute(
            "INSERT INTO app_state(id, next_id, active_profile_id)
             VALUES (1, ?1, ?2)
             ON CONFLICT(id) DO UPDATE SET next_id = excluded.next_id, active_profile_id = excluded.active_profile_id",
            params![state.next_id as i64, state.active_profile_id.as_deref()],
        )?;

        transaction.execute(
            "INSERT INTO preferences(id, auto_fetch_interval_minutes, auto_prune, default_branch_name, graph_commit_limit, lazy_load_graph, remember_tabs,
                                     pull_strategy, auto_stash, confirm_discard, date_format, diff_tab_width,
                                     left_sidebar_width, right_sidebar_width)
             VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
             ON CONFLICT(id) DO UPDATE SET
               auto_fetch_interval_minutes = excluded.auto_fetch_interval_minutes,
               auto_prune = excluded.auto_prune,
               default_branch_name = excluded.default_branch_name,
               graph_commit_limit = excluded.graph_commit_limit,
               lazy_load_graph = excluded.lazy_load_graph,
               remember_tabs = excluded.remember_tabs,
               pull_strategy = excluded.pull_strategy,
               auto_stash = excluded.auto_stash,
               confirm_discard = excluded.confirm_discard,
               date_format = excluded.date_format,
               diff_tab_width = excluded.diff_tab_width,
               left_sidebar_width = excluded.left_sidebar_width,
               right_sidebar_width = excluded.right_sidebar_width",
            params![
                state.preferences.auto_fetch_interval_minutes as i64,
                bool_to_int(state.preferences.auto_prune),
                state.preferences.default_branch_name,
                state.preferences.graph_commit_limit as i64,
                bool_to_int(state.preferences.lazy_load_graph),
                bool_to_int(state.preferences.remember_tabs),
                pull_strategy_to_str(state.preferences.pull_strategy),
                bool_to_int(state.preferences.auto_stash),
                bool_to_int(state.preferences.confirm_discard),
                date_format_to_str(state.preferences.date_format),
                state.preferences.diff_tab_width as i64,
                state.preferences.left_sidebar_width as i64,
                state.preferences.right_sidebar_width as i64,
            ],
        )?;

        for (profile_index, profile) in state.profiles.iter().enumerate() {
            transaction.execute(
                "INSERT INTO profiles(
                    id, position, name, profile_avatar_path, host, host_domain, author_name, author_email,
                    use_ssh_agent, ssh_private_key_path, ssh_public_key_path,
                    use_git_credential_manager, ssh_command, source, source_ref, active_tab_id
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
                params![
                    profile.id,
                    profile_index as i64,
                    profile.name,
                    profile.profile_avatar_path,
                    format_git_host(profile.host),
                    profile.host_domain,
                    profile.author_name,
                    profile.author_email,
                    bool_to_int(profile.use_ssh_agent),
                    profile.ssh_private_key_path,
                    profile.ssh_public_key_path,
                    bool_to_int(profile.use_git_credential_manager),
                    profile.ssh_command,
                    profile.source.as_deref(),
                    profile.source_ref.as_deref(),
                    profile.active_tab_id.as_deref(),
                ],
            )?;

            for (tab_index, tab) in profile.tabs.iter().enumerate() {
                transaction.execute(
                    "INSERT INTO repo_tabs(id, profile_id, position, name, path)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![tab.id, profile.id, tab_index as i64, tab.name, tab.path],
                )?;
            }

            for (integration_index, integration) in profile.integrations.iter().enumerate() {
                transaction.execute(
                    "INSERT INTO profile_integrations(
                        profile_id, provider, position, connected, base_url, account_label, username, access_token
                     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    params![
                        profile.id,
                        format_integration_provider(integration.provider),
                        integration_index as i64,
                        bool_to_int(integration.connected),
                        integration.base_url,
                        integration.account_label,
                        integration.username,
                        integration.access_token,
                    ],
                )?;
            }
        }

        for (recent_index, recent) in state.recent_repos.iter().enumerate() {
            transaction.execute(
                "INSERT INTO recent_repos(position, name, path) VALUES (?1, ?2, ?3)",
                params![recent_index as i64, recent.name, recent.path],
            )?;
        }

        Ok(())
    }
}

fn is_corrupt(error: &anyhow::Error) -> bool {
    error.chain().any(|cause| {
        matches!(
            cause
                .downcast_ref::<rusqlite::Error>()
                .and_then(rusqlite::Error::sqlite_error_code),
            Some(rusqlite::ErrorCode::NotADatabase | rusqlite::ErrorCode::DatabaseCorrupt)
        )
    })
}

fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut path = path.as_os_str().to_owned();
    path.push(suffix);
    PathBuf::from(path)
}

/// The database can hold provider tokens. SQLite gives its companion files the
/// same permissions.
fn restrict_to_owner(path: &Path) -> Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))?;
    }
    #[cfg(not(unix))]
    let _ = path;
    Ok(())
}

fn bool_to_int(value: bool) -> i64 {
    if value { 1 } else { 0 }
}

fn pull_strategy_to_str(value: PullStrategy) -> &'static str {
    match value {
        PullStrategy::Merge => "merge",
        PullStrategy::Rebase => "rebase",
        PullStrategy::FfOnly => "ff-only",
    }
}

// Unknown values fall back to the default rather than failing the whole load.
fn parse_pull_strategy(value: &str) -> PullStrategy {
    match value {
        "rebase" => PullStrategy::Rebase,
        "ff-only" => PullStrategy::FfOnly,
        _ => PullStrategy::Merge,
    }
}

fn date_format_to_str(value: DateFormat) -> &'static str {
    match value {
        DateFormat::Relative => "relative",
        DateFormat::Absolute => "absolute",
    }
}

fn parse_date_format(value: &str) -> DateFormat {
    match value {
        "absolute" => DateFormat::Absolute,
        _ => DateFormat::Relative,
    }
}

fn format_git_host(host: GitHost) -> &'static str {
    match host {
        GitHost::GitHub => "GitHub",
        GitHost::GitLab => "GitLab",
        GitHost::SelfHostedGitLab => "SelfHostedGitLab",
        GitHost::GenericGit => "GenericGit",
    }
}

fn parse_git_host(value: &str) -> GitHost {
    match value {
        "GitLab" => GitHost::GitLab,
        "SelfHostedGitLab" => GitHost::SelfHostedGitLab,
        "GenericGit" => GitHost::GenericGit,
        _ => GitHost::GitHub,
    }
}

fn format_integration_provider(provider: IntegrationProvider) -> &'static str {
    match provider {
        IntegrationProvider::GitHub => "GitHub",
        IntegrationProvider::GitHubEnterprise => "GitHubEnterprise",
        IntegrationProvider::GitLab => "GitLab",
        IntegrationProvider::GitLabSelfManaged => "GitLabSelfManaged",
        IntegrationProvider::Bitbucket => "Bitbucket",
        IntegrationProvider::BitbucketDataCenter => "BitbucketDataCenter",
        IntegrationProvider::AzureDevOps => "AzureDevOps",
        IntegrationProvider::JiraCloud => "JiraCloud",
        IntegrationProvider::JiraDataCenter => "JiraDataCenter",
        IntegrationProvider::Trello => "Trello",
    }
}

fn parse_integration_provider(value: &str) -> IntegrationProvider {
    match value {
        "GitHubEnterprise" => IntegrationProvider::GitHubEnterprise,
        "GitLab" => IntegrationProvider::GitLab,
        "GitLabSelfManaged" => IntegrationProvider::GitLabSelfManaged,
        "Bitbucket" => IntegrationProvider::Bitbucket,
        "BitbucketDataCenter" => IntegrationProvider::BitbucketDataCenter,
        "AzureDevOps" => IntegrationProvider::AzureDevOps,
        "JiraCloud" => IntegrationProvider::JiraCloud,
        "JiraDataCenter" => IntegrationProvider::JiraDataCenter,
        "Trello" => IntegrationProvider::Trello,
        _ => IntegrationProvider::GitHub,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::TempDir;

    fn sample_state() -> PersistedState {
        let mut profile = Profile::new("profile-1".to_owned(), "Work".to_owned());
        profile.host = GitHost::SelfHostedGitLab;
        profile.tabs.push(RepoTab {
            id: "tab-2".to_owned(),
            name: "repo".to_owned(),
            path: "/repo".to_owned(),
        });
        profile.active_tab_id = Some("tab-2".to_owned());
        PersistedState {
            next_id: 3,
            active_profile_id: Some("profile-1".to_owned()),
            profiles: vec![profile],
            recent_repos: vec![RecentRepo {
                name: "repo".to_owned(),
                path: "/repo".to_owned(),
            }],
            preferences: AppPreferences {
                pull_strategy: PullStrategy::Rebase,
                date_format: DateFormat::Absolute,
                ..AppPreferences::default()
            },
        }
    }

    #[test]
    fn state_survives_a_round_trip() {
        let root = TempDir::new("storage");
        let database = ConfigDatabase::new(root.path());
        assert!(database.load().unwrap().state.profiles.is_empty());

        let state = sample_state();
        database.save(&state).unwrap();
        let loaded = ConfigDatabase::new(root.path()).load().unwrap();
        assert!(loaded.notice.is_none());
        assert_eq!(
            serde_json::to_value(loaded.state).unwrap(),
            serde_json::to_value(state).unwrap()
        );
    }

    #[test]
    fn a_damaged_database_is_kept_and_reported() {
        let root = TempDir::new("damaged");
        let garbage = b"this is not a database, but it is somebody's only copy".repeat(40);
        std::fs::write(root.path().join("state.db"), &garbage).unwrap();

        let loaded = ConfigDatabase::new(root.path()).load().unwrap();
        assert!(loaded.state.profiles.is_empty());
        assert!(loaded.notice.is_some());
        let backup = std::fs::read_dir(root.path())
            .unwrap()
            .flatten()
            .find(|entry| entry.file_name().to_string_lossy().contains(".damaged-"))
            .expect("the damaged file is kept");
        assert_eq!(std::fs::read(backup.path()).unwrap(), garbage);
    }

    #[test]
    fn databases_from_the_first_release_gain_the_new_preferences() {
        let root = TempDir::new("migration");
        let connection = Connection::open(root.path().join("state.db")).unwrap();
        connection
            .execute_batch(
                "CREATE TABLE app_state (id INTEGER PRIMARY KEY CHECK (id = 1), next_id INTEGER NOT NULL, active_profile_id TEXT);
                 INSERT INTO app_state VALUES (1, 7, NULL);
                 CREATE TABLE preferences (id INTEGER PRIMARY KEY CHECK (id = 1), auto_fetch_interval_minutes INTEGER NOT NULL,
                   auto_prune INTEGER NOT NULL, default_branch_name TEXT NOT NULL, graph_commit_limit INTEGER NOT NULL,
                   lazy_load_graph INTEGER NOT NULL, remember_tabs INTEGER NOT NULL);
                 INSERT INTO preferences VALUES (1, 5, 0, 'trunk', 500, 1, 1);",
            )
            .unwrap();
        drop(connection);

        let state = ConfigDatabase::new(root.path()).load().unwrap().state;
        assert_eq!(state.next_id, 7);
        assert_eq!(state.preferences.default_branch_name, "trunk");
        assert!(state.preferences.confirm_discard);
        assert_eq!(state.preferences.pull_strategy, PullStrategy::Merge);
    }

    #[cfg(unix)]
    #[test]
    fn the_database_is_private_to_the_user() {
        use std::os::unix::fs::PermissionsExt;
        let root = TempDir::new("permissions");
        ConfigDatabase::new(root.path()).load().unwrap();
        let mode = std::fs::metadata(root.path().join("state.db"))
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(mode & 0o777, 0o600);
    }
}
