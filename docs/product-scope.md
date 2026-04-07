# HydraGit Product Scope

## What a serious desktop Git client has to get right

For a GitKraken-class client, appearance matters, but operational reliability matters more. The app has to make common Git flows faster than the terminal without hiding what Git is doing.

That leads to six core requirements:

1. Identity isolation
Each user profile needs its own author identity, host context, SSH behavior, and repository tab session.

2. Repo-centric workspace management
Users need several repositories open at once, with quick switching and persistent tab state across launches.

3. Graph-first history comprehension
The center of the UI should help users understand branch divergence, merge points, head position, and commit ordering quickly.

4. Working tree clarity
Staged and unstaged states need to be obvious, fast to manipulate, and safe.

5. Fast branch operations
Checkout, create branch, fetch, and push need to be one-click or near one-click actions.

6. Credible failure reporting
When Git operations fail, the user must see the real command outcome instead of a vague UI error.

## Current implementation choices

- Native desktop shell via `Tauri` with a Rust command backend
- Modern UI layer via `React` + `Vite`
- Git operations delegated to system `git` instead of a partial reimplementation
- Profile model designed around separate tab sets
- Toolbar and three-pane layout modeled after Git client expectations
- Persistence stored in a JSON state file under the app config directory
- Conflict handling split into a fast conflict-file list and a heavier IntelliJ-style merge panel on demand

## Why the system Git path was chosen first

For a tool like this, authentication and compatibility are usually harder than drawing the UI. Using the machine's installed `git` immediately gives HydraGit:

- existing SSH agent usage
- existing credential helper support
- provider-specific remote URL compatibility
- predictable Git behavior matching terminal usage

That is more important for a first working build than replacing every operation with a Rust Git library early.

## Planned next steps toward deeper parity

- diffs and hunk staging
- stash list and apply/pop flows
- merge/rebase/cherry-pick tooling beyond the current conflict resolver
- remote branch discovery and tracking checkout
- richer graph rendering with lane coloring and selection
- provider integrations for GitHub and GitLab metadata
- command palette and keyboard shortcuts
