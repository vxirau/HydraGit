use crate::models::{
    default_integrations, AppPreferences, GitHost, IntegrationProvider, PersistedState, Profile,
    ProviderIntegration, RecentRepo, RepoTab,
};
use anyhow::{Context, Result};
use rusqlite::{params, Connection, OptionalExtension, Transaction};
use std::path::{Path, PathBuf};

const SCHEMA_VERSION: i64 = 2;

pub struct ConfigDatabase {
    db_path: PathBuf,
    legacy_json_path: PathBuf,
}

impl ConfigDatabase {
    pub fn new(config_dir: &Path) -> Self {
        Self {
            db_path: config_dir.join("state.db"),
            legacy_json_path: config_dir.join("state.json"),
        }
    }

    pub fn load_state(&self) -> Result<PersistedState> {
        let mut connection = self.open_connection()?;
        self.initialize_schema(&connection)?;

        if !self.has_persisted_state(&connection)? {
            self.migrate_legacy_json_if_needed(&mut connection)?;
        }

        self.read_state(&connection)
    }

    pub fn save_state(&self, state: &PersistedState) -> Result<()> {
        let mut connection = self.open_connection()?;
        self.initialize_schema(&connection)?;
        let transaction = connection.transaction()?;
        self.write_state(&transaction, state)?;
        transaction.commit()?;
        Ok(())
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
              remember_tabs INTEGER NOT NULL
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
        let legacy_state: PersistedState = serde_json::from_str(&raw).with_context(|| {
            format!(
                "Unable to parse legacy config file {}",
                self.legacy_json_path.display()
            )
        })?;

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
                "SELECT auto_fetch_interval_minutes, auto_prune, default_branch_name, graph_commit_limit, lazy_load_graph, remember_tabs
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
            "INSERT INTO preferences(id, auto_fetch_interval_minutes, auto_prune, default_branch_name, graph_commit_limit, lazy_load_graph, remember_tabs)
             VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(id) DO UPDATE SET
               auto_fetch_interval_minutes = excluded.auto_fetch_interval_minutes,
               auto_prune = excluded.auto_prune,
               default_branch_name = excluded.default_branch_name,
               graph_commit_limit = excluded.graph_commit_limit,
               lazy_load_graph = excluded.lazy_load_graph,
               remember_tabs = excluded.remember_tabs",
            params![
                state.preferences.auto_fetch_interval_minutes as i64,
                bool_to_int(state.preferences.auto_prune),
                state.preferences.default_branch_name,
                state.preferences.graph_commit_limit as i64,
                bool_to_int(state.preferences.lazy_load_graph),
                bool_to_int(state.preferences.remember_tabs),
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

fn bool_to_int(value: bool) -> i64 {
    if value {
        1
    } else {
        0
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
