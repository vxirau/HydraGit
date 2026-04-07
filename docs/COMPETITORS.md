# Competitor Analysis & Feature Roadmap

This document surveys three open-source Git GUI clients, compares their capabilities with HydraGit's current state, and produces a prioritized feature list for future development.

---

## Competitors

### 1. LithiumGit

| | |
|---|---|
| **Repository** | [TulshiDas39/LithiumGit](https://github.com/TulshiDas39/LithiumGit) |
| **Website** | [lithiumgit.com](https://www.lithiumgit.com) |
| **Tech stack** | TypeScript + Electron + SCSS |
| **Platforms** | Windows, macOS, Linux |
| **License** | MIT |
| **Stars** | ~20 |

**Features:**
- Interactive commit graph view with branch relationship visualization
- Branch management (create, checkout, delete)
- Merge with conflict resolution
- Rebase from graph view
- Cherry-pick individual commits
- Stash management (pop, apply, delete)
- Local changes view with file staging
- Searchable/filterable commit list
- Cross-platform (Electron)

**Strengths:** Clean graph visualization, simple UI that covers the basics well. Cherry-pick and stash are accessible directly from the graph.

**Weaknesses:** Small community (20 stars), Electron-based (heavy resource usage), no diff viewer, no remote management UI, no submodule or LFS support, no theming.

---

### 2. SourceGit

| | |
|---|---|
| **Repository** | [sourcegit-scm/sourcegit](https://github.com/sourcegit-scm/sourcegit) |
| **Website** | [sourcegit-scm.github.io](https://sourcegit-scm.github.io) |
| **Tech stack** | C# + .NET + Avalonia UI |
| **Platforms** | Windows, macOS, Linux (X11 + Wayland) |
| **License** | MIT |
| **Stars** | ~4.8k |

**Features:**
- **Repository operations:** clone, fetch, pull, push, archive
- **Branch management:** create, delete, rename, tracking configuration
- **Commit operations:** amend, reword, squash, interactive rebase
- **Merge/rebase/reset/revert/cherry-pick** with full UI
- **Visual commit graph** with decorations
- **Diff viewer:** side-by-side text diff, image diff (side-by-side, swipe, blend modes)
- **File history** and **blame** annotation
- **Revision comparison** and branch difference analysis
- **Stash** management
- **Submodule** support
- **Worktree** support
- **Tag** management
- **GitFlow** workflow integration
- **Git LFS** integration
- **Bisect** UI for identifying problematic commits
- **Patch** creation and application
- **AI commit messages** (OpenAI integration with custom endpoint)
- **Conventional commit helper** with customizable types
- **Pull request creation** for GitHub, GitLab, Gitea, Gitee, Bitbucket
- **Commit search** functionality
- **Issue linking**
- **Custom actions** (user-defined commands)
- **Git command logging** and audit trail
- **Light/dark themes** with customization
- **14 languages** (EN, DE, ES, FR, IT, PT, RU, UK, ZH, JA, KO, TA, ID)
- **External editor integration** (VS Code, Sublime, Visual Studio, Zed, JetBrains)
- **SSH per-remote** configuration
- **Portable mode** (Windows/Linux)
- **CLI launcher** for opening repos, viewing file history, blame from terminal
- **Workspace management** (multiple repos)
- Requires Git >= 2.25.1 installed on the system

**Strengths:** The most feature-complete open-source Git GUI available. Covers nearly everything GitKraken does, plus AI commit messages, bisect, worktrees, custom actions, and multi-provider PR creation. Native performance via Avalonia. Huge community (4.8k stars).

**Weaknesses:** No multi-profile identity system (our differentiator). C#/.NET stack less common for desktop apps on macOS/Linux. No drag-and-drop graph interactions.

---

### 3. Gitnuro

| | |
|---|---|
| **Repository** | [JetpackDuba/Gitnuro](https://github.com/JetpackDuba/Gitnuro) |
| **Website** | [gitnuro.com](https://gitnuro.com) |
| **Tech stack** | Kotlin + JetBrains Compose Desktop + JGit + Rust (small portion) |
| **Platforms** | Windows, macOS, Linux |
| **License** | GPL-3.0 |
| **Stars** | ~2.4k |

**Features:**
- **Core operations:** clone, commit, amend, reset, revert, pull, push, force push
- **Staging:** stage/unstage files, individual hunks, and specific lines
- **Branching:** create/delete local branches, view remote branches, change tracking
- **Tag management:** create/delete local tags
- **Diff viewer:** text diff, side-by-side diff, image diff (side-by-side)
- **History log** with branch visualization
- **Merge** and **rebase** (including interactive rebase)
- **Stash** and pop stash
- **Detached HEAD** checkout
- **Remote management** (add, remove remotes; delete remote branches)
- **Submodule** support
- **File blame** and **file history**
- **Commit search** (by message, author, commit ID)
- **New repo initialization**
- **Custom themes** via JSON with 22+ color properties
- **No telemetry** (explicit privacy stance)
- **JVM-based** (performs well on large repos)

**Planned features:** patch creation/application, remote tag removal, stash visualization in log tree, syntax highlighting in diffs, enhanced log filtering.

**Strengths:** Hunk-level and line-level staging is excellent. JGit means no external Git dependency. Strong privacy stance. Compose Desktop gives native-feeling UI. Good interactive rebase support.

**Weaknesses:** GPL-3.0 (restrictive for commercial use). No LFS, no worktrees, no GitFlow, no AI features, no PR integration, no external editor integration, no multi-language support. Requires JRE 17.

---

## Feature Comparison Matrix

| Feature | HydraGit | LithiumGit | SourceGit | Gitnuro |
|---|:---:|:---:|:---:|:---:|
| **Multi-profile identity** | **Yes** | - | - | - |
| **Profile-scoped tabs** | **Yes** | - | - | - |
| **SSH override per profile** | **Yes** | - | Per-remote | - |
| Clone / Init / Open repo | Yes | Yes | Yes | Yes |
| Commit (stage/unstage/commit) | Yes | Yes | Yes | Yes |
| **Hunk-level staging** | - | - | Yes | **Yes** |
| **Line-level staging** | - | - | - | **Yes** |
| Fetch / Pull / Push | Fetch+Push | - | Yes | Yes |
| Force push | - | - | Yes | Yes |
| Branch create/checkout | Yes | Yes | Yes | Yes |
| Branch delete/rename | - | Yes | Yes | Yes |
| Remote branch checkout | - | - | Yes | Yes |
| Merge | - | Yes | Yes | Yes |
| Rebase | - | Yes | Yes | Yes |
| Interactive rebase | - | - | **Yes** | **Yes** |
| Cherry-pick | - | Yes | Yes | - |
| Revert commits | - | - | Yes | Yes |
| Amend commits | - | - | Yes | Yes |
| Squash commits | - | - | Yes | - |
| Reset commits | - | - | Yes | Yes |
| Stash (save/pop/apply/delete) | - | Yes | Yes | Yes |
| Tag management | - | - | Yes | Yes |
| Visual commit graph | Yes | **Yes** | Yes | Yes |
| Side-by-side diff | - | - | **Yes** | **Yes** |
| Image diff | - | - | **Yes** | Yes |
| File blame | - | - | **Yes** | Yes |
| File history | - | - | **Yes** | Yes |
| Commit search | - | Yes | Yes | Yes |
| Submodules | - | - | Yes | Yes |
| Worktrees | - | - | **Yes** | - |
| Git LFS | - | - | **Yes** | - |
| GitFlow | - | - | **Yes** | - |
| Bisect | - | - | **Yes** | - |
| Patch create/apply | - | - | Yes | Planned |
| Conflict resolution | **3-col** | Basic | Yes | Yes |
| PR creation (multi-provider) | - | - | **Yes** | - |
| AI commit messages | - | - | **Yes** | - |
| Conventional commits helper | - | - | **Yes** | - |
| Custom actions/scripts | - | - | **Yes** | - |
| Light/dark themes | - | - | Yes | Yes |
| Custom themes | - | - | Yes | **Yes** |
| Multi-language (i18n) | - | - | **14 langs** | - |
| External editor integration | - | - | **Yes** | - |
| CLI launcher | - | - | Yes | - |
| GitKraken import | **Yes** | - | - | - |
| No telemetry | Yes | - | Yes | **Yes** |

---

## Features Worth Implementing in HydraGit

Organized by impact and implementation complexity. Each entry describes what it is, how it would work in HydraGit, and what value it adds.

### Tier 1 -- High Impact, Core Git Workflow

These are table-stakes features that every serious Git GUI needs.

#### 1. Side-by-Side Diff Viewer
**What:** Display file changes in a two-column layout with left (old) and right (new) panes, syntax-highlighted, with line numbers.
**How it works:** When a user clicks any file in the staged/unstaged list or any commit in the history, a diff panel opens showing the full file diff. Support unified and split view toggle.
**Value:** This is the #1 missing feature. Users cannot currently inspect what changed in a file before staging or committing. Every competitor has this.

#### 2. Hunk-Level and Line-Level Staging
**What:** Allow staging/unstaging individual diff hunks or even individual lines, not just entire files.
**How it works:** In the diff viewer, each hunk gets a "Stage hunk" / "Unstage hunk" button. Individual lines get checkboxes or click-to-toggle. Uses `git add -p` style patching under the hood.
**Value:** Essential for clean commits. Gitnuro's line-level staging is best-in-class. Lets users split a file's changes across multiple commits.

#### 3. Pull (Fetch + Merge/Rebase)
**What:** A proper `git pull` command with options for merge vs rebase strategy.
**How it works:** Toolbar button next to Fetch and Push. Dropdown or setting to choose pull strategy (merge, rebase, fast-forward only). Respects per-profile identity.
**Value:** Currently HydraGit only has fetch and push separately. Pull is the most common Git operation.

#### 4. Stash Management
**What:** Save, list, apply, pop, drop, and inspect stashes.
**How it works:** A "Stash" section in the left sidebar showing all stashes. Right-click menu or buttons for apply/pop/drop. "Stash" button in the toolbar to save current changes. Stash entries show their message and timestamp.
**Value:** Stashing is critical for context-switching. All three competitors support it.

#### 5. Amend Last Commit
**What:** Modify the most recent commit's message and/or content.
**How it works:** A checkbox "Amend" next to the commit button. When checked, the commit message pre-fills with the last commit's message, and committing amends rather than creating new.
**Value:** Extremely common workflow. SourceGit and Gitnuro both have it.

#### 6. Tag Management
**What:** Create, delete, list, and push tags.
**How it works:** Tags section in left sidebar. "Create tag" from right-click on a commit in the graph. Push tags button. Lightweight and annotated tag support.
**Value:** Essential for release workflows. SourceGit and Gitnuro support it.

---

### Tier 2 -- High Impact, Advanced Git

These significantly expand what power users can do.

#### 7. Merge Workflow (Non-Conflict)
**What:** Full merge UI -- select source branch, preview, execute merge, handle fast-forward vs no-ff.
**How it works:** Right-click a branch in the sidebar -> "Merge into current branch". Options for merge strategy. Preview of what will change. HydraGit already has excellent conflict resolution -- this completes the flow.
**Value:** Currently users can only resolve conflicts but can't initiate merges from the UI.

#### 8. Rebase
**What:** Rebase current branch onto another branch.
**How it works:** Right-click branch -> "Rebase onto...". Progress indicator during rebase. Conflict resolution reuses existing merge resolver. Abort/continue/skip controls.
**Value:** Core workflow for keeping feature branches up to date. LithiumGit, SourceGit, Gitnuro all have it.

#### 9. Interactive Rebase
**What:** Reorder, squash, fixup, edit, or drop commits in a visual interface.
**How it works:** Right-click a commit in the graph -> "Interactive rebase from here". Opens a modal with draggable commit list, each with a dropdown (pick/squash/fixup/edit/drop). Execute button applies the rebase.
**Value:** The most powerful history-editing tool. SourceGit and Gitnuro both support it. This is a major differentiator vs basic Git GUIs.

#### 10. Cherry-Pick
**What:** Apply a specific commit from any branch onto the current branch.
**How it works:** Right-click a commit in the graph -> "Cherry-pick". Handles conflicts via existing resolver.
**Value:** Common workflow for hotfixes. LithiumGit and SourceGit support it.

#### 11. Revert Commits
**What:** Create a new commit that undoes the changes from a previous commit.
**How it works:** Right-click a commit -> "Revert". Creates the revert commit with standard message. Conflict resolution if needed.
**Value:** Safe way to undo changes in shared branches. SourceGit and Gitnuro support it.

#### 12. Reset (Soft/Mixed/Hard)
**What:** Move the current branch pointer to a different commit.
**How it works:** Right-click a commit -> "Reset to here" -> choose soft/mixed/hard. Confirmation dialog for hard reset with clear warning.
**Value:** Essential for local history management. SourceGit and Gitnuro support it.

#### 13. File Blame
**What:** Show line-by-line annotation of who last modified each line and when.
**How it works:** Right-click a file in the changes list or file tree -> "Blame". Opens a blame view with color-coded commit annotations per line, clickable to see the full commit.
**Value:** Critical for understanding code authorship. SourceGit and Gitnuro both have it.

#### 14. File History
**What:** Show all commits that touched a specific file.
**How it works:** Right-click a file -> "View history". Opens a filtered commit list showing only commits affecting that file, with diffs for each.
**Value:** Essential for tracking how a file evolved. SourceGit and Gitnuro support it.

---

### Tier 3 -- Medium Impact, Polish & Power Features

#### 15. Remote Branch Checkout
**What:** Check out a remote branch as a new local tracking branch.
**How it works:** Remote branches listed in the sidebar under each remote. Double-click or right-click -> "Checkout" creates a local tracking branch.
**Value:** Currently HydraGit only shows local branches. Users need to see and check out remote branches.

#### 16. Branch Delete and Rename
**What:** Delete local/remote branches, rename local branches.
**How it works:** Right-click branch in sidebar -> "Delete" (with confirmation), "Rename". For remote deletion, extra confirmation warning.
**Value:** Basic branch housekeeping that all competitors support.

#### 17. Force Push (with Lease)
**What:** Force push with `--force-with-lease` safety.
**How it works:** Dropdown on push button with "Force push (with lease)" option. Always uses `--force-with-lease` rather than raw `--force` for safety.
**Value:** Needed after interactive rebase or amend. Gitnuro and SourceGit support it.

#### 18. Commit Search / Filter
**What:** Search commits by message, author, hash, or date range.
**How it works:** Search bar above the commit graph. Filters the visible graph in real-time. Support for regex patterns.
**Value:** HydraGit has basic commit search but could enhance with author/date/hash filters. All competitors have this.

#### 19. Light/Dark Theme Toggle
**What:** Built-in light and dark themes.
**How it works:** Settings panel or toolbar toggle. Persisted in app state. CSS variables already support this architecture.
**Value:** The current dark-only theme won't suit all users. SourceGit and Gitnuro both offer themes.

#### 20. Submodule Support
**What:** Initialize, update, add, and remove Git submodules.
**How it works:** Submodules section in the left sidebar. Status indicators (initialized, dirty, detached). Right-click actions for update, init, deinit.
**Value:** Important for projects that use submodules. SourceGit and Gitnuro support it.

#### 21. Image Diff
**What:** Visual comparison of image files across commits.
**How it works:** When a diff involves an image file, show side-by-side image comparison. SourceGit also supports swipe and blend modes for pixel-level comparison.
**Value:** Invaluable for repos with design assets. SourceGit has the best implementation.

---

### Tier 4 -- Differentiators & Advanced

#### 22. AI-Generated Commit Messages
**What:** Use an LLM to generate commit messages from staged diffs.
**How it works:** Button next to the commit message field that sends the staged diff to a configurable AI endpoint (OpenAI-compatible). User reviews and edits the suggestion before committing.
**Value:** Modern productivity feature. SourceGit pioneered this among open-source Git GUIs. HydraGit could support multiple providers (OpenAI, Anthropic, local models).

#### 23. Conventional Commit Helper
**What:** Structured commit message builder following the Conventional Commits specification.
**How it works:** Dropdown to select type (feat, fix, chore, docs, etc.), optional scope field, breaking change toggle. Composes the prefix automatically. Customizable types via settings.
**Value:** Enforces team commit conventions. SourceGit has this with customizable types.

#### 24. Pull Request Creation
**What:** Create PRs/MRs for GitHub, GitLab, Gitea, Bitbucket directly from the app.
**How it works:** "Create PR" button when the current branch is ahead of remote. Opens a form with title, description, target branch, reviewers. Uses provider APIs. HydraGit's profile system naturally maps to providers.
**Value:** Huge workflow improvement. SourceGit supports 5 providers. HydraGit's profile-per-provider architecture is perfect for this.

#### 25. GitFlow Workflow
**What:** Built-in support for the GitFlow branching model.
**How it works:** Initialize GitFlow in a repo. Toolbar buttons for "Start Feature", "Start Release", "Start Hotfix", "Finish Feature", etc. Handles the branch naming and merge patterns automatically.
**Value:** Popular branching model. SourceGit supports it natively.

#### 26. Git LFS Integration
**What:** Track, pull, and push LFS-managed files.
**How it works:** LFS section in settings or sidebar. Track file patterns. Status indicators for LFS files. Lock/unlock for collaborative LFS workflows.
**Value:** Required for repos with large binary files. Only SourceGit supports this.

#### 27. Worktree Management
**What:** Create and manage Git worktrees for parallel branch work.
**How it works:** "Worktrees" section in sidebar. Create new worktree for a branch, open in new tab or external editor. Remove worktrees when done.
**Value:** Powerful for working on multiple branches simultaneously. Only SourceGit supports this.

#### 28. Bisect UI
**What:** Visual interface for `git bisect` to find which commit introduced a bug.
**How it works:** Start bisect from a commit range. Mark commits as "good" or "bad" with buttons. The graph highlights the current bisect state and narrows down automatically.
**Value:** Extremely useful debugging tool. Only SourceGit has a GUI for this.

#### 29. Custom Actions / Scripts
**What:** User-defined commands that run against the current repo.
**How it works:** Settings panel to define named actions with shell commands. Actions appear in a menu or toolbar. Can use variables like `{repo_path}`, `{branch}`, `{selected_commit}`.
**Value:** Extensibility without plugins. SourceGit has this.

#### 30. External Editor Integration
**What:** Open files or the repo root in VS Code, Sublime, JetBrains IDEs, etc.
**How it works:** Right-click file -> "Open in editor". Settings to configure preferred editor. Auto-detect installed editors.
**Value:** Bridges the gap between Git GUI and code editing. SourceGit integrates with 6 editors.

#### 31. Syntax Highlighting in Diffs
**What:** Language-aware syntax coloring in the diff viewer.
**How it works:** Detect file language from extension. Apply syntax highlighting to diff content. Gitnuro lists this as planned; SourceGit has it.
**Value:** Makes diffs dramatically easier to read. Should be implemented alongside the diff viewer (Feature #1).

#### 32. Drag-and-Drop Graph Interactions
**What:** Merge or rebase branches by dragging one branch onto another in the commit graph.
**How it works:** Drag a branch label to another branch -> popup asks "Merge" or "Rebase". This is GitKraken's signature interaction model.
**Value:** Intuitive and fast. No open-source competitor has implemented this. Would be a major differentiator.

---

## Implementation Priority Summary

| Priority | Features | Rationale |
|---|---|---|
| **P0 -- Ship blockers** | Side-by-side diff, hunk staging, pull, stash, amend | Cannot compete without these |
| **P1 -- Core power** | Merge UI, rebase, interactive rebase, cherry-pick, revert, reset, blame, file history | Expected by any serious Git user |
| **P2 -- Polish** | Remote branches, branch delete/rename, force push, themes, commit search, tags, submodules, image diff | Quality-of-life improvements |
| **P3 -- Differentiators** | AI commit messages, PR creation, conventional commits, GitFlow, LFS, worktrees, bisect, custom actions, editor integration, syntax highlighting, drag-and-drop graph | Features that make HydraGit stand out |

---

## HydraGit's Unique Advantages

Even without these new features, HydraGit already has differentiators that **none** of these competitors offer:

1. **Multi-profile identity system** -- No competitor lets you switch Git author, SSH key, and provider per profile
2. **Profile-scoped tab sessions** -- Each identity gets its own workspace with independent repo tabs
3. **GitKraken import** -- Migration path from the most popular commercial Git GUI
4. **Three-column merge resolver** -- IntelliJ-style conflict resolution is already best-in-class
5. **Tauri + Rust backend** -- Lighter than Electron (LithiumGit), no JRE dependency (Gitnuro), native on macOS (vs .NET for SourceGit)

The combination of multi-profile identity + the features listed above would create the most capable open-source Git GUI available.

---

## Beyond Competitors: Out-of-the-Box Git Intelligence

These are features no competitor currently offers. They work automatically with zero configuration -- the kind of things that make users say "why doesn't every Git client do this?"

### PR & Remote Awareness

#### 33. Active Pull Request Detection
**What:** Automatically detect open PRs for the current branch and show their status inline.
**How it works:** When a branch is checked out, HydraGit queries the provider API (GitHub, GitLab, etc.) using the profile's credentials. If an open PR exists, a banner appears above the commit graph showing: PR title, number, review status (approved/changes requested/pending), CI check status (pass/fail/running), and merge conflict status. Clicking the banner opens the PR in the browser or an in-app PR detail view.
**Value:** Eliminates the constant tab-switching between Git client and browser. The profile system already knows which provider to query. This should feel like a native part of the commit graph, not a separate feature.

#### 34. PR Merge Conflict Pre-Resolution
**What:** Detect merge conflicts on open PRs *before* merging, and let users resolve them locally using HydraGit's three-column resolver.
**How it works:** When a PR has conflicts, show a "Resolve conflicts" button on the PR banner. Clicking it fetches the target branch, performs a local trial merge, and opens the merge resolver. Once resolved, the user can push the resolution commit directly. This bypasses the terrible web-based conflict editors on GitHub/GitLab.
**Value:** Web-based conflict resolution is universally hated. HydraGit already has a best-in-class merge resolver -- surfacing it for PR conflicts is a natural extension. No other Git GUI connects PR awareness to local conflict resolution.

#### 35. PR Review Comments in Diff View
**What:** Show inline review comments from the PR directly in the local diff viewer.
**How it works:** When viewing a diff for a file that has PR review comments, overlay them at the relevant lines. Users can read, reply, and resolve comments without leaving the app.
**Value:** Code review happens in the diff. Showing review feedback where the code is makes the review-fix-push cycle seamless.

#### 36. Upstream Branch Drift Indicator
**What:** Continuously show how far the current branch has diverged from its upstream (e.g., `main`).
**How it works:** A small widget in the toolbar or status bar showing "14 commits behind main, 3 ahead". Color-coded: green if up-to-date, yellow if behind, red if diverged with potential conflicts. Clicking it offers "Rebase onto main" or "Merge main into branch".
**Value:** Developers often forget to sync with main until conflicts pile up. A persistent, passive indicator prevents this. No setup required -- it just watches.

### Repo Health & Safety

#### 37. Pre-Push Safety Checks
**What:** Run configurable checks before pushing (e.g., detect accidentally committed secrets, large files, debug statements).
**How it works:** Before push, HydraGit scans the outgoing commits for: files matching `.env`, `credentials`, `*.pem`, `*_secret*` patterns; files over a configurable size threshold (default 10MB); common debug patterns (`console.log`, `debugger`, `TODO REMOVE`, `binding.pry`). Shows a warning modal listing findings. User can proceed or cancel. Patterns are customizable per profile.
**Value:** Catches the mistakes that ruin your afternoon. Works out of the box with sensible defaults, no pre-push hook setup required. The profile system means different rules for work vs personal repos.

#### 38. Uncommitted Changes Guard
**What:** Warn before destructive operations (checkout, rebase, reset) if there are uncommitted changes, and offer to stash automatically.
**How it works:** When the user triggers a checkout/rebase/reset with dirty working tree, a modal appears: "You have 4 uncommitted changes. Stash them before proceeding?" with options: "Stash & Continue", "Discard & Continue", "Cancel". After the operation, offer to pop the stash.
**Value:** Prevents accidental data loss. Most GUIs either silently fail or show a cryptic Git error. This turns it into a guided flow.

#### 39. Large File Warning on Stage
**What:** Warn when staging files that are unusually large or binary.
**How it works:** When staging a file over a threshold (default 5MB), show a warning: "large_model.bin is 47MB. Consider using Git LFS or adding it to .gitignore." Offer buttons: "Stage anyway", "Add to .gitignore", "Track with LFS".
**Value:** Prevents repo bloat before it happens. New developers constantly commit node_modules or build artifacts by accident.

### Smart Defaults & Automation

#### 40. Auto-Fetch on Tab Switch
**What:** Silently fetch the remote when switching to a repo tab, if the last fetch was more than N minutes ago.
**How it works:** Configurable interval (default: 5 minutes). When activating a tab, if the last fetch was older than the interval, run a background fetch. Update the branch indicators and commit graph without interrupting the user. A subtle status bar message confirms "Fetched 2 new commits on origin/main".
**Value:** Repos always show current remote state without manual fetching. Users no longer discover they're behind only when they try to push.

#### 41. Smart Commit Message Suggestions (Local, No AI)
**What:** Suggest commit message prefixes based on the changed files, without any AI/API calls.
**How it works:** Analyze the staged file paths. If all changes are in `docs/` -> suggest "docs: ". If changes touch `test/` or `spec/` -> suggest "test: ". If a `package.json` or `Cargo.toml` changed -> suggest "chore: ". If a single file changed -> pre-fill the filename. Uses conventional commit prefixes. Fully local, instant, no configuration needed.
**Value:** Removes the friction of thinking about commit message structure. Works offline, zero latency, zero privacy concerns. The AI commit message feature (Feature #22) is the advanced version; this is the "just works" baseline.

#### 42. Branch Name from Clipboard
**What:** When creating a branch, detect if the clipboard contains a Jira/Linear/GitHub issue ID and suggest a branch name.
**How it works:** User clicks "Create branch". HydraGit checks the clipboard. If it matches patterns like `PROJ-123`, `#456`, or a URL like `github.com/.../issues/789`, it pre-fills the branch name as `feature/PROJ-123` or `fix/789`. The naming template is customizable per profile.
**Value:** Tiny feature, big time saver. Developers constantly copy issue IDs then manually type branch names. This connects the two actions.

#### 43. Automatic .gitignore Generation
**What:** When initializing a new repo, offer to generate a .gitignore based on detected project type.
**How it works:** During `init` or when opening a repo with no .gitignore, scan the directory for markers (`package.json` -> Node, `Cargo.toml` -> Rust, `*.xcodeproj` -> Xcode, etc.). Offer a one-click ".gitignore for Node + macOS" generation using GitHub's gitignore templates. Multiple selections allowed.
**Value:** Every new repo needs a .gitignore. This eliminates the "google gitignore template, copy, paste" ritual.

### Visualization & Context

#### 44. Commit Heatmap / Activity Timeline
**What:** A visual calendar heatmap showing commit activity over time for the current repo.
**How it works:** Small widget in the sidebar or a dedicated panel. Shows a GitHub-style contribution grid but scoped to the current repo. Color intensity = number of commits per day. Hovering shows commit count and top authors. Clicking a day filters the graph to that day's commits.
**Value:** Gives instant context about project activity patterns. Useful for understanding when work happened, identifying quiet periods, and onboarding onto unfamiliar repos.

#### 45. Branch Relationship Graph
**What:** A simplified view showing how branches relate to each other (parent/child, ahead/behind counts).
**How it works:** A toggleable overlay on the commit graph or a dedicated panel. Shows each branch as a node with arrows indicating merge/fork relationships. Badges show ahead/behind counts relative to main. Stale branches (no commits in 30+ days) are dimmed.
**Value:** In repos with many branches, the commit graph becomes unreadable. This zoomed-out view helps understand the branching structure at a glance.

#### 46. Commit Impact Indicator
**What:** Show the size/scope of each commit inline in the graph.
**How it works:** Next to each commit in the graph, show a small bar or number indicating: files changed, insertions, deletions. Color-coded (green for additions, red for deletions). Large commits (>500 lines) get a visual highlight.
**Value:** Instantly spot the "big" commits in a history without clicking into each one. Helps during code review and when bisecting.

#### 47. Working Tree File Browser
**What:** A file tree view of the entire repo, not just changed files.
**How it works:** A toggleable panel showing the full directory tree. Files with uncommitted changes are highlighted. Right-click any file for: blame, history, open in editor, add to .gitignore. Tracks the current branch -- switching branches updates the tree.
**Value:** Currently HydraGit only shows changed files. A full file tree gives spatial context and enables blame/history on any file, not just dirty ones.

### Multi-Repo & Workflow

#### 48. Cross-Repo Branch Status Dashboard
**What:** An overview showing the state of all open repos across all profiles at a glance.
**How it works:** A dashboard tab (accessible from the "+" new tab area) showing: each open repo, its current branch, ahead/behind status, uncommitted change count, and last fetch time. One row per repo. Click to jump to that tab.
**Value:** Developers working on microservices or monorepo-adjacent setups juggle many repos. This prevents the "forgot to push repo X before deploying" problem. HydraGit's multi-profile tabs make this natural.

#### 49. Repo Quick-Switch (Command Palette)
**What:** A keyboard-driven command palette for switching repos, branches, and running actions.
**How it works:** `Cmd+K` opens a fuzzy-search palette. Type a repo name to switch tabs. Type a branch name to checkout. Type an action name ("push", "fetch", "stash") to execute it. Shows recent actions and frequently used repos first.
**Value:** Power users live on the keyboard. This is the equivalent of VS Code's command palette but for Git operations. No competitor has this.

#### 50. Linked Repos (Mono-repo Awareness)
**What:** Detect and link repos that share a common remote or are submodules of each other.
**How it works:** When opening multiple repos, detect if they share remotes or if one is a submodule of another. Show a "linked" indicator on their tabs. When pushing one, offer to push the other. When one has changes, show a notification on the linked tab.
**Value:** Mono-repo and multi-repo setups are increasingly common. No Git GUI understands the relationship between repos.

### Recovery & Debugging

#### 51. Reflog Browser
**What:** Visual interface for the Git reflog, making it easy to recover lost commits.
**How it works:** Accessible from the sidebar or a menu. Shows the reflog as a timeline: every branch move, reset, rebase, and checkout. Each entry is clickable to see the diff at that point. "Restore" button to create a branch at any reflog entry.
**Value:** The reflog is Git's safety net but it's CLI-only and intimidating. A visual browser makes recovery accessible to everyone. No competitor has a dedicated reflog UI.

#### 52. Undo Last Action
**What:** A single `Cmd+Z` undo for the last Git operation.
**How it works:** HydraGit records each Git operation (commit, checkout, merge, stage, etc.) in an undo stack. `Cmd+Z` reverses the last one: uncommit (soft reset), uncheckout (go back to previous branch), unstage, etc. Shows a toast: "Undid: commit 'fix typo'" with a "Redo" option.
**Value:** Every other app has undo. Git GUIs don't. This single feature would be a massive differentiator. Uses the reflog internally for safety.

#### 53. Operation History Log
**What:** A scrollable log of every Git operation HydraGit has performed, with timestamps and results.
**How it works:** A panel or modal showing: "10:42 -- Fetched origin (2 new commits)", "10:38 -- Committed 'update README' (abc1234)", "10:35 -- Staged 3 files". Each entry expandable to show the exact Git command that ran. Filterable by operation type.
**Value:** When something goes wrong, users need to understand what happened. This is the "flight recorder" for Git operations. SourceGit has basic command logging; this is the user-friendly version.
