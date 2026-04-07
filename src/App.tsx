import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import {
  startTransition,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";
import { ConflictPanel } from "./components/ConflictPanel";
import { CommandBar } from "./components/CommandBar";
import { MergeResolverModal } from "./components/MergeResolverModal";
import { NewTabHub } from "./components/NewTabHub";
import { RepoTabBar } from "./components/RepoTabBar";
import { RepoSidebar } from "./components/RepoSidebar";
import { SettingsModal } from "./components/SettingsModal";
import type {
  AppPreferences,
  ConflictFile,
  GitKrakenImportPreview,
  GitKrakenImportResult,
  GitKrakenImportSelection,
  IntegrationInput,
  IntegrationProvider,
  PersistedState,
  Profile,
  ProfileInput,
  ProfileSshInput,
  RepoSnapshot,
  RepoTab,
  GitHost,
} from "./types";

const hostLabels: Record<GitHost, string> = {
  GitHub: "GitHub",
  GitLab: "GitLab",
  SelfHostedGitLab: "Self-hosted GitLab",
  GenericGit: "Generic Git",
};

const defaultProfileForm: ProfileInput = {
  name: "",
  host: "GitHub",
  host_domain: "",
  author_name: "",
  author_email: "",
  ssh_command: "",
};

const emptyState: PersistedState = {
  next_id: 1,
  active_profile_id: null,
  profiles: [],
  recent_repos: [],
  preferences: {
    auto_fetch_interval_minutes: 0,
    auto_prune: true,
    default_branch_name: "main",
    graph_commit_limit: 250,
    lazy_load_graph: true,
    remember_tabs: true,
  },
};

const statusFallback = "HydraGit ready";

function App() {
  const [state, setState] = useState<PersistedState>(emptyState);
  const [repoSnapshots, setRepoSnapshots] = useState<Record<string, RepoSnapshot>>({});
  const [commitMessage, setCommitMessage] = useState<Record<string, string>>({});
  const [commitDescription, setCommitDescription] = useState<Record<string, string>>({});
  const [branchDrafts, setBranchDrafts] = useState<Record<string, string>>({});
  const [commitSearch, setCommitSearch] = useState("");
  const [status, setStatus] = useState(statusFallback);
  const [loadingSnapshot, setLoadingSnapshot] = useState<string | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showCloneModal, setShowCloneModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [profileForm, setProfileForm] = useState<ProfileInput>(defaultProfileForm);
  const [cloneUrl, setCloneUrl] = useState("");
  const [cloneParent, setCloneParent] = useState("");
  const [cloneFolderName, setCloneFolderName] = useState("");
  const [createParent, setCreateParent] = useState("");
  const [createFolderName, setCreateFolderName] = useState("");
  const [newTabSearch, setNewTabSearch] = useState("");
  const [sidebarFilter, setSidebarFilter] = useState("");
  const [activeConflict, setActiveConflict] = useState<ConflictFile | null>(null);
  const [loadingConflictPath, setLoadingConflictPath] = useState<string | null>(null);
  const [showNewTabHub, setShowNewTabHub] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [gitKrakenPreview, setGitKrakenPreview] = useState<GitKrakenImportPreview | null>(null);
  const [loadingGitKrakenPreview, setLoadingGitKrakenPreview] = useState(false);
  const [applyingGitKrakenImport, setApplyingGitKrakenImport] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [savingProfiles, setSavingProfiles] = useState(false);
  const [savingSsh, setSavingSsh] = useState(false);
  const [savingIntegrations, setSavingIntegrations] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);

  const deferredCommitSearch = useDeferredValue(commitSearch.trim().toLowerCase());

  useEffect(() => {
    void loadState();
  }, []);

  const activeProfile = useMemo(() => {
    return state.profiles.find((profile) => profile.id === state.active_profile_id) ?? null;
  }, [state]);

  const activeTab = useMemo(() => {
    return (
      activeProfile?.tabs.find((tab) => tab.id === activeProfile.active_tab_id) ?? null
    );
  }, [activeProfile]);

  const activeSnapshot = activeTab ? repoSnapshots[activeTab.id] : undefined;
  const isNewTabActive = showNewTabHub || activeTab == null;

  const filteredHistory = useMemo(() => {
    const history = activeSnapshot?.history ?? [];
    if (!deferredCommitSearch) {
      return history;
    }
    return history.filter((entry) => {
      const haystack = `${entry.hash} ${entry.subject} ${entry.author} ${entry.decorations}`.toLowerCase();
      return haystack.includes(deferredCommitSearch);
    });
  }, [activeSnapshot, deferredCommitSearch]);

  const resolvedConflictContent = useMemo(() => {
    if (!activeConflict) {
      return "";
    }

    return activeConflict.chunks
      .map((chunk) => {
        if (chunk.kind === "context") {
          return chunk.text;
        }
        return chunk.result;
      })
      .join("");
  }, [activeConflict]);

  async function loadState() {
    try {
      const nextState = await invoke<PersistedState>("get_state");
      startTransition(() => {
        setState(nextState);
        setShowNewTabHub(shouldOpenNewTabHub(nextState, nextState.active_profile_id));
      });
    } catch (error) {
      setStatus(renderError("Unable to load app state", error));
    }
  }

  async function ensureSnapshot(tab: RepoTab | null, profile: Profile | null) {
    if (!tab || !profile || repoSnapshots[tab.id]) {
      return;
    }
    await refreshSnapshot(profile, tab);
  }

  useEffect(() => {
    void ensureSnapshot(activeTab, activeProfile);
  }, [activeTab, activeProfile]);

  async function refreshSnapshot(profile: Profile, tab: RepoTab) {
    try {
      setLoadingSnapshot(tab.id);
      const snapshot = await invoke<RepoSnapshot>("load_repo_snapshot", {
        profileId: profile.id,
        repoPath: tab.path,
      });
      startTransition(() => {
        setRepoSnapshots((current) => ({
          ...current,
          [tab.id]: snapshot,
        }));
      });
      setStatus(`Refreshed ${tab.name}`);
    } catch (error) {
      setStatus(renderError(`Failed to refresh ${tab.name}`, error));
    } finally {
      setLoadingSnapshot((current) => (current === tab.id ? null : current));
    }
  }

  async function mutateState(command: string, payload: Record<string, unknown>, nextStatus: string) {
    try {
      const nextState = await invoke<PersistedState>(command, payload);
      startTransition(() => {
        setState(nextState);
      });
      setStatus(nextStatus);
      return nextState;
    } catch (error) {
      setStatus(renderError("Operation failed", error));
      return null;
    }
  }

  async function createProfile(input: ProfileInput) {
    if (!input.name.trim()) {
      setStatus("Profile name is required");
      return;
    }
    try {
      setSavingProfiles(true);
      const nextState = await invoke<PersistedState>("create_profile", { input });
      startTransition(() => {
        setState(nextState);
      });
      setStatus(`Created profile ${input.name}`);
      setProfileForm(defaultProfileForm);
      setShowProfileModal(false);
      setShowNewTabHub(true);
    } catch (error) {
      setStatus(renderError("Failed to create profile", error));
    } finally {
      setSavingProfiles(false);
    }
  }

  async function selectProfile(profileId: string) {
    const nextState = await mutateState("select_profile", { profileId }, "Switched profile");
    if (nextState) {
      setShowNewTabHub(shouldOpenNewTabHub(nextState, profileId));
    }
  }

  async function updateProfile(profileId: string, input: ProfileInput) {
    if (!input.name.trim()) {
      setStatus("Profile name is required");
      return;
    }

    try {
      setSavingProfiles(true);
      const nextState = await invoke<PersistedState>("update_profile", {
        input: { profileId, ...input },
      });
      startTransition(() => {
        setState(nextState);
      });
      setStatus(`Updated profile ${input.name}`);
    } catch (error) {
      setStatus(renderError("Failed to update profile", error));
    } finally {
      setSavingProfiles(false);
    }
  }

  async function deleteProfile(profileId: string) {
    const profile = state.profiles.find((item) => item.id === profileId) ?? null;
    if (!profile) {
      return;
    }

    try {
      setSavingProfiles(true);
      const nextState = await invoke<PersistedState>("delete_profile", { profileId });
      const removedTabIds = new Set(profile.tabs.map((tab) => tab.id));
      startTransition(() => {
        setState(nextState);
        setRepoSnapshots((current) => {
          const next = { ...current };
          for (const tabId of removedTabIds) {
            delete next[tabId];
          }
          return next;
        });
        setShowNewTabHub(shouldOpenNewTabHub(nextState, nextState.active_profile_id));
      });
      setStatus(`Deleted profile ${profile.name}`);
    } catch (error) {
      setStatus(renderError("Failed to delete profile", error));
    } finally {
      setSavingProfiles(false);
    }
  }

  async function saveProfileSsh(profileId: string, input: ProfileSshInput) {
    try {
      setSavingSsh(true);
      const nextState = await invoke<PersistedState>("update_profile_ssh", {
        input: { profileId, ...input },
      });
      startTransition(() => {
        setState(nextState);
      });
      setStatus("Updated SSH settings");
    } catch (error) {
      setStatus(renderError("Failed to update SSH settings", error));
    } finally {
      setSavingSsh(false);
    }
  }

  async function generateProfileSshKey(profileId: string) {
    try {
      setSavingSsh(true);
      const nextState = await invoke<PersistedState>("generate_profile_ssh_key", { profileId });
      startTransition(() => {
        setState(nextState);
      });
      setStatus("Generated a new SSH keypair for the active profile");
    } catch (error) {
      setStatus(renderError("Failed to generate SSH keypair", error));
    } finally {
      setSavingSsh(false);
    }
  }

  async function updateIntegration(profileId: string, input: IntegrationInput) {
    try {
      setSavingIntegrations(true);
      const nextState = await invoke<PersistedState>("update_integration", {
        input: { profileId, ...input },
      });
      startTransition(() => {
        setState(nextState);
      });
      setStatus(`Updated ${input.provider} integration`);
    } catch (error) {
      setStatus(renderError("Failed to update integration", error));
    } finally {
      setSavingIntegrations(false);
    }
  }

  async function disconnectIntegration(profileId: string, provider: IntegrationProvider) {
    try {
      setSavingIntegrations(true);
      const nextState = await invoke<PersistedState>("disconnect_integration", {
        input: { profileId, provider },
      });
      startTransition(() => {
        setState(nextState);
      });
      setStatus(`Disconnected ${provider} integration`);
    } catch (error) {
      setStatus(renderError("Failed to disconnect integration", error));
    } finally {
      setSavingIntegrations(false);
    }
  }

  async function openRepository() {
    const profile = activeProfile;
    if (!profile) {
      setStatus("Create a profile before opening a repository");
      return;
    }

    const selected = await open({ directory: true, multiple: false });
    if (!selected || Array.isArray(selected)) {
      return;
    }

    await openRepoPath(selected, "Opened repository");
  }

  async function cloneRepository() {
    const profile = activeProfile;
    if (!profile) {
      setStatus("Create a profile before cloning a repository");
      return;
    }
    if (!cloneUrl.trim() || !cloneParent.trim() || !cloneFolderName.trim()) {
      setStatus("Clone URL, destination folder, and repo folder name are required");
      return;
    }

    const nextState = await mutateState(
      "clone_repo",
      {
        profileId: profile.id,
        url: cloneUrl.trim(),
        destinationParent: cloneParent.trim(),
        folderName: cloneFolderName.trim(),
      },
      `Cloned ${cloneFolderName.trim()}`,
    );

    if (nextState) {
      setShowCloneModal(false);
      setCloneUrl("");
      setCloneParent("");
      setCloneFolderName("");
      setShowNewTabHub(false);
      const nextProfile = nextState.profiles.find((item) => item.id === profile.id) ?? null;
      const nextTab =
        nextProfile?.tabs.find((tab) => tab.id === nextProfile.active_tab_id) ?? null;
      if (nextProfile && nextTab) {
        await refreshSnapshot(nextProfile, nextTab);
      }
    }
  }

  async function chooseCloneParent() {
    const selected = await open({ directory: true, multiple: false });
    if (!selected || Array.isArray(selected)) {
      return;
    }
    setCloneParent(selected);
  }

  async function chooseCreateParent() {
    const selected = await open({ directory: true, multiple: false });
    if (!selected || Array.isArray(selected)) {
      return;
    }
    setCreateParent(selected);
  }

  async function openRepoPath(repoPath: string, successLabel: string) {
    const profile = activeProfile;
    if (!profile) {
      setStatus("Create a profile before opening a repository");
      return;
    }

    const nextState = await mutateState(
      "open_repo",
      { profileId: profile.id, repoPath },
      successLabel,
    );

    if (nextState) {
      setShowNewTabHub(false);
      const nextProfile = nextState.profiles.find((item) => item.id === profile.id) ?? null;
      const nextTab =
        nextProfile?.tabs.find((tab) => tab.id === nextProfile.active_tab_id) ?? null;
      if (nextProfile && nextTab) {
        await refreshSnapshot(nextProfile, nextTab);
      }
    }
  }

  async function loadGitKrakenPreview() {
    try {
      setLoadingGitKrakenPreview(true);
      const preview = await invoke<GitKrakenImportPreview>("preview_gitkraken_import");
      setGitKrakenPreview(preview);
      setStatus(
        `Prepared GitKraken import preview with ${preview.profiles.length} workspaces`,
      );
    } catch (error) {
      setStatus(renderError("GitKraken preview failed", error));
    } finally {
      setLoadingGitKrakenPreview(false);
    }
  }

  async function applyGitKrakenImport(profiles: GitKrakenImportSelection[]) {
    try {
      setApplyingGitKrakenImport(true);
      const result = await invoke<GitKrakenImportResult>("apply_gitkraken_import", {
        input: { profiles },
      });
      startTransition(() => {
        setState(result.state);
        setShowNewTabHub(shouldOpenNewTabHub(result.state, result.state.active_profile_id));
      });

      const importedProfile =
        result.state.profiles.find((profile) => profile.id === result.state.active_profile_id) ??
        null;
      const importedTab =
        importedProfile?.tabs.find((tab) => tab.id === importedProfile.active_tab_id) ?? null;
      if (importedProfile && importedTab) {
        await ensureSnapshot(importedTab, importedProfile);
      }

      setShowSettingsModal(false);
      const skippedLabel =
        result.skipped_paths.length > 0 ? `, ${result.skipped_paths.length} skipped` : "";
      setStatus(
        `Imported ${result.imported_profiles} workspaces and ${result.imported_tabs} repositories from GitKraken${skippedLabel}`,
      );
    } catch (error) {
      setStatus(renderError("GitKraken import failed", error));
    } finally {
      setApplyingGitKrakenImport(false);
    }
  }

  async function savePreferences(preferences: AppPreferences) {
    try {
      setSavingPreferences(true);
      const nextState = await invoke<PersistedState>("update_preferences", {
        input: preferences,
      });
      startTransition(() => {
        setState(nextState);
      });
      setStatus("Updated user preferences");
    } catch (error) {
      setStatus(renderError("Failed to update preferences", error));
    } finally {
      setSavingPreferences(false);
    }
  }

  async function createRepository() {
    const profile = activeProfile;
    if (!profile) {
      setStatus("Create a profile before creating a repository");
      return;
    }
    if (!createParent.trim() || !createFolderName.trim()) {
      setStatus("Choose a destination folder and repository name");
      return;
    }

    const nextState = await mutateState(
      "init_repo",
      {
        profileId: profile.id,
        destinationParent: createParent.trim(),
        folderName: createFolderName.trim(),
      },
      `Created ${createFolderName.trim()}`,
    );

    if (nextState) {
      setShowCreateModal(false);
      setCreateParent("");
      setCreateFolderName("");
      setShowNewTabHub(false);
      const nextProfile = nextState.profiles.find((item) => item.id === profile.id) ?? null;
      const nextTab =
        nextProfile?.tabs.find((tab) => tab.id === nextProfile.active_tab_id) ?? null;
      if (nextProfile && nextTab) {
        await refreshSnapshot(nextProfile, nextTab);
      }
    }
  }

  async function selectTab(tabId: string) {
    const profile = activeProfile;
    if (!profile) {
      return;
    }
    const nextState = await mutateState("select_tab", { profileId: profile.id, tabId }, "Switched repository");
    const nextProfile = nextState?.profiles.find((item) => item.id === profile.id) ?? null;
    const nextTab = nextProfile?.tabs.find((tab) => tab.id === tabId) ?? null;
    if (nextProfile && nextTab) {
      setShowNewTabHub(false);
      await ensureSnapshot(nextTab, nextProfile);
    }
  }

  async function closeTab(tabId: string) {
    const profile = activeProfile;
    if (!profile) {
      return;
    }
    startTransition(() => {
      setRepoSnapshots((current) => {
        const next = { ...current };
        delete next[tabId];
        return next;
      });
    });
    const nextState = await mutateState("close_tab", { profileId: profile.id, tabId }, "Closed repository tab");
    const nextProfile = nextState?.profiles.find((item) => item.id === profile.id) ?? null;
    if (!nextProfile?.active_tab_id) {
      setShowNewTabHub(true);
    }
  }

  async function runRepoMutation(
    command: string,
    payload: Record<string, unknown>,
    successLabel: string,
  ) {
    const profile = activeProfile;
    const tab = activeTab;
    if (!profile || !tab) {
      return;
    }

    try {
      const snapshot = await invoke<RepoSnapshot>(command, {
        profileId: profile.id,
        repoPath: tab.path,
        ...payload,
      });
      startTransition(() => {
        setRepoSnapshots((current) => ({
          ...current,
          [tab.id]: snapshot,
        }));
      });
      setStatus(successLabel);
    } catch (error) {
      setStatus(renderError("Git operation failed", error));
    }
  }

  async function commitChanges() {
    const tab = activeTab;
    if (!tab) {
      return;
    }
    const summary = (commitMessage[tab.id] ?? "").trim();
    const description = (commitDescription[tab.id] ?? "").trim();
    if (!summary) {
      setStatus("Commit summary is required");
      return;
    }
    await runRepoMutation("commit_changes", { summary, description }, "Committed staged changes");
    startTransition(() => {
      setCommitMessage((current) => ({ ...current, [tab.id]: "" }));
      setCommitDescription((current) => ({ ...current, [tab.id]: "" }));
    });
  }

  async function createBranch() {
    const tab = activeTab;
    if (!tab) {
      return;
    }
    const branchName = (branchDrafts[tab.id] ?? "").trim();
    if (!branchName) {
      setStatus("Branch name is required");
      return;
    }
    await runRepoMutation("create_branch", { branchName }, `Created branch ${branchName}`);
    startTransition(() => {
      setBranchDrafts((current) => ({ ...current, [tab.id]: "" }));
    });
  }

  async function refreshActiveTab() {
    if (activeProfile && activeTab) {
      await refreshSnapshot(activeProfile, activeTab);
    }
  }

  async function openConflictResolver(filePath: string) {
    const profile = activeProfile;
    const tab = activeTab;
    if (!profile || !tab) {
      return;
    }

    try {
      setLoadingConflictPath(filePath);
      const conflict = await invoke<ConflictFile>("load_conflict_file", {
        profileId: profile.id,
        repoPath: tab.path,
        filePath,
      });
      setActiveConflict(conflict);
      setStatus(`Opened merge resolver for ${filePath}`);
    } catch (error) {
      setStatus(renderError(`Failed to load conflict ${filePath}`, error));
    } finally {
      setLoadingConflictPath((current) => (current === filePath ? null : current));
    }
  }

  function applyConflictChoice(index: number, mode: "ours" | "theirs" | "both") {
    setActiveConflict((current) => {
      if (!current) {
        return current;
      }

      return {
        ...current,
        chunks: current.chunks.map((chunk, chunkIndex) => {
          if (chunk.kind !== "conflict" || chunkIndex !== index) {
            return chunk;
          }

          return {
            ...chunk,
            result:
              mode === "ours"
                ? chunk.ours
                : mode === "theirs"
                  ? chunk.theirs
                  : `${chunk.ours}${chunk.theirs}`,
          };
        }),
      };
    });
  }

  function updateConflictResult(index: number, nextValue: string) {
    setActiveConflict((current) => {
      if (!current) {
        return current;
      }

      return {
        ...current,
        chunks: current.chunks.map((chunk, chunkIndex) => {
          if (chunk.kind !== "conflict" || chunkIndex !== index) {
            return chunk;
          }

          return {
            ...chunk,
            result: nextValue,
          };
        }),
      };
    });
  }

  async function saveConflictResolution(stageAfter: boolean) {
    const profile = activeProfile;
    const tab = activeTab;
    const conflict = activeConflict;
    if (!profile || !tab || !conflict) {
      return;
    }

    try {
      const snapshot = await invoke<RepoSnapshot>("save_conflict_resolution", {
        profileId: profile.id,
        repoPath: tab.path,
        filePath: conflict.path,
        resolvedContent: resolvedConflictContent,
        stageAfter,
      });
      startTransition(() => {
        setRepoSnapshots((current) => ({
          ...current,
          [tab.id]: snapshot,
        }));
      });
      setStatus(
        stageAfter
          ? `Resolved and staged ${conflict.path}`
          : `Saved draft resolution for ${conflict.path}`,
      );
      if (stageAfter) {
        setActiveConflict(null);
      }
    } catch (error) {
      setStatus(renderError(`Failed to save conflict ${conflict.path}`, error));
    }
  }

  async function resolveConflictSide(filePath: string, side: "ours" | "theirs") {
    const label =
      side === "ours"
        ? `Accepted current branch for ${filePath}`
        : `Accepted incoming branch for ${filePath}`;
    await runRepoMutation("resolve_conflict_side", { filePath, side }, label);
  }

  return (
    <div className="shell">
      <div className="shellGlow shellGlowLeft" />
      <div className="shellGlow shellGlowRight" />
      <header className="topChrome">
        <div className="topChromeSpacer" />
        <div className="topChromeActions">
          <button
            className="chromeIconButton"
            onClick={() => setShowSettingsModal(true)}
            title="Settings"
            aria-label="Open settings"
          >
            ⚙
          </button>
          <div className="profilePicker">
            <span className="profilePickerLabel">Profile</span>
            <select
              value={state.active_profile_id ?? ""}
              onChange={(event) => {
                if (!event.target.value) {
                  return;
                }
                void selectProfile(event.target.value);
              }}
              disabled={state.profiles.length === 0}
            >
              {state.profiles.length === 0 ? (
                <option value="">No profiles</option>
              ) : null}
              {state.profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.name} · {hostLabels[profile.host]}
                </option>
              ))}
            </select>
          </div>
          <button className="secondaryButton compactActionButton" onClick={() => setShowProfileModal(true)}>
            New Profile
          </button>
        </div>
      </header>

      <RepoTabBar
        tabs={activeProfile?.tabs ?? []}
        activeTabId={activeProfile?.active_tab_id ?? null}
        newTabActive={isNewTabActive}
        onSelectTab={(tabId) => {
          void selectTab(tabId);
        }}
        onCloseTab={(tabId) => {
          void closeTab(tabId);
        }}
        onOpenNewTab={() => setShowNewTabHub(true)}
      />

      {!isNewTabActive ? (
        activeTab ? (
          <CommandBar
            activeTab={activeTab}
            activeSnapshot={activeSnapshot}
            branchDraft={branchDrafts[activeTab.id] ?? ""}
            commitSearch={commitSearch}
            onBranchDraftChange={(value) => {
              startTransition(() => {
                setBranchDrafts((current) => ({ ...current, [activeTab.id]: value }));
              });
            }}
            onCommitSearchChange={setCommitSearch}
            onRefresh={() => {
              void refreshActiveTab();
            }}
            onFetch={() => {
              void runRepoMutation("fetch_repo", {}, "Fetched remotes");
            }}
            onPush={() => {
              void runRepoMutation("push_repo", {}, "Pushed branch");
            }}
            onStageAll={() => {
              void runRepoMutation("stage_all_changes", {}, "Staged all changes");
            }}
            onCreateBranch={() => {
              void createBranch();
            }}
          />
        ) : null
      ) : null}

      {isNewTabActive ? (
        <NewTabHub
          profile={activeProfile}
          recentRepos={state.recent_repos}
          search={newTabSearch}
          onSearchChange={setNewTabSearch}
          onOpenRepo={() => {
            void openRepository();
          }}
          onCloneRepo={() => setShowCloneModal(true)}
          onCreateRepo={() => setShowCreateModal(true)}
          onOpenRecent={(repoPath) => {
            void openRepoPath(repoPath, "Opened recent repository");
          }}
        />
      ) : (
      <main className="workspace">
        <aside className="sidebar leftPane">
          <RepoSidebar
            activeTab={activeTab}
            activeSnapshot={activeSnapshot}
            filter={sidebarFilter}
            onFilterChange={setSidebarFilter}
            onCheckoutBranch={(branchName) => {
              void runRepoMutation(
                "checkout_branch",
                { branchName },
                `Checked out ${branchName}`,
              );
            }}
          />
        </aside>

        <section className="centerPane">
          <div className="panelHeader">
            <h2>Commit Graph</h2>
            <div className="headerTools">
              <span>{filteredHistory.length} visible</span>
            </div>
          </div>

          <div className="historyTableHeader">
            <span>Graph</span>
            <span>Commit</span>
            <span>Author</span>
            <span>Date</span>
          </div>

          <div className="historyTable">
            {activeTab == null ? (
              <div className="heroState">
                <div className="heroOrb" />
                <div>
                  <h1>HydraGit desktop</h1>
                  <p>
                    Native Rust backend, modern web UI, profile-scoped workspaces, and a Git-first
                    three-pane flow built for daily repository work.
                  </p>
                </div>
              </div>
            ) : loadingSnapshot === activeTab.id ? (
              <div className="emptyPanel">
                <h3>Refreshing repository</h3>
                <p>Loading history, branches, and working tree state.</p>
              </div>
            ) : (
              filteredHistory.map((entry) => (
                <article key={`${entry.hash}-${entry.subject}`} className="historyRow">
                  <code className="graphLane">{entry.graph || "*"}</code>
                  <div className="historyCommit">
                    <strong>
                      {entry.hash} {entry.subject}
                    </strong>
                    {entry.decorations ? <span>{entry.decorations}</span> : null}
                  </div>
                  <span>{entry.author}</span>
                  <span>{entry.date}</span>
                </article>
              ))
            )}
          </div>
        </section>

        <aside className="sidebar rightPane">
          <div className="panelHeader">
            <h2>Changes</h2>
            <span>
              {(activeSnapshot?.conflicted.length ?? 0) +
                (activeSnapshot?.unstaged.length ?? 0) +
                (activeSnapshot?.staged.length ?? 0)}{" "}
              files
            </span>
          </div>

          <ConflictPanel
            conflicted={activeSnapshot?.conflicted ?? []}
            loadingConflictPath={loadingConflictPath}
            onResolveSide={(filePath, side) => {
              void resolveConflictSide(filePath, side);
            }}
            onMerge={(filePath) => {
              void openConflictResolver(filePath);
            }}
          />

          <div className="panelSection">
            <div className="sectionTitle">Unstaged</div>
            <div className="changeList">
              {(activeSnapshot?.unstaged ?? []).map((change) => (
                <div key={`unstaged-${change.path}`} className="changeRow">
                  <div>
                    <strong>{change.path}</strong>
                    <span>{change.status}</span>
                  </div>
                  <button
                    className="secondaryButton"
                    onClick={() => void runRepoMutation("stage_file_change", { filePath: change.path }, `Staged ${change.path}`)}
                  >
                    Stage
                  </button>
                </div>
              ))}
              {(activeSnapshot?.unstaged.length ?? 0) === 0 ? (
                <div className="emptyList">No unstaged changes</div>
              ) : null}
            </div>
          </div>

          <div className="panelSection">
            <div className="sectionTitle">Staged</div>
            <div className="changeList">
              {(activeSnapshot?.staged ?? []).map((change) => (
                <div key={`staged-${change.path}`} className="changeRow">
                  <div>
                    <strong>{change.path}</strong>
                    <span>{change.status}</span>
                  </div>
                  <button
                    className="secondaryButton"
                    onClick={() => void runRepoMutation("unstage_file_change", { filePath: change.path }, `Unstaged ${change.path}`)}
                  >
                    Unstage
                  </button>
                </div>
              ))}
              {(activeSnapshot?.staged.length ?? 0) === 0 ? (
                <div className="emptyList">No staged changes</div>
              ) : null}
            </div>
          </div>

          <div className="panelSection">
            <div className="sectionTitle">Commit</div>
            <input
              value={activeTab ? commitMessage[activeTab.id] ?? "" : ""}
              onChange={(event) => {
                const tab = activeTab;
                if (!tab) {
                  return;
                }
                const value = event.target.value;
                startTransition(() => {
                  setCommitMessage((current) => ({ ...current, [tab.id]: value }));
                });
              }}
              placeholder="Commit summary"
            />
            <textarea
              value={activeTab ? commitDescription[activeTab.id] ?? "" : ""}
              onChange={(event) => {
                const tab = activeTab;
                if (!tab) {
                  return;
                }
                const value = event.target.value;
                startTransition(() => {
                  setCommitDescription((current) => ({ ...current, [tab.id]: value }));
                });
              }}
              placeholder="Description"
              rows={5}
            />
            <button
              className="primaryButton commitButton"
              disabled={!activeTab || !activeSnapshot || activeSnapshot.staged.length === 0}
              onClick={() => void commitChanges()}
            >
              Commit Staged Changes
            </button>
          </div>
        </aside>
      </main>
      )}

      <footer className="statusBar">{status}</footer>

      {showSettingsModal ? (
        <SettingsModal
          preferences={state.preferences}
          profiles={state.profiles}
          activeProfile={activeProfile}
          savingPreferences={savingPreferences}
          savingProfiles={savingProfiles}
          savingSsh={savingSsh}
          savingIntegrations={savingIntegrations}
          loadingPreview={loadingGitKrakenPreview}
          applyingImport={applyingGitKrakenImport}
          preview={gitKrakenPreview}
          onClose={() => setShowSettingsModal(false)}
          onSavePreferences={(preferences) => {
            void savePreferences(preferences);
          }}
          onCreateProfile={(input) => {
            void createProfile(input);
          }}
          onUpdateProfile={(profileId, input) => {
            void updateProfile(profileId, input);
          }}
          onDeleteProfile={(profileId) => {
            void deleteProfile(profileId);
          }}
          onSelectProfile={(profileId) => {
            void selectProfile(profileId);
          }}
          onSaveProfileSsh={(profileId, input) => {
            void saveProfileSsh(profileId, input);
          }}
          onGenerateProfileSshKey={(profileId) => {
            void generateProfileSshKey(profileId);
          }}
          onUpdateIntegration={(profileId, input) => {
            void updateIntegration(profileId, input);
          }}
          onDisconnectIntegration={(profileId, provider) => {
            void disconnectIntegration(profileId, provider);
          }}
          onLoadPreview={() => {
            void loadGitKrakenPreview();
          }}
          onApplyImport={(profiles) => {
            void applyGitKrakenImport(profiles);
          }}
        />
      ) : null}

      {showProfileModal ? (
        <div className="modalBackdrop" onClick={() => setShowProfileModal(false)}>
          <div className="modalCard" onClick={(event) => event.stopPropagation()}>
            <h3>Create profile</h3>
            <p>Profiles isolate Git identity, SSH behavior, and their own repository tab sessions.</p>
            <div className="fieldGrid">
              <label>
                <span>Profile name</span>
                <input
                  value={profileForm.name}
                  onChange={(event) =>
                    setProfileForm((current) => ({ ...current, name: event.target.value }))
                  }
                />
              </label>
              <label>
                <span>Provider</span>
                <select
                  value={profileForm.host}
                  onChange={(event) =>
                    setProfileForm((current) => ({
                      ...current,
                      host: event.target.value as GitHost,
                    }))
                  }
                >
                  {Object.entries(hostLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {(profileForm.host === "SelfHostedGitLab" || profileForm.host === "GenericGit") ? (
                <label className="fieldSpan">
                  <span>Host domain</span>
                  <input
                    value={profileForm.host_domain}
                    onChange={(event) =>
                      setProfileForm((current) => ({
                        ...current,
                        host_domain: event.target.value,
                      }))
                    }
                  />
                </label>
              ) : null}
              <label>
                <span>Author name</span>
                <input
                  value={profileForm.author_name}
                  onChange={(event) =>
                    setProfileForm((current) => ({
                      ...current,
                      author_name: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                <span>Author email</span>
                <input
                  value={profileForm.author_email}
                  onChange={(event) =>
                    setProfileForm((current) => ({
                      ...current,
                      author_email: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="fieldSpan">
                <span>SSH command override</span>
                <input
                  value={profileForm.ssh_command}
                  onChange={(event) =>
                    setProfileForm((current) => ({
                      ...current,
                      ssh_command: event.target.value,
                    }))
                  }
                  placeholder="ssh -i ~/.ssh/work_ed25519"
                />
              </label>
            </div>
            <div className="modalActions">
              <button className="secondaryButton" onClick={() => setShowProfileModal(false)}>
                Cancel
              </button>
              <button className="primaryButton" disabled={savingProfiles} onClick={() => void createProfile(profileForm)}>
                Create Profile
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showCloneModal ? (
        <div className="modalBackdrop" onClick={() => setShowCloneModal(false)}>
          <div className="modalCard" onClick={(event) => event.stopPropagation()}>
            <h3>Clone repository</h3>
            <p>Clone directly into the active profile and open the new repo as a tab.</p>
            <div className="fieldGrid">
              <label className="fieldSpan">
                <span>Remote URL</span>
                <input
                  value={cloneUrl}
                  onChange={(event) => {
                    const nextUrl = event.target.value;
                    setCloneUrl(nextUrl);
                    if (!cloneFolderName.trim()) {
                      setCloneFolderName(suggestRepoName(nextUrl));
                    }
                  }}
                  placeholder="git@github.com:org/repo.git"
                />
              </label>
              <label className="fieldSpan">
                <span>Destination parent folder</span>
                <div className="inlineField">
                  <input value={cloneParent} onChange={(event) => setCloneParent(event.target.value)} />
                  <button className="secondaryButton" onClick={() => void chooseCloneParent()}>
                    Choose
                  </button>
                </div>
              </label>
              <label className="fieldSpan">
                <span>Repository folder name</span>
                <input
                  value={cloneFolderName}
                  onChange={(event) => setCloneFolderName(event.target.value)}
                />
              </label>
            </div>
            <div className="modalActions">
              <button className="secondaryButton" onClick={() => setShowCloneModal(false)}>
                Cancel
              </button>
              <button className="primaryButton" onClick={() => void cloneRepository()}>
                Clone Into Profile
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showCreateModal ? (
        <div className="modalBackdrop" onClick={() => setShowCreateModal(false)}>
          <div className="modalCard" onClick={(event) => event.stopPropagation()}>
            <h3>Create repository</h3>
            <p>Create a fresh Git repository and open it as a new tab in the active profile.</p>
            <div className="fieldGrid">
              <label className="fieldSpan">
                <span>Destination parent folder</span>
                <div className="inlineField">
                  <input value={createParent} onChange={(event) => setCreateParent(event.target.value)} />
                  <button className="secondaryButton" onClick={() => void chooseCreateParent()}>
                    Choose
                  </button>
                </div>
              </label>
              <label className="fieldSpan">
                <span>Repository folder name</span>
                <input
                  value={createFolderName}
                  onChange={(event) => setCreateFolderName(event.target.value)}
                  placeholder="my-new-repo"
                />
              </label>
            </div>
            <div className="modalActions">
              <button className="secondaryButton" onClick={() => setShowCreateModal(false)}>
                Cancel
              </button>
              <button className="primaryButton" onClick={() => void createRepository()}>
                Create Repository
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {activeConflict ? (
        <MergeResolverModal
          conflict={activeConflict}
          onClose={() => setActiveConflict(null)}
          onSaveDraft={() => {
            void saveConflictResolution(false);
          }}
          onMarkResolved={() => {
            void saveConflictResolution(true);
          }}
          onApplyChoice={applyConflictChoice}
          onUpdateResult={updateConflictResult}
        />
      ) : null}

      {showAboutModal ? (
        <div className="modalBackdrop" onClick={() => setShowAboutModal(false)}>
          <div className="aboutCard" onClick={(event) => event.stopPropagation()}>
            <button className="aboutClose" onClick={() => setShowAboutModal(false)}>
              <svg viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12" /></svg>
            </button>
            <div className="aboutLogoWrap">
              <div className="aboutLogoGlow" />
              <img src="/logo.png" alt="HydraGit" className="aboutLogo" />
            </div>
            <h2 className="aboutTitle">HydraGit</h2>
            <p className="aboutTagline">Multi-profile native Git workstation</p>
            <div className="aboutVersion">v0.1.0</div>
            <div className="aboutDivider" />
            <div className="aboutMeta">
              <div className="aboutMetaRow">
                <span className="aboutMetaLabel">Author</span>
                <span className="aboutMetaValue">Victor Xirau Guardans</span>
              </div>
              <div className="aboutMetaRow">
                <span className="aboutMetaLabel">Organization</span>
                <span className="aboutMetaValue">Project K</span>
              </div>
              <div className="aboutMetaRow">
                <span className="aboutMetaLabel">Built with</span>
                <span className="aboutMetaValue">Tauri + React + Rust</span>
              </div>
              <div className="aboutMetaRow">
                <span className="aboutMetaLabel">License</span>
                <span className="aboutMetaValue">Proprietary</span>
              </div>
            </div>
            <div className="aboutFooter">
              <span>&copy; {new Date().getFullYear()} Project K. All rights reserved.</span>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function renderError(label: string, error: unknown) {
  if (error instanceof Error) {
    return `${label}: ${error.message}`;
  }
  return `${label}: ${String(error)}`;
}

function suggestRepoName(url: string) {
  const trimmed = url.trim().replace(/\/$/, "");
  const tail = trimmed.split(/[/:]/).pop() ?? "repository";
  return tail.replace(/\.git$/, "");
}

function shouldOpenNewTabHub(state: PersistedState, profileId: string | null) {
  if (!profileId) {
    return true;
  }

  const profile = state.profiles.find((item) => item.id === profileId);
  return !profile?.active_tab_id;
}

export default App;
