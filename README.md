<div align="center">
  <img src="public/hydragit.png" alt="HydraGit" width="110">
  <h1>HydraGit</h1>
  <p>
    <strong>A free, open-source Git client for macOS, Windows, and Linux.</strong><br>
    Visual commit graphs · tabbed multi-repo workspaces · IntelliJ-style merge resolution
  </p>
  <p>
    <a href="#-quick-start"><img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-10151f?style=flat-square" alt="Platforms"></a>
    <img src="https://img.shields.io/badge/Tauri-2.0-24C8D8?logo=tauri&style=flat-square" alt="Tauri">
    <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&style=flat-square" alt="React">
    <img src="https://img.shields.io/badge/Rust-stable-000000?logo=rust&style=flat-square" alt="Rust">
    <img src="https://img.shields.io/badge/license-MIT-2dd4bf?style=flat-square" alt="MIT License">
  </p>
  <p>
    <a href="https://github.com/vxirau/HydraGit/releases">Download latest</a>
    ·
    <a href="#-quick-start">Build from source</a>
    ·
    <a href="#-roadmap">Roadmap</a>
    ·
    <a href="#-contributing">Contributing</a>
  </p>
</div>

---

> [!WARNING]
> **Active development.** HydraGit is not yet production-ready. Expect breaking changes and incomplete features.

## Why HydraGit

Most Git clients make you choose between heavyweight subscriptions, Electron sluggishness, or a bare-bones UI. HydraGit takes a different path:

- **Free forever.** No tiers, no licenses, no accounts.
- **Open source.** Read it, audit it, build it yourself.
- **Native where it counts.** A Rust backend on libgit2 and OS webview — no bundled Chromium, low memory footprint.
- **Conflict-first design.** Merge resolution is a first-class workflow, not an afterthought.

## Features

**Workspace**
- Multiple repositories open simultaneously in tabs — no window juggling
- Profile-scoped sessions: isolate Git identity, SSH config, and tabs per context (work / personal / OSS)
- Open, clone, and initialize repositories directly in-app
- Import existing setup from other Git clients (GitKraken, Gitnuro, Sourcegit, and more)

**History & graph**
- Visual commit graph with real branch lanes and ref decorations
- Remote ghost-lanes so you can see where upstream heads sit
- Incremental history loading for large repositories
- Commit inspection with per-file diffs

**Working tree**
- Stage, unstage, and commit with message + description
- Fetch, pull, and push with profile-specific SSH overrides
- Merge, rebase, or fast-forward pulls with optional auto-stash
- Edits made in your editor or terminal show up as they happen; use Fetch to check remotes
- Create, check out, and delete branches from the sidebar
- Cherry-pick and revert commits from the graph
- Commits run your Git hooks and signing setup, exactly as in a terminal
- Optional background fetch

**Merge conflicts**
- Conflicted-file list before opening the resolver
- Three-pane resolver (yours / result / theirs) inspired by IntelliJ
- Accept either side, keep both, or edit the result inline
- Conflict navigation with auto-advance and resolution tracking
- Resolve incoming deletions and stash conflicts, then finish merges with both parents preserved
- Continue or abort a stopped merge, rebase, cherry-pick, or revert

**Desktop**
- Native menus with shortcuts for every common action
- Open a repository with `hydragit <folder>` (macOS: `open -a HydraGit <folder>`), by dropping it on the Dock icon, or with "Open With"
- Jump to Finder, a terminal, or the commit page on your Git host
- One running instance, with window size and position restored

## Quick Start

### Download

Grab the latest installer for your platform from the [Releases page](https://github.com/vxirau/HydraGit/releases):

| Platform | Format |
|----------|--------|
| macOS (Apple Silicon / Intel) | `.dmg` |
| Windows | `.msi` |
| Linux | `.AppImage` / `.deb` |

### Build from source

Requirements: **Node.js 22.18+**, **npm**, **Rust** (stable), and platform prerequisites from the [Tauri v2 guide](https://tauri.app/start/prerequisites/).

```bash
# Install dependencies
npm install

# Run in development mode
npm run desktop:dev

# Build a release bundle (dmg / msi / AppImage)
npm run desktop:build

# Build, sign and install into /Applications (macOS)
npm run desktop:install
```

`npm run dev` alone serves the interface with sample data at http://127.0.0.1:4317, which is the
quickest way to work on it. Add `?scene=conflict` (or `rebase`, `empty`, `hub`, `first-run`, ...) for
other states; see `src/dev/mockBackend.ts`.

For an isolated local QA session, set `HYDRAGIT_CONFIG_DIR` to a temporary directory
before launching HydraGit. Profiles, tabs, and the SQLite database stay in that
directory; your normal app configuration is kept separate.

## Tech Stack

| Layer | Technology |
|-------|------------|
| Desktop shell | [Tauri](https://tauri.app) v2 |
| UI | [React](https://react.dev) 19 + [Vite](https://vitejs.dev) + TypeScript |
| Backend | Rust (stable edition 2021) |
| Git operations | `git` CLI for reads and changes, so hooks, filters, credentials, and signing work as usual; libgit2 via [`git2`](https://crates.io/crates/git2) to inspect repository state |
| Local storage | SQLite via [`rusqlite`](https://crates.io/crates/rusqlite) (WAL mode) |

## Architecture

```
src/                          # React frontend
├── App.tsx                   # App shell and state orchestration
├── components/
│   ├── git/                  # Graph, diff, staging, conflict resolver
│   ├── settings/             # Settings modal sections
│   ├── shell/                # Tabs, hub, overlays, chrome
│   └── imports/              # Client-import tooling UI
└── hooks/                    # Shared React hooks

src-tauri/                    # Rust backend
└── src/
    ├── lib.rs                # App setup and command registry
    ├── desktop.rs            # Menus, window lifecycle, folders opened from the system
    ├── commands/             # Command handlers (repos, profiles, imports, system)
    ├── git/                  # Snapshot, history, staging, branching, operations
    │   └── runner.rs         # The only place that launches `git`
    ├── imports/              # Import engines for other Git clients
    ├── models/               # Domain models
    └── storage.rs            # SQLite persistence layer
```

### Releasing

1. Set the same version in `package.json` and `src-tauri/Cargo.toml`.
2. Push a tag such as `v0.2.0`. CI runs the full test suite, builds every platform, and creates a draft release.
3. Check the installers and publish the draft.

macOS builds are ad-hoc signed, so the first launch needs **System Settings → Privacy & Security → Open Anyway**.

## Roadmap

HydraGit is a working foundation with an ambitious path ahead:

- [ ] Side-by-side diffs and hunk-level staging
- [ ] File history, blame, and rich diff views
- [ ] Merge, rebase, and squash branches from the graph
- [ ] Stash management UI
- [ ] Submodules and Git LFS support
- [ ] Drag-and-drop graph interactions (branch/merge by drag)
- [ ] Developer ID signing and notarization
- [ ] Auto-update channel

Have a feature in mind? [Open an issue](https://github.com/vxirau/HydraGit/issues).

## Contributing

Contributions are welcome! This project is in active development, so the best first steps are:

1. [Open an issue](https://github.com/vxirau/HydraGit/issues) describing a bug or proposal
2. Fork, create a feature branch, and keep changes focused
3. Run `npm run build`, `npm test`, `npm run lint:rust`, and `npm run test:rust` before opening a PR

## License

[MIT](LICENSE) © Victor Xirau Guardans

---

<div align="center">
  <sub>If HydraGit saves you time, consider giving the repo a ⭐ — it helps others discover the project.</sub>
</div>
