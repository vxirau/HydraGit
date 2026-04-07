# HydraGit

HydraGit is a native macOS Git client with a Rust backend and a Tauri desktop shell, aimed at a GitKraken-class workflow with a more modern UI and a stronger merge-conflict experience.

- multiple repository tabs
- profile-scoped tab sets
- profile-specific Git identity and SSH overrides
- visual commit history and branch navigation
- stage, unstage, commit, fetch, push, clone, and checkout flows inside the app

The current app is built with:

- `Tauri` for the native desktop container
- `React` + `Vite` for the UI layer
- Rust commands in `src-tauri` for Git operations and persistence
- the local `git` executable for repository actions so existing SSH agents, credential helpers, and provider auth continue to work

## Run

```bash
./scripts/dev.sh
```

or:

```bash
npm run desktop:dev
```

## Current Functionality

- Create multiple Git profiles such as GitHub, GitLab, self-hosted GitLab, or generic Git.
- Persist a separate tab session for each profile.
- Open existing repositories into profile-specific tabs.
- Clone repositories directly into the active profile.
- Visualize commit history with a Git graph-style lane column.
- Inspect local branches and switch branches from the left panel.
- Create a new branch from the active repository toolbar.
- Inspect staged and unstaged file lists.
- Stage one file, unstage one file, or stage everything.
- Commit staged changes with summary and description.
- Fetch and push using the active profile's identity and SSH override.
- List all conflicted files before opening a merge tool.
- Resolve a conflicted file directly by accepting the current branch or incoming branch.
- Open an IntelliJ-style three-column merge resolver for manual conflict resolution.

## Architecture

- `src/App.tsx`: app shell and state orchestration.
- `src/components/`: modular UI for conflict management and merge resolution.
- `src-tauri/src/lib.rs`: Tauri command layer and persisted application state.
- `src-tauri/src/git.rs`: Git command execution, status/history parsing, and merge-conflict helpers.
- `src-tauri/src/model.rs`: persisted profiles and repository tab state.

## Product Direction

The product scope is based on the key interaction surfaces documented by GitKraken's own UI overview and cheat sheet:

- repository tabs and open/clone/init flow
- profile/account management
- left panel repo and branch navigation
- commit graph and commit message focus
- commit panel with stage/unstage workflow
- toolbar-first fetch, push, branch, and related Git actions

Reference sources:

- [GitKraken Git GUI cheat sheet](https://www.gitkraken.com/wp-content/uploads/2021/05/gitkraken-git-gui-cheat-sheet-v4.pdf)
- [Why choose the GitKraken Git GUI](https://www.gitkraken.com/wp-content/uploads/2021/06/why-gitkraken.pdf)

## Important Gaps

This is a working foundation, not full GitKraken parity. The main missing areas are:

- side-by-side diffs and hunk-level staging
- diff view, hunk staging, and richer file history/blame tooling
- merge, rebase, squash, and cherry-pick workflows beyond direct conflict handling
- remote branch checkout and branch management beyond local branch creation
- pull requests, issues, CI visibility, and provider APIs
- drag-and-drop graph interactions, stash UI, submodules, and Git LFS controls
- native macOS packaging, code signing, and hardened runtime distribution work
