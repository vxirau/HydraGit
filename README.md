<div align="center">
  <img src="public/hydragit.png" alt="HydraGit" width="120">
  <h1>HydraGit</h1>
  <p>
    <strong>A native macOS Git client with a modern UI and powerful merge-conflict resolution</strong>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Tauri-2.0-24C8D8?logo=tauri&style=flat-square" alt="Tauri">
    <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&style=flat-square" alt="React">
    <img src="https://img.shields.io/badge/Rust-1.85+-000000?logo=rust&style=flat-square" alt="Rust">
    <img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="License">
  </p>
</div>

---

> **⚠️ Active Development**
> HydraGit is currently in active development and not yet production-ready. Expect breaking changes and incomplete features.

HydraGit is built for developers who want a **GitKraken-class workflow** with a cleaner, more modern interface and a stronger focus on merge conflict resolution. It combines the reliability of native Git with a polished desktop experience.

## ✨ Features

- **Multiple repository tabs** – Work across projects without context switching
- **Profile-scoped sessions** – Isolate Git identity, SSH keys, and tabs per profile
- **Visual commit history** – Git graph-style lane column for intuitive branch navigation
- **Smart conflict resolution** – IntelliJ-style three-pane merge resolver for complex conflicts
- **Native performance** – Rust-powered backend with zero overhead

## 🚀 Quick Start

```bash
# Run the development server
./scripts/dev.sh

# Or use npm
npm run desktop:dev
```

## 🛠️ Tech Stack

| Layer | Technology |
|-------|------------|
| Desktop shell | [Tauri](https://tauri.app) v2 |
| UI framework | [React](https://react.dev) 19 + [Vite](https://vitejs.dev) |
| Backend | Rust 1.85+ |
| Git operations | Local `git` executable (preserves your SSH agents & credentials) |
| State persistence | Native Rust with JSON storage |

## 📦 Current Capabilities

### Repository Management
- Create and switch between multiple Git profiles (GitHub, GitLab, self-hosted, generic)
- Persist separate tab sessions per profile
- Open, clone, and initialize repositories directly in-app

### Git Operations
- Visual commit graph with branch lanes
- Stage, unstage, and commit with message descriptions
- Fetch and push with profile-specific SSH overrides
- Create and switch branches from the left panel

### Conflict Resolution
- List all conflicted files before opening a merge tool
- Quick-resolve conflicts (accept ours/theirs)
- Full three-column merge resolver for manual resolution

## 🏗️ Architecture

```
src/
├── App.tsx              # App shell and state orchestration
└── components/          # Modular UI components

src-tauri/
├── src/
│   ├── lib.rs           # Tauri command layer & persistence
│   ├── git.rs           # Git execution & parsing
│   └── model.rs         # Profiles & tab state models
```

## 🎯 Product Direction

HydraGit's design is informed by GitKraken's interaction patterns:

- Repository tabs with open/clone/init flows
- Profile-centric account management
- Left-panel navigation for repos and branches
- Commit graph with message focus
- Toolbar-first Git actions (fetch, push, branch)

**References:**
- [GitKraken Git GUI cheat sheet](https://www.gitkraken.com/wp-content/uploads/2021/05/gitkraken-git-gui-cheat-sheet-v4.pdf)
- [Why choose GitKraken](https://www.gitkraken.com/wp-content/uploads/2021/06/why-gitkraken.pdf)

## ⚠️ Known Gaps

This is a working foundation. Notable areas for future development:

- Side-by-side diffs and hunk-level staging
- File history, blame, and diff views
- Merge, rebase, squash, and cherry-pick workflows
- Remote branch management
- Pull requests, issues, and CI integrations
- Drag-and-drop graph interactions
- Stash UI, submodules, and Git LFS
- Native macOS packaging & code signing

---
