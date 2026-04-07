# HydraGit Config Storage

HydraGit now uses a local SQLite database instead of a single JSON blob for app configuration.

Database location:
- macOS: `~/Library/Application Support/com.Project K.HydraGit/state.db`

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
- Provider access tokens are currently stored locally in the database. A future hardening pass can
  move secrets into the macOS keychain while keeping the same relational config model.
- GitKraken imports are treated as migrations, not live links. After import, HydraGit works from
  its own database and archived snapshot files.
