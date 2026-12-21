# HydraGit Config Storage

HydraGit now uses a local SQLite database instead of a single JSON blob for app configuration.

Database location:
- macOS: `~/Library/Application Support/com.Project-K.HydraGit/state.db`
- Linux: `~/.config/hydragit/state.db`
- Windows: `%APPDATA%\Project K\HydraGit\config\state.db`

Set `HYDRAGIT_CONFIG_DIR` to use another folder. The database, SSH keys, `known_hosts`, and import
archives all move with it, and the session ignores the single-instance lock and saved window position.

Legacy migration:
- If `state.db` does not exist and the old `state.json` is present in the same config directory,
  HydraGit imports that JSON state into SQLite on startup.

Why SQLite:
- Portable single-file database
- Atomic transactions for settings/profile changes
- Structured tables instead of rewriting one large document
- Easier future migrations as settings, integrations, and workspace metadata grow

Current schema areas:
- `app_state`: active profile and next id counter
- `preferences`: global UI and Git defaults
- `profiles`: profile identity and SSH settings
- `repo_tabs`: per-profile repository tabs
- `profile_integrations`: provider account connections per profile
- `recent_repos`: recent repository list

Import archive area:
- `imports/gitkraken/*.json`: one-time GitKraken migration snapshots kept under HydraGit’s own
  config folder for traceability and future importer work

Design notes:
- Writes are transactional and replace the persisted config snapshot atomically.
- Git repository contents are not stored here; this database only tracks HydraGit app metadata.
- Provider access tokens are stored in the database as plain text, readable only by the current user
  (mode 0600). Moving them to the system keychain is still open.
- A damaged database is renamed to `state.db.damaged-<timestamp>` and reported at startup. If it cannot
  be read for another reason, the session runs in memory so the file is never overwritten.
- A change that cannot be saved is rolled back in memory too.
- GitKraken imports are treated as migrations, not live links. After import, HydraGit works from
  its own database and archived snapshot files.
