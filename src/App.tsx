import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  startTransition,
  useDeferredValue,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppOverlays } from "./components/shell/AppOverlays";
import { AppTopChrome } from "./components/shell/AppTopChrome";
import { AppWorkspace } from "./components/shell/AppWorkspace";
import { LoadingTransition } from "./components/shell/LoadingTransition";
import { matchLineEndings, serializeConflict } from "./lib/conflict";
import { reconcileSelection } from "./lib/selection";
import { moveBetweenLists, type StageDirection } from "./lib/staging";
import { createSnapshotLoader } from "./lib/snapshotLoader";
import { useDialogs } from "./components/shared/Dialogs";
import type { SelectedWorkingTreeFile } from "./components/git/ChangesSidebar";
import { SettingsModal } from "./components/settings/SettingsModal";
import { useEscapeBackNavigation } from "./hooks/useEscapeBackNavigation";
import { useToast } from "./hooks/useToast";
import { ToastContainer } from "./components/shared/Toast";
import type {
  AppPreferences,
  BatchImportResult,
  CommitDetails,
  ConflictFile,
  ImportPreview,
  ImportRequest,
  ImportSourceInfo,
  IntegrationInput,
  IntegrationProvider,
  PersistedState,
  Profile,
  ProfileInput,
  ProfileSshInput,
  RepoSnapshot,
  RepoTab,
} from "./types";
import { operationName } from "./types";

const defaultProfileForm: ProfileInput = {
  name: "",
  profile_avatar_path: "",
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
    pull_strategy: "merge",
    auto_stash: false,
    confirm_discard: true,
    date_format: "relative",
    diff_tab_width: 4,
    left_sidebar_width: 288,
    right_sidebar_width: 380,
  },
};

const HISTORY_LIMIT_INCREMENT = 120;
type CommandActionKey = "refresh" | "fetch" | "pull" | "push" | "stash" | "pop" | "stage";

interface RepoLoadingOverlayState {
  title: string;
  detail: string;
}

function isDetachedHead(snapshot?: RepoSnapshot) {
  if (!snapshot) {
    return false;
  }

  const headBranch = snapshot.head_branch.trim().toLowerCase();
  if (snapshot.branches.some((branch) => branch.head)) {
    return false;
  }

  return (
    headBranch === "head" ||
    headBranch.includes("detached") ||
    headBranch.includes("no branch") ||
    headBranch.startsWith("(") ||
    headBranch === ""
  );
}

function isSnapshotEqual(a: RepoSnapshot | undefined, b: RepoSnapshot) {
  if (!a) {
    return false;
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

function App() {
  const [state, setState] = useState<PersistedState>(emptyState);
  const [stateReady, setStateReady] = useState(false);
  const [repoSnapshots, setRepoSnapshots] = useState<Record<string, RepoSnapshot>>({});
  const repoSnapshotsRef = useRef(repoSnapshots);
  repoSnapshotsRef.current = repoSnapshots;
  const [snapshotErrors, setSnapshotErrors] = useState<Record<string, string | null>>({});
  const [historyLimitByTab, setHistoryLimitByTab] = useState<Record<string, number>>({});
  const [loadingMoreHistoryTabId, setLoadingMoreHistoryTabId] = useState<string | null>(null);
  const [commitMessage, setCommitMessage] = useState<Record<string, string>>({});
  const [commitDescription, setCommitDescription] = useState<Record<string, string>>({});
  const [commitSearch, setCommitSearch] = useState("");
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
  const [settingsSection, setSettingsSection] = useState<"general" | "profiles">("general");
  const [importSources, setImportSources] = useState<ImportSourceInfo[]>([]);
  const [importPreviews, setImportPreviews] = useState<Record<string, ImportPreview>>({});
  const [importPreviewErrors, setImportPreviewErrors] = useState<Record<string, string | null>>({});
  const [loadingImportSourceKey, setLoadingImportSourceKey] = useState<string | null>(null);
  const [applyingImports, setApplyingImports] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [savingProfiles, setSavingProfiles] = useState(false);
  const [savingSsh, setSavingSsh] = useState(false);
  const [savingIntegrations, setSavingIntegrations] = useState(false);
  const [resettingData, setResettingData] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [selectedHistoryCommit, setSelectedHistoryCommit] = useState<Record<string, string | null>>({});
  const [selectedWorkingTreeFile, setSelectedWorkingTreeFile] = useState<Record<string, SelectedWorkingTreeFile | null>>({});
  const [commitDetails, setCommitDetails] = useState<Record<string, CommitDetails>>({});
  const [loadingCommitHash, setLoadingCommitHash] = useState<string | null>(null);
  const [repoLoadingOverlay, setRepoLoadingOverlay] = useState<RepoLoadingOverlayState | null>(null);
  const [activeCommandAction, setActiveCommandAction] = useState<CommandActionKey | null>(null);
  const repoLoadingTimeoutRef = useRef<number | null>(null);
  const snapshotLoaderRef = useRef(createSnapshotLoader((request) =>
    invoke<RepoSnapshot>("load_repo_snapshot", { ...request })));
  const snapshotRevisionRef = useRef(new Map<string, number>());
  const foregroundReadsRef = useRef(new Map<string, number>());
  const [startupFinished, setStartupFinished] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Record<string, number>>({});
  const lastRefreshAtRef = useRef(new Map<string, number>());
  const repoLoadingOwnerRef = useRef(0);
  const stagingRef = useRef(new Map<string, { pending: number; settled: Promise<void> }>());
  const tabSelectionRef = useRef({ turn: 0, settled: Promise.resolve() });
  const repoMutationsInFlightRef = useRef(new Set<string>());
  const [busyRepoTabs, setBusyRepoTabs] = useState<Set<string>>(new Set());
  const commandActionInFlightRef = useRef(false);
  const { toasts, removeToast, toast } = useToast();
  const { confirm, prompt } = useDialogs();
  const initialHistoryLimit = state.preferences.graph_commit_limit;
  const autoFetchedAtRef = useRef(new Map<string, number>());

  function reportError(message: string) {
    toast.error(message);
  }

  /** True while an action runs, when a background result would already be old. */
  function hasPendingWork(tabId: string) {
    return repoMutationsInFlightRef.current.has(tabId) || (stagingRef.current.get(tabId)?.pending ?? 0) > 0;
  }

  function historyLimit(tabId: string) {
    return historyLimitByTab[tabId] ?? initialHistoryLimit;
  }

  const deferredCommitSearch = useDeferredValue(commitSearch.trim().toLowerCase());

  useEffect(() => {
    // By now the first screen is laid out. A timer, because the system can hold back
    // animation frames while the window is hidden.
    window.setTimeout(() => void invoke("show_window"), 30);
    void loadState();
    void invoke<string | null>("take_startup_notice").then((notice) => {
      if (notice) reportError(notice);
    });
  }, []);

  // Diff tab width is pure presentation, so it rides a CSS variable instead of
  // being threaded through every diff view.
  useEffect(() => {
    document.documentElement.style.setProperty(
      "--diff-tab-width",
      String(state.preferences.diff_tab_width),
    );
  }, [state.preferences.diff_tab_width]);

  useEffect(() => {
    if (showSettingsModal && importSources.length === 0) {
      void loadImportSources();
    }
  }, [showSettingsModal, importSources.length]);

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
  const workspaceReady = stateReady && (!activeTab || !!activeSnapshot || !!snapshotErrors[activeTab.id]);
  const startupPending = !startupFinished && !workspaceReady;
  useEffect(() => {
    if (workspaceReady) setStartupFinished(true);
  }, [workspaceReady]);
  const startupContent = useMemo(() => startupPending ? {
    title: "Opening your workspace",
    detail: activeTab ? `Loading ${activeTab.name}` : "Restoring your profiles and repositories",
  } : null, [startupPending, activeTab?.name]);
  const detachedHead = isDetachedHead(activeSnapshot);
  const activeHistoryLimit = activeTab ? historyLimit(activeTab.id) : initialHistoryLimit;
  const canLoadMoreHistory =
    !deferredCommitSearch &&
    !!activeTab &&
    !!activeSnapshot &&
    activeSnapshot.history.length >= activeHistoryLimit;
  const loadingMoreHistory = activeTab != null && loadingMoreHistoryTabId === activeTab.id;

  const filteredHistory = useMemo(() => {
    const history = activeSnapshot?.history ?? [];
    if (!deferredCommitSearch) {
      return history;
    }
    return history.filter((entry) => {
      const refText = entry.refs.map((ref) => ref.name).join(" ");
      const haystack =
        `${entry.hash} ${entry.subject} ${entry.body_summary} ${entry.author} ${entry.author_email} ${entry.decorations} ${refText}`.toLowerCase();
      return haystack.includes(deferredCommitSearch);
    });
  }, [activeSnapshot, deferredCommitSearch]);

  const selectedCommitHash = activeTab ? selectedHistoryCommit[activeTab.id] ?? null : null;
  const activeWorkingTreeFile = activeTab ? selectedWorkingTreeFile[activeTab.id] ?? null : null;
  const [commitScrollRequest, setCommitScrollRequest] = useState(0);
  const selectedCommitDetails =
    selectedCommitHash != null ? commitDetails[selectedCommitHash] : undefined;

  const handleEscapeBack = useCallback(() => {
    if (activeConflict) {
      setActiveConflict(null);
      return;
    }

    if (showCloneModal) {
      setShowCloneModal(false);
      return;
    }

    if (showCreateModal) {
      setShowCreateModal(false);
      return;
    }

    if (showProfileModal) {
      setShowProfileModal(false);
      return;
    }

    if (showSettingsModal) {
      setShowSettingsModal(false);
      return;
    }

    if (activeTab && selectedHistoryCommit[activeTab.id]) {
      startTransition(() => {
        setSelectedHistoryCommit((current) => ({ ...current, [activeTab.id]: null }));
      });
      return;
    }

    if (activeTab && selectedWorkingTreeFile[activeTab.id] && !showNewTabHub) {
      setSelectedWorkingTreeFile((current) => ({ ...current, [activeTab.id]: null }));
      return;
    }

    if (showNewTabHub && activeTab) {
      setShowNewTabHub(false);
    }
  }, [
    activeConflict,
    activeTab,
    selectedHistoryCommit,
    selectedWorkingTreeFile,
    showCloneModal,
    showCreateModal,
    showNewTabHub,
    showProfileModal,
    showSettingsModal,
  ]);

  useEscapeBackNavigation(handleEscapeBack);

  useEffect(() => {
    const handleRefreshShortcut = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "r" || (!event.metaKey && !event.ctrlKey) || event.altKey) return;
      // Refresh the repository without reloading the webview or losing drafts.
      event.preventDefault();
      if (!activeTab || !activeProfile || isNewTabActive || showSettingsModal ||
          showCloneModal || showCreateModal || showProfileModal || activeConflict ||
          repoMutationsInFlightRef.current.has(activeTab.id)) return;
      void runCommandAction("refresh", async () => {
        await refreshSnapshot(activeProfile, activeTab, { preserveSelection: true });
      });
    };
    window.addEventListener("keydown", handleRefreshShortcut);
    return () => window.removeEventListener("keydown", handleRefreshShortcut);
  }, [activeTab, activeProfile, activeHistoryLimit, isNewTabActive, showSettingsModal,
    showCloneModal, showCreateModal, showProfileModal, activeConflict]);

  async function loadImportSources() {
    try {
      const sources = await invoke<ImportSourceInfo[]>("list_import_sources");
      startTransition(() => {
        setImportSources(sources);
      });
    } catch (error) {
      reportError(renderError("Unable to load import sources", error));
    }
  }

  async function loadState() {
    try {
      const nextState = await invoke<PersistedState>("get_state");
      startTransition(() => {
        setState(nextState);
        setShowNewTabHub(shouldOpenNewTabHub(nextState, nextState.active_profile_id));
        setStateReady(true);
      });
    } catch (error) {
      setStateReady(true);
      reportError(renderError("Unable to load app state", error));
    }
  }

  async function ensureSnapshot(tab: RepoTab | null, profile: Profile | null) {
    if (!tab || !profile || repoSnapshots[tab.id] || snapshotErrors[tab.id]) {
      return;
    }
    await refreshSnapshot(profile, tab, {
      overlayTitle: "Opening repository",
      overlayDetail:
        "Large repositories may take longer to open the first time. HydraGit is loading history, branches, and working tree state.",
      silent: true,
    });
  }

  useEffect(() => {
    void ensureSnapshot(activeTab, activeProfile);
  }, [activeTab, activeProfile, repoSnapshots, snapshotErrors]);

  useEffect(() => {
    if (!activeTab || !activeProfile || isNewTabActive) {
      return undefined;
    }

    let focusTimer: number | undefined;
    const refreshActiveSnapshot = () => {
      if (document.visibilityState === "hidden" || hasPendingWork(activeTab.id)) return;
      if (Date.now() - (lastRefreshAtRef.current.get(activeTab.id) ?? 0) < 3000) return;
      void refreshSnapshot(activeProfile, activeTab, {
        silent: true,
        background: true,
        preserveSelection: true,
      });
    };
    const handleFocus = () => {
      window.clearTimeout(focusTimer);
      focusTimer = window.setTimeout(refreshActiveSnapshot, 200);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        handleFocus();
      }
    };
    const interval = window.setInterval(refreshActiveSnapshot, 30_000);

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(focusTimer);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [activeTab, activeProfile, isNewTabActive, activeHistoryLimit]);

  function beginRepoLoadingOverlay(overlay: RepoLoadingOverlayState) {
    const owner = ++repoLoadingOwnerRef.current;
    if (repoLoadingTimeoutRef.current != null) {
      window.clearTimeout(repoLoadingTimeoutRef.current);
    }

    repoLoadingTimeoutRef.current = window.setTimeout(() => {
      setRepoLoadingOverlay(overlay);
      repoLoadingTimeoutRef.current = null;
    }, 180);
    return owner;
  }

  function endRepoLoadingOverlay(owner: number) {
    if (owner !== repoLoadingOwnerRef.current) return;
    if (repoLoadingTimeoutRef.current != null) {
      window.clearTimeout(repoLoadingTimeoutRef.current);
      repoLoadingTimeoutRef.current = null;
    }
    setRepoLoadingOverlay(null);
  }

  async function refreshSnapshot(
    profile: Profile,
    tab: RepoTab,
    options?: {
      overlayTitle?: string;
      overlayDetail?: string;
      commitLimit?: number;
      silent?: boolean;
      background?: boolean;
      preserveSelection?: boolean;
    },
  ) {
    const revision = snapshotRevisionRef.current.get(tab.id) ?? 0;
    let loadingOwner: number | undefined;
    try {
      if (options?.overlayTitle && options.overlayDetail) {
        loadingOwner = beginRepoLoadingOverlay({
          title: options.overlayTitle,
          detail: options.overlayDetail,
        });
      }
      if (!options?.background) {
        foregroundReadsRef.current.set(tab.id, (foregroundReadsRef.current.get(tab.id) ?? 0) + 1);
        setLoadingSnapshot(tab.id);
      }
      setSnapshotErrors((current) => current[tab.id] == null
        ? current
        : { ...current, [tab.id]: null });
      const snapshot = await snapshotLoaderRef.current({
        profileId: profile.id,
        repoPath: tab.path,
        commitLimit: options?.commitLimit ?? historyLimit(tab.id),
      });
      if ((snapshotRevisionRef.current.get(tab.id) ?? 0) !== revision) return null;
      const changed = !isSnapshotEqual(repoSnapshotsRef.current[tab.id], snapshot);
      const completedAt = Date.now();
      lastRefreshAtRef.current.set(tab.id, completedAt);
      startTransition(() => {
        setLastRefreshed((current) => ({ ...current, [tab.id]: completedAt }));
        if (changed) {
          setRepoSnapshots((current) => ({
            ...current,
            [tab.id]: snapshot,
          }));
          if (!options?.preserveSelection) {
            setSelectedHistoryCommit((current) => ({ ...current, [tab.id]: null }));
            setSelectedWorkingTreeFile((current) => ({ ...current, [tab.id]: null }));
          } else {
            setSelectedWorkingTreeFile((current) => ({
              ...current,
              [tab.id]: reconcileSelection(current[tab.id], snapshot),
            }));
          }
        }
      });
      if (!options?.silent) {
        const message = changed ? `Refreshed ${tab.name}` : `${tab.name} is up to date`;
        toast.info(message);
      }
      return snapshot;
    } catch (error) {
      if ((snapshotRevisionRef.current.get(tab.id) ?? 0) !== revision) return null;
      const message = renderError(`Failed to refresh ${tab.name}`, error);
      setSnapshotErrors((current) => ({ ...current, [tab.id]: message }));
      if (!options?.silent) {
        toast.error(message);
      }
      return null;
    } finally {
      if (loadingOwner !== undefined) endRepoLoadingOverlay(loadingOwner);
      if (!options?.background) {
        const remaining = (foregroundReadsRef.current.get(tab.id) ?? 1) - 1;
        if (remaining > 0) foregroundReadsRef.current.set(tab.id, remaining);
        else {
          foregroundReadsRef.current.delete(tab.id);
          setLoadingSnapshot((current) => (current === tab.id ? null : current));
        }
      }
    }
  }

  function invalidateSnapshotRead(profile: Profile, tab: RepoTab) {
    snapshotRevisionRef.current.set(tab.id, (snapshotRevisionRef.current.get(tab.id) ?? 0) + 1);
    snapshotLoaderRef.current.invalidate(profile.id, tab.path);
  }

  async function selectCommit(entryHash: string) {
    const tab = activeTab;
    const profile = activeProfile;
    if (!tab || !profile) {
      return;
    }

    startTransition(() => {
      setSelectedHistoryCommit((current) => ({ ...current, [tab.id]: entryHash }));
      setSelectedWorkingTreeFile((current) => ({ ...current, [tab.id]: null }));
    });

    if (commitDetails[entryHash]) {
      return;
    }

    try {
      setLoadingCommitHash(entryHash);
      const details = await invoke<CommitDetails>("load_commit_details", {
        repoPath: tab.path,
        commitHash: entryHash,
      });
      startTransition(() => {
        setCommitDetails((current) => ({ ...current, [entryHash]: details }));
      });
    } catch (error) {
      reportError(renderError(`Failed to load commit ${entryHash}`, error));
    } finally {
      setLoadingCommitHash((current) => (current === entryHash ? null : current));
    }
  }

  async function mutateState(command: string, payload: Record<string, unknown>) {
    try {
      const nextState = await invoke<PersistedState>(command, payload);
      startTransition(() => {
        setState(nextState);
      });
      return nextState;
    } catch (error) {
      reportError(renderError("Operation failed", error));
      return null;
    }
  }

  async function createProfile(input: ProfileInput) {
    if (!input.name.trim()) {
      reportError("Profile name is required");
      return;
    }
    try {
      setSavingProfiles(true);
      const nextState = await invoke<PersistedState>("create_profile", { input });
      startTransition(() => {
        setState(nextState);
      });
      toast.success(`Created profile "${input.name}"`);
      setProfileForm(defaultProfileForm);
      setShowProfileModal(false);
      setShowNewTabHub(true);
    } catch (error) {
      toast.error(renderError("Failed to create profile", error));
    } finally {
      setSavingProfiles(false);
    }
  }

  async function selectProfile(profileId: string) {
    const nextState = await mutateState("select_profile", { profileId });
    if (nextState) {
      const nextProfile = nextState.profiles.find((profile) => profile.id === profileId) ?? null;
      const nextTab =
        nextProfile?.tabs.find((tab) => tab.id === nextProfile.active_tab_id) ?? null;
      setShowNewTabHub(!nextTab);
      if (nextProfile && nextTab) {
        void ensureSnapshot(nextTab, nextProfile);
      }
    }
  }

  async function updateProfile(profileId: string, input: ProfileInput) {
    if (!input.name.trim()) {
      reportError("Profile name is required");
      return;
    }

    try {
      setSavingProfiles(true);
      const nextState = await invoke<PersistedState>("update_profile", {
        input: { profile_id: profileId, ...input },
      });
      startTransition(() => {
        setState(nextState);
      });
      toast.success(`Updated profile "${input.name}"`);
    } catch (error) {
      toast.error(renderError("Failed to update profile", error));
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
      toast.success(`Deleted profile "${profile.name}"`);
    } catch (error) {
      toast.error(renderError("Failed to delete profile", error));
    } finally {
      setSavingProfiles(false);
    }
  }

  async function saveProfileSsh(profileId: string, input: ProfileSshInput) {
    try {
      setSavingSsh(true);
      const nextState = await invoke<PersistedState>("update_profile_ssh", {
        input: { profile_id: profileId, ...input },
      });
      startTransition(() => {
        setState(nextState);
      });
      toast.success("Updated SSH settings");
    } catch (error) {
      toast.error(renderError("Failed to update SSH settings", error));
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
      toast.success("Generated new SSH keypair");
    } catch (error) {
      toast.error(renderError("Failed to generate SSH keypair", error));
    } finally {
      setSavingSsh(false);
    }
  }

  async function updateIntegration(profileId: string, input: IntegrationInput) {
    try {
      setSavingIntegrations(true);
      const nextState = await invoke<PersistedState>("update_integration", {
        input: { profile_id: profileId, ...input },
      });
      startTransition(() => {
        setState(nextState);
      });
      toast.success(`Updated ${input.provider} integration`);
    } catch (error) {
      toast.error(renderError("Failed to update integration", error));
    } finally {
      setSavingIntegrations(false);
    }
  }

  async function disconnectIntegration(profileId: string, provider: IntegrationProvider) {
    try {
      setSavingIntegrations(true);
      const nextState = await invoke<PersistedState>("disconnect_integration", {
        input: { profile_id: profileId, provider },
      });
      startTransition(() => {
        setState(nextState);
      });
      toast.success(`Disconnected ${provider} integration`);
    } catch (error) {
      toast.error(renderError("Failed to disconnect integration", error));
    } finally {
      setSavingIntegrations(false);
    }
  }

  async function openRepository() {
    const profile = activeProfile;
    if (!profile) {
      reportError("Create a profile before opening a repository");
      return;
    }

    const selected = await open({ directory: true, multiple: false });
    if (!selected || Array.isArray(selected)) {
      return;
    }

    await openRepoPath(selected);
  }

  async function cloneRepository() {
    const profile = activeProfile;
    if (!profile) {
      reportError("Create a profile before cloning a repository");
      return;
    }
    if (!cloneUrl.trim() || !cloneParent.trim() || !cloneFolderName.trim()) {
      reportError("Clone URL, destination folder, and repo folder name are required");
      return;
    }

    const loadingOwner = beginRepoLoadingOverlay({
      title: "Cloning repository",
      detail:
        "HydraGit is cloning the repository and preparing the first local snapshot. Larger repositories may take longer.",
    });

    try {
      const nextState = await mutateState(
        "clone_repo",
        {
          profileId: profile.id,
          url: cloneUrl.trim(),
          destinationParent: cloneParent.trim(),
          folderName: cloneFolderName.trim(),
        },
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
          await refreshSnapshot(nextProfile, nextTab, {
            overlayTitle: "Opening repository",
            overlayDetail:
              "HydraGit is indexing branches, commit history, and the working tree for the new clone.",
          });
        }
      }
    } finally {
      endRepoLoadingOverlay(loadingOwner);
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

  async function openRepoPath(repoPath: string) {
    const profile = activeProfile;
    if (!profile) {
      reportError("Create a profile before opening a repository");
      return;
    }

    const loadingOwner = beginRepoLoadingOverlay({
      title: "Opening repository",
      detail:
        "Large repositories may take longer to open the first time. We’ll load commit history, branches, and working tree state next.",
    });

    try {
      const nextState = await mutateState(
        "open_repo",
        { profileId: profile.id, repoPath },
      );

      if (nextState) {
        setShowNewTabHub(false);
        const nextProfile = nextState.profiles.find((item) => item.id === profile.id) ?? null;
        const nextTab =
          nextProfile?.tabs.find((tab) => tab.id === nextProfile.active_tab_id) ?? null;
        if (nextProfile && nextTab) {
          await refreshSnapshot(nextProfile, nextTab, {
            overlayTitle: "Opening repository",
            overlayDetail:
              "Large repositories may take longer to open the first time. We’ll optimize the view so future opens are faster.",
          });
        }
      }
    } finally {
      endRepoLoadingOverlay(loadingOwner);
    }
  }

  async function loadImportPreview(sourceKey: string) {
    try {
      setLoadingImportSourceKey(sourceKey);
      const preview = await invoke<ImportPreview>("preview_import", { sourceKey });
      startTransition(() => {
        setImportPreviews((current) => ({ ...current, [sourceKey]: preview }));
        setImportPreviewErrors((current) => ({ ...current, [sourceKey]: null }));
      });
    } catch (error) {
      const message = renderError(`Import preview failed for ${sourceKey}`, error);
      startTransition(() => {
        setImportPreviewErrors((current) => ({ ...current, [sourceKey]: message }));
      });
    } finally {
      setLoadingImportSourceKey((current) => (current === sourceKey ? null : current));
    }
  }

  async function applyImports(imports: ImportRequest[]) {
    try {
      setApplyingImports(true);
      const result = await invoke<BatchImportResult>("apply_imports", {
        input: { imports },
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
        void ensureSnapshot(importedTab, importedProfile);
      }

      setShowSettingsModal(false);
      const skippedLabel =
        result.skipped_paths.length > 0 ? `, ${result.skipped_paths.length} skipped` : "";
      toast.success(
        `Imported ${result.imported_profiles} profiles and ${result.imported_tabs} repositories from ${result.results.length} sources${skippedLabel}`,
      );
    } catch (error) {
      toast.error(renderError("Import failed", error));
    } finally {
      setApplyingImports(false);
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
      // Settings apply at once, so a toast for each success would be noise.
    } catch (error) {
      toast.error(renderError("Failed to update preferences", error));
    } finally {
      setSavingPreferences(false);
    }
  }

  async function resetAllData() {
    try {
      setResettingData(true);
      const nextState = await invoke<PersistedState>("reset_all_data");
      startTransition(() => {
        setState(nextState);
        setRepoSnapshots({});
        setHistoryLimitByTab({});
        setCommitMessage({});
        setCommitDescription({});
        setSelectedHistoryCommit({});
        setSelectedWorkingTreeFile({});
        setCommitDetails({});
      });
      setShowSettingsModal(false);
      toast.success("Reset all HydraGit data");
    } catch (error) {
      toast.error(renderError("Failed to reset HydraGit data", error));
    } finally {
      setResettingData(false);
    }
  }

  async function loadMoreHistory() {
    const profile = activeProfile;
    const tab = activeTab;
    if (!profile || !tab || loadingMoreHistoryTabId === tab.id) {
      return;
    }

    const nextLimit = historyLimit(tab.id) + HISTORY_LIMIT_INCREMENT;
    try {
      setLoadingMoreHistoryTabId(tab.id);
      setHistoryLimitByTab((current) => ({ ...current, [tab.id]: nextLimit }));
      const snapshot = await refreshSnapshot(profile, tab, {
        commitLimit: nextLimit,
        silent: true,
        preserveSelection: true,
      });
      if (!snapshot) {
        setHistoryLimitByTab((current) => ({
          ...current,
          [tab.id]: Math.max(initialHistoryLimit, nextLimit - HISTORY_LIMIT_INCREMENT),
        }));
      }
    } finally {
      setLoadingMoreHistoryTabId((current) => (current === tab.id ? null : current));
    }
  }

  async function createRepository() {
    const profile = activeProfile;
    if (!profile) {
      reportError("Create a profile before creating a repository");
      return;
    }
    if (!createParent.trim() || !createFolderName.trim()) {
      reportError("Choose a destination folder and repository name");
      return;
    }

    const loadingOwner = beginRepoLoadingOverlay({
      title: "Creating repository",
      detail:
        "HydraGit is initializing the repository and preparing the first snapshot view.",
    });

    try {
      const nextState = await mutateState(
        "init_repo",
        {
          profileId: profile.id,
          destinationParent: createParent.trim(),
          folderName: createFolderName.trim(),
        },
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
          await refreshSnapshot(nextProfile, nextTab, {
            overlayTitle: "Opening repository",
            overlayDetail:
              "HydraGit is loading the initial branch, history, and working tree for the new repository.",
          });
        }
      }
    } finally {
      endRepoLoadingOverlay(loadingOwner);
    }
  }

  async function selectTab(tabId: string) {
    const profile = activeProfile;
    if (!profile) {
      return;
    }
    const tab = profile.tabs.find((item) => item.id === tabId);
    if (!tab) return;

    // Switch at once and save in order behind it. Only the latest answer counts:
    // an earlier one would jump back to a tab already left.
    const selection = tabSelectionRef.current;
    const turn = ++selection.turn;
    setShowNewTabHub(false);
    setState((current) => ({
      ...current,
      profiles: current.profiles.map((item) => (item.id === profile.id ? { ...item, active_tab_id: tabId } : item)),
    }));
    selection.settled = selection.settled.then(async () => {
      try {
        const nextState = await invoke<PersistedState>("select_tab", { profileId: profile.id, tabId });
        if (selection.turn === turn) setState(nextState);
      } catch (error) {
        reportError(errorMessage(error));
      }
    });

    // A cached snapshot shows at once, but the repository may have changed since.
    if (repoSnapshots[tabId]) {
      void refreshSnapshot(profile, tab, { silent: true, background: true, preserveSelection: true });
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
    await tabSelectionRef.current.settled;
    const nextState = await mutateState("close_tab", { profileId: profile.id, tabId });
    const nextProfile = nextState?.profiles.find((item) => item.id === profile.id) ?? null;
    if (!nextProfile?.active_tab_id) {
      setShowNewTabHub(true);
    }
  }

  async function reorderTab(draggedTabId: string, targetTabId: string | null, placeAfter: boolean) {
    const profile = activeProfile;
    if (!profile || draggedTabId === targetTabId) {
      return;
    }

    await mutateState(
      "reorder_tab",
      { profileId: profile.id, draggedTabId, targetTabId, placeAfter },
    );
  }

  async function runRepoMutation(
    command: string,
    payload: Record<string, unknown>,
    successLabel: string,
    /** Return true when the error was dealt with and needs no toast. */
    onError?: (message: string) => boolean,
  ) {
    const profile = activeProfile;
    const tab = activeTab;
    if (!profile || !tab) {
      return false;
    }

    if (repoMutationsInFlightRef.current.has(tab.id)) {
      return false;
    }
    invalidateSnapshotRead(profile, tab);
    repoMutationsInFlightRef.current.add(tab.id);
    setBusyRepoTabs(new Set(repoMutationsInFlightRef.current));

    try {
      // A commit right after staging has to include those files.
      await stagingRef.current.get(tab.id)?.settled;
      const snapshot = await invoke<RepoSnapshot>(command, {
        profileId: profile.id,
        repoPath: tab.path,
        commitLimit: historyLimit(tab.id),
        ...payload,
      });
      startTransition(() => {
        setRepoSnapshots((current) => ({
          ...current,
          [tab.id]: snapshot,
        }));
        const needsAttention = snapshot.conflicted.length > 0 || snapshot.operation != null;
        if (needsAttention) {
          setSelectedHistoryCommit((current) => ({ ...current, [tab.id]: null }));
        }
        setSelectedWorkingTreeFile((current) => ({
          ...current,
          [tab.id]: needsAttention ? null : reconcileSelection(current[tab.id], snapshot),
        }));
      });
      if (snapshot.conflicted.length > 0) {
        toast.info("Changes applied with conflicts. Resolve the highlighted files to continue.");
      } else {
        toast.success(successLabel);
      }
      return true;
    } catch (error) {
      // Git may fetch, create a merge, or apply part of a stash before exiting
      // unsuccessfully. Reload that state so conflicts are immediately visible.
      await refreshSnapshot(profile, tab, { silent: true, background: true });
      const message = errorMessage(error);
      if (!onError?.(message)) reportError(message);
      return false;
    } finally {
      repoMutationsInFlightRef.current.delete(tab.id);
      setBusyRepoTabs(new Set(repoMutationsInFlightRef.current));
    }
  }

  /** Fetches without blocking the UI. Being offline is normal, so failures stay quiet. */
  async function fetchInBackground(profile: Profile, tab: RepoTab) {
    if (hasPendingWork(tab.id)) return;
    const revision = snapshotRevisionRef.current.get(tab.id) ?? 0;
    try {
      const snapshot = await invoke<RepoSnapshot>("fetch_repo", {
        profileId: profile.id,
        repoPath: tab.path,
        commitLimit: historyLimit(tab.id),
      });
      // Anything the user did meanwhile is newer than this result.
      if ((snapshotRevisionRef.current.get(tab.id) ?? 0) !== revision) return;
      startTransition(() => {
        setRepoSnapshots((current) =>
          isSnapshotEqual(current[tab.id], snapshot) ? current : { ...current, [tab.id]: snapshot });
      });
    } catch {
      // The next tick tries again, and a manual fetch shows the reason.
    }
  }

  /**
   * Moves files between the lists at once and lets Git follow. Quick clicks queue
   * up instead of being dropped, and only the last result replaces the lists.
   */
  function moveFiles(filePaths: string[], direction: StageDirection, command: string) {
    const profile = activeProfile;
    const tab = activeTab;
    if (!profile || !tab || filePaths.length === 0 || repoMutationsInFlightRef.current.has(tab.id)) return;

    const queue = stagingRef.current.get(tab.id) ?? { pending: 0, settled: Promise.resolve() };
    stagingRef.current.set(tab.id, queue);
    queue.pending += 1;
    invalidateSnapshotRead(profile, tab);

    const show = (update: (snapshot: RepoSnapshot) => RepoSnapshot) => {
      setRepoSnapshots((current) => {
        const snapshot = current[tab.id];
        return snapshot ? { ...current, [tab.id]: update(snapshot) } : current;
      });
    };
    const shown = repoSnapshotsRef.current[tab.id];
    if (shown) {
      const moved = moveBetweenLists(shown, filePaths, direction);
      setSelectedWorkingTreeFile((current) => ({ ...current, [tab.id]: reconcileSelection(current[tab.id], moved) }));
    }
    show((snapshot) => moveBetweenLists(snapshot, filePaths, direction));

    queue.settled = queue.settled.then(async () => {
      try {
        const snapshot = await invoke<RepoSnapshot>(command, {
          profileId: profile.id,
          repoPath: tab.path,
          commitLimit: historyLimit(tab.id),
          filePaths,
        });
        if (queue.pending === 1) {
          invalidateSnapshotRead(profile, tab);
          show(() => snapshot);
        }
      } catch (error) {
        reportError(errorMessage(error));
        // Put the lists back to what Git has.
        if (queue.pending === 1) {
          invalidateSnapshotRead(profile, tab);
          await refreshSnapshot(profile, tab, { silent: true, background: true, preserveSelection: true });
        }
      } finally {
        queue.pending -= 1;
      }
    });
  }

  async function commitChanges() {
    const tab = activeTab;
    if (!tab) {
      return;
    }
    if (detachedHead) {
      return;
    }
    const summary = (commitMessage[tab.id] ?? "").trim() ||
      (activeSnapshot?.merge_in_progress
        ? activeSnapshot.merge_message?.split("\n")[0] || "Merge incoming changes"
        : "");
    const description = (commitDescription[tab.id] ?? "").trim();
    if (!summary) {
      reportError("Commit summary is required");
      return;
    }
    const committed = await runRepoMutation(
      "commit_changes",
      { summary, description },
      "Committed staged changes",
    );
    if (committed) {
      startTransition(() => {
        setCommitMessage((current) => ({ ...current, [tab.id]: "" }));
        setCommitDescription((current) => ({ ...current, [tab.id]: "" }));
      });
    }
  }

  async function undoLastCommit() {
    const tab = activeTab;
    if (!tab || detachedHead) {
      return;
    }

    const branchName = activeSnapshot?.head_branch || "the current branch";
    const published = activeSnapshot?.upstream != null && activeSnapshot.ahead === 0;
    const confirmed = await confirm({
      title: `Undo the last commit on ${branchName}?`,
      message: published
        ? "Its changes stay staged. This commit is already on the remote, so your branch will fall behind it."
        : "Its changes stay staged.",
      confirmLabel: "Undo commit",
    });
    if (!confirmed) {
      return;
    }

    const undone = await runRepoMutation(
      "undo_last_commit",
      {},
      "Undid the last commit and kept its changes",
    );
    if (undone) {
      startTransition(() => {
        setSelectedHistoryCommit((current) => ({ ...current, [tab.id]: null }));
        setSelectedWorkingTreeFile((current) => ({ ...current, [tab.id]: null }));
      });
    }
  }

  async function createBranch(branchNameInput: string, startPoint?: string) {
    const tab = activeTab;
    if (!tab) {
      return;
    }
    const branchName = branchNameInput.trim();
    if (!branchName) {
      reportError("Branch name is required");
      return;
    }
    await runRepoMutation(
      "create_branch",
      startPoint ? { branchName, startPoint } : { branchName },
      `Created branch ${branchName}`,
    );
  }

  async function deleteBranch(branchName: string) {
    const confirmed = await confirm({
      title: `Delete ${branchName}?`,
      message: "Only the local branch is deleted.",
      confirmLabel: "Delete branch",
      destructive: true,
    });
    if (!confirmed) return;

    let unmerged = false;
    await runRepoMutation(
      "delete_branch",
      { branchName, force: false },
      `Deleted ${branchName}`,
      (message) => (unmerged = message.includes("not fully merged")),
    );
    if (!unmerged) return;

    const forced = await confirm({
      title: `${branchName} has unmerged commits`,
      message: "Deleting it can make those commits unreachable.",
      confirmLabel: "Delete anyway",
      destructive: true,
    });
    if (forced) {
      await runRepoMutation("delete_branch", { branchName, force: true }, `Deleted ${branchName}`);
    }
  }

  async function checkoutCommit(commitHash: string) {
    const confirmed = await confirm({
      title: `Check out ${commitHash}?`,
      message: "HEAD will be detached. Create a branch before committing or pushing.",
      confirmLabel: "Check out",
    });
    if (!confirmed) return;
    await runRepoMutation("checkout_commit", { commitHash }, `Checked out ${commitHash}`);
  }

  async function promptForBranch(commitHash?: string) {
    const branchName = await prompt({
      title: "New branch",
      label: commitHash ? `Name, starting at ${commitHash.slice(0, 8)}` : "Name",
      confirmLabel: "Create branch",
    });
    if (branchName) await createBranch(branchName, commitHash);
  }

  async function abortOperation() {
    const confirmed = await confirm({
      title: `Abort the ${operationName(activeSnapshot?.operation)}?`,
      message: "Your branch goes back to where it was, and conflict resolutions made so far are lost.",
      confirmLabel: "Abort",
      destructive: true,
    });
    if (confirmed) {
      await runRepoMutation("abort_operation", {}, `Aborted the ${operationName(activeSnapshot?.operation)}`);
    }
  }

  async function refreshActiveTab() {
    if (activeProfile && activeTab) {
      await refreshSnapshot(activeProfile, activeTab, { preserveSelection: true });
    }
  }

  async function runCommandAction(action: CommandActionKey, task: () => Promise<void>) {
    if (commandActionInFlightRef.current) {
      return;
    }
    commandActionInFlightRef.current = true;
    setActiveCommandAction(action);
    try {
      await task();
    } finally {
      commandActionInFlightRef.current = false;
      setActiveCommandAction((current) => (current === action ? null : current));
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
        repoPath: tab.path,
        filePath,
      });
      setActiveConflict(conflict);
    } catch (error) {
      reportError(renderError(`Failed to load conflict ${filePath}`, error));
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
    setActiveConflict((current) => current && {
      ...current,
      chunks: current.chunks.map((chunk, chunkIndex) =>
        chunk.kind === "conflict" && chunkIndex === index
          ? { ...chunk, result: matchLineEndings(nextValue, chunk.ours + chunk.theirs) }
          : chunk),
    });
  }

  async function saveConflictResolution(stageAfter: boolean, unresolved?: ReadonlySet<number>) {
    const conflict = activeConflict;
    if (!conflict) {
      return;
    }
    const saved = await runRepoMutation(
      "save_conflict_resolution",
      {
        filePath: conflict.path,
        resolvedContent: serializeConflict(conflict, unresolved),
        fingerprint: conflict.fingerprint,
        stageAfter,
      },
      stageAfter ? `Resolved ${conflict.path}` : `Saved draft of ${conflict.path}`,
    );
    if (saved) {
      setActiveConflict(null);
    }
  }

  async function resolveConflictSide(filePath: string, side: "ours" | "theirs") {
    await runRepoMutation("resolve_conflict_side", { filePath, side }, `Resolved ${filePath}`);
  }

  const overlayOpen = showSettingsModal || showCloneModal || showCreateModal || showProfileModal || activeConflict != null;
  const repositoryVisible = activeTab != null && !isNewTabActive && !overlayOpen;

  useEffect(() => {
    void invoke("set_repository_menu_enabled", { enabled: repositoryVisible });
  }, [repositoryVisible]);

  function runRemoteAction(action: "fetch" | "pull" | "push", label: string) {
    void runCommandAction(action, async () => {
      if (detachedHead && action !== "fetch") {
        reportError(`${action === "pull" ? "Pulling" : "Pushing"} needs a branch. Check one out or create one first.`);
        return;
      }
      await runRepoMutation(`${action}_repo`, {}, label);
    });
  }

  function stageAll() {
    moveFiles((activeSnapshot?.unstaged ?? []).map((file) => file.path), "stage", "stage_all_changes");
  }

  function stash() {
    void runCommandAction("stash", async () => {
      await runRepoMutation("stash_changes", {}, "Stashed working tree");
    });
  }

  function refresh() {
    void runCommandAction("refresh", refreshActiveTab);
  }

  function runSystemAction(command: string, payload: Record<string, unknown> = {}) {
    if (!activeTab) return;
    void invoke(command, { repoPath: activeTab.path, ...payload })
      .catch((error: unknown) => reportError(errorMessage(error)));
  }

  function selectAdjacentTab(step: 1 | -1) {
    const tabs = activeProfile?.tabs ?? [];
    const index = tabs.findIndex((tab) => tab.id === activeTab?.id);
    if (tabs.length > 1 && index >= 0) {
      void selectTab(tabs[(index + step + tabs.length) % tabs.length].id);
    }
  }

  function openSettings(section: "general" | "profiles") {
    if (showSettingsModal) return;
    setSettingsSection(section);
    setShowSettingsModal(true);
  }

  function closeCurrentView() {
    if (overlayOpen) {
      // Escape is the one way out that asks about unsaved edits first.
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    } else if (isNewTabActive && activeTab) setShowNewTabHub(false);
    else if (activeTab) void closeTab(activeTab.id);
    else void getCurrentWindow().close();
  }

  // Native menu items arrive as events. The ref keeps the single listener below
  // pointed at the handlers of the latest render.
  const applicationActions: Record<string, () => void> = {
    settings: () => openSettings("general"),
    "close-tab": closeCurrentView,
  };
  const workspaceActions: Record<string, () => void> = {
    "new-tab": () => setShowNewTabHub(true),
    "open-repository": () => void openRepository(),
    "clone-repository": () => openRepositoryForm(setShowCloneModal),
    "create-repository": () => openRepositoryForm(setShowCreateModal),
  };
  const repositoryActions: Record<string, () => void> = {
    "search-history": () => document.querySelector<HTMLInputElement>(".historySearch")?.focus(),
    "toggle-sidebar": () => setSidebarCollapsed((collapsed) => !collapsed),
    refresh,
    fetch: () => runRemoteAction("fetch", "Fetched remotes"),
    pull: () => runRemoteAction("pull", "Pulled upstream changes"),
    push: () => runRemoteAction("push", "Pushed branch"),
    "new-branch": () => void promptForBranch(),
    "stage-all": stageAll,
    stash,
    reveal: () => runSystemAction("reveal_in_file_manager"),
    terminal: () => runSystemAction("open_in_terminal"),
    "open-remote": () => runSystemAction("open_on_remote"),
    "next-tab": () => selectAdjacentTab(1),
    "previous-tab": () => selectAdjacentTab(-1),
  };
  const menuHandlerRef = useRef<(action: string) => void>(() => undefined);
  menuHandlerRef.current = (action) => {
    // A confirmation has to be answered before anything else happens.
    if (document.querySelector("dialog[open]")) return;
    const handler = applicationActions[action]
      ?? (overlayOpen ? undefined : workspaceActions[action])
      ?? (repositoryVisible ? repositoryActions[action] : undefined);
    handler?.();
  };

  function openRepositoryForm(show: (visible: boolean) => void) {
    if (activeProfile) show(true);
    else reportError("Create a profile first");
  }

  const [pendingRepositories, setPendingRepositories] = useState(0);
  useEffect(() => {
    const listeners = [
      listen<string>("menu-action", (event) => menuHandlerRef.current(event.payload)),
      listen("repositories-pending", () => setPendingRepositories((count) => count + 1)),
    ];
    return () => {
      for (const listener of listeners) void listener.then((unlisten) => unlisten());
    };
  }, []);

  // Folders opened from the system wait until there is a profile to open them in.
  useEffect(() => {
    if (!stateReady || !activeProfile) return;
    void invoke<string[]>("take_pending_repositories").then(async (paths) => {
      for (const path of paths) await openRepoPath(path);
    });
  }, [stateReady, activeProfile?.id, pendingRepositories]);

  // Follow edits made in an editor or a terminal as they happen.
  const watchedPath = isNewTabActive ? null : activeTab?.path ?? null;
  const refreshWatchedRef = useRef<(path: string) => void>(() => undefined);
  refreshWatchedRef.current = (path) => {
    if (!activeProfile || !activeTab || activeTab.path !== path || hasPendingWork(activeTab.id)) return;
    void refreshSnapshot(activeProfile, activeTab, { silent: true, background: true, preserveSelection: true });
  };
  useEffect(() => {
    // Without a watcher the regular refresh still catches up.
    invoke("watch_repository", { repoPath: watchedPath }).catch(() => undefined);
  }, [watchedPath]);
  useEffect(() => {
    const listener = listen<string>("repository-changed", (event) => refreshWatchedRef.current(event.payload));
    return () => void listener.then((unlisten) => unlisten());
  }, []);

  const fetchInBackgroundRef = useRef(fetchInBackground);
  fetchInBackgroundRef.current = fetchInBackground;
  const autoFetchMinutes = state.preferences.auto_fetch_interval_minutes;
  useEffect(() => {
    if (autoFetchMinutes === 0 || !activeProfile || !activeTab) return undefined;
    const fetchedAt = autoFetchedAtRef.current;
    if (!fetchedAt.has(activeTab.id)) fetchedAt.set(activeTab.id, Date.now());
    const interval = window.setInterval(() => {
      if (Date.now() - (fetchedAt.get(activeTab.id) ?? 0) < autoFetchMinutes * 60_000) return;
      fetchedAt.set(activeTab.id, Date.now());
      void fetchInBackgroundRef.current(activeProfile, activeTab);
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [autoFetchMinutes, activeProfile, activeTab]);

  return (
    <div className="shell">
      <AppTopChrome
        activeProfile={activeProfile}
        profiles={state.profiles}
        newTabActive={isNewTabActive}
        onOpenSettings={() => openSettings("general")}
        onSelectProfile={(profileId) => {
          void selectProfile(profileId);
        }}
        onOpenCreateProfile={() => setShowProfileModal(true)}
        onManageProfiles={() => openSettings("profiles")}
        onSelectTab={(tabId) => {
          void selectTab(tabId);
        }}
        onCloseTab={(tabId) => {
          void closeTab(tabId);
        }}
        onReorderTab={(draggedTabId, targetTabId, placeAfter) => {
          void reorderTab(draggedTabId, targetTabId, placeAfter);
        }}
        onOpenNewTab={() => setShowNewTabHub(true)}
      />

      <AppWorkspace
        lastRefreshedAt={activeTab ? lastRefreshed[activeTab.id] : undefined}
        repositoryBusy={!!activeTab && busyRepoTabs.has(activeTab.id)}
        onReviewConflicts={() => {
          if (!activeTab) return;
          setSelectedHistoryCommit((current) => ({ ...current, [activeTab.id]: null }));
          setSelectedWorkingTreeFile((current) => ({ ...current, [activeTab.id]: null }));
        }}
        isNewTabActive={isNewTabActive}
        activeProfile={activeProfile}
        recentRepos={state.recent_repos}
        newTabSearch={newTabSearch}
        onNewTabSearchChange={setNewTabSearch}
        onOpenRepo={() => {
          void openRepository();
        }}
        onCreateProfile={() => setShowProfileModal(true)}
        onOpenCloneRepo={() => setShowCloneModal(true)}
        onOpenCreateRepo={() => setShowCreateModal(true)}
        onOpenRecentRepo={(repoPath) => {
          void openRepoPath(repoPath);
        }}
        activeTab={activeTab}
        activeSnapshot={activeSnapshot}
        snapshotError={activeTab ? snapshotErrors[activeTab.id] ?? null : null}
        commitSearch={commitSearch}
        onCommitSearchChange={setCommitSearch}
        onRefresh={refresh}
        onFetch={() => runRemoteAction("fetch", "Fetched remotes")}
        onPull={() => runRemoteAction("pull", "Pulled upstream changes")}
        onPush={() => runRemoteAction("push", "Pushed branch")}
        onStash={stash}
        onPopStash={() => {
          void runCommandAction("pop", async () => {
            await runRepoMutation("pop_stash", {}, "Applied latest stash");
          });
        }}
        onStageAll={stageAll}
        activeCommandAction={activeCommandAction}
        onCheckoutBranch={(branchName) => {
          void runRepoMutation("checkout_branch", { branchName }, `Checked out ${branchName}`);
        }}
        onCreateBranch={(branchName) => {
          void createBranch(branchName);
        }}
        onCreateBranchAt={(commitHash) => {
          void promptForBranch(commitHash);
        }}
        onDeleteBranch={(branchName) => {
          void deleteBranch(branchName);
        }}
        onAbortOperation={() => {
          void abortOperation();
        }}
        onContinueOperation={() => {
          void runRepoMutation(
            "continue_operation",
            {},
            `Continued the ${operationName(activeSnapshot?.operation)}`,
          );
        }}
        onRevealFile={(filePath) => runSystemAction("reveal_in_file_manager", { filePath })}
        onSelectBranchTip={(commitHash) => {
          setCommitSearch("");
          setCommitScrollRequest((current) => current + 1);
          void selectCommit(commitHash);
        }}
        sidebarCollapsed={sidebarCollapsed}
        onExpandSidebar={() => setSidebarCollapsed(false)}
        onCollapseSidebar={() => setSidebarCollapsed(true)}
        sidebarFilter={sidebarFilter}
        onSidebarFilterChange={setSidebarFilter}
        filteredHistory={filteredHistory}
        canLoadMoreHistory={canLoadMoreHistory}
        loadingMoreHistory={loadingMoreHistory}
        onLoadMoreHistory={() => {
          void loadMoreHistory();
        }}
        loadingSnapshot={loadingSnapshot}
        selectedCommitHash={selectedCommitHash}
        commitScrollRequest={commitScrollRequest}
        onSelectCommit={(commitHash) => {
          void selectCommit(commitHash);
        }}
        onCheckoutCommit={(commitHash) => {
          void checkoutCommit(commitHash);
        }}
        onCherryPickCommit={(commitHash) => {
          void runRepoMutation("cherry_pick_commit", { commitHash }, `Cherry-picked ${commitHash}`);
        }}
        onRevertCommit={(commitHash) => {
          void runRepoMutation("revert_commit", { commitHash }, `Reverted ${commitHash}`);
        }}
        onOpenCommitOnRemote={(commitHash) => runSystemAction("open_on_remote", { commitHash })}
        onUndoLastCommit={() => {
          void undoLastCommit();
        }}
        selectedCommitDetails={selectedCommitDetails}
        loadingCommitHash={loadingCommitHash}
        loadingConflictPath={loadingConflictPath}
        commitMessage={activeTab ? commitMessage[activeTab.id] ?? "" : ""}
        commitDescription={activeTab ? commitDescription[activeTab.id] ?? "" : ""}
        selectedWorkingTreeFile={activeWorkingTreeFile}
        onCommitMessageChange={(value) => {
          const tab = activeTab;
          if (!tab) {
            return;
          }
          setCommitMessage((current) => ({ ...current, [tab.id]: value }));
        }}
        onCommitDescriptionChange={(value) => {
          const tab = activeTab;
          if (!tab) {
            return;
          }
          setCommitDescription((current) => ({ ...current, [tab.id]: value }));
        }}
        onSelectWorkingTreeFile={(file) => {
          const tab = activeTab;
          if (!tab) {
            return;
          }
          startTransition(() => {
            setSelectedHistoryCommit((current) => ({ ...current, [tab.id]: null }));
            setSelectedWorkingTreeFile((current) => ({ ...current, [tab.id]: file }));
          });
        }}
        onCloseWorkingTreeFile={() => {
          const tab = activeTab;
          if (!tab) {
            return;
          }
          startTransition(() => {
            setSelectedWorkingTreeFile((current) => ({ ...current, [tab.id]: null }));
          });
        }}
        onCommit={() => {
          void commitChanges();
        }}
        onBackFromCommit={() => {
          const tab = activeTab;
          if (!tab) {
            return;
          }
          startTransition(() => {
            setSelectedHistoryCommit((current) => ({ ...current, [tab.id]: null }));
          });
        }}
        onResolveConflictSide={(filePath, side) => {
          void resolveConflictSide(filePath, side);
        }}
        onOpenConflictResolver={(filePath) => {
          void openConflictResolver(filePath);
        }}
        onStagePaths={(filePaths) => moveFiles(filePaths, "stage", "stage_paths_changes")}
        onUnstagePaths={(filePaths) => moveFiles(filePaths, "unstage", "unstage_paths_changes")}
        onDiscardPaths={(filePaths, staged) => {
          void runRepoMutation(
            "discard_paths_changes",
            { filePaths, staged },
            `Discarded ${describePaths(filePaths)}`,
          );
        }}
        onIgnorePath={(filePath) => {
          void runRepoMutation("ignore_path_change", { filePath }, `Ignored ${filePath}`);
        }}
        isDetachedHead={detachedHead}
        dateFormat={state.preferences.date_format}
        confirmDiscard={state.preferences.confirm_discard}
        leftSidebarWidth={state.preferences.left_sidebar_width}
        rightSidebarWidth={state.preferences.right_sidebar_width}
        onSidebarResize={({ left, right }) => {
          if (
            left === state.preferences.left_sidebar_width &&
            right === state.preferences.right_sidebar_width
          ) {
            return;
          }
          void savePreferences({
            ...state.preferences,
            left_sidebar_width: left,
            right_sidebar_width: right,
          });
        }}
      />

      {showSettingsModal ? (
        <SettingsModal
          initialSection={settingsSection}
          preferences={state.preferences}
          profiles={state.profiles}
          activeProfile={activeProfile}
          savingPreferences={savingPreferences}
          savingProfiles={savingProfiles}
          savingSsh={savingSsh}
          savingIntegrations={savingIntegrations}
          resettingData={resettingData}
          loadingImportSourceKey={loadingImportSourceKey}
          applyingImports={applyingImports}
          importSources={importSources}
          importPreviews={importPreviews}
          importPreviewErrors={importPreviewErrors}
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
          onLoadPreview={(sourceKey) => {
            void loadImportPreview(sourceKey);
          }}
          onApplyImports={(imports) => {
            void applyImports(imports);
          }}
          onResetAllData={() => {
            void resetAllData();
          }}
        />
      ) : null}

      <AppOverlays
        showProfileModal={showProfileModal}
        showCloneModal={showCloneModal}
        showCreateModal={showCreateModal}
        profileForm={profileForm}
        cloneUrl={cloneUrl}
        cloneParent={cloneParent}
        cloneFolderName={cloneFolderName}
        createParent={createParent}
        createFolderName={createFolderName}
        savingProfiles={savingProfiles}
        repoLoadingOverlay={startupPending ? null : repoLoadingOverlay}
        activeConflict={activeConflict}
        rebasing={activeSnapshot?.operation === "rebase"}
        savingConflict={!!activeTab && busyRepoTabs.has(activeTab.id)}
        onCloseProfileModal={() => setShowProfileModal(false)}
        onCloseCloneModal={() => setShowCloneModal(false)}
        onCloseCreateModal={() => setShowCreateModal(false)}
        onProfileFormChange={setProfileForm}
        onCloneUrlChange={(nextUrl) => {
          setCloneUrl(nextUrl);
          if (!cloneFolderName.trim() || cloneFolderName === suggestRepoName(cloneUrl)) {
            setCloneFolderName(suggestRepoName(nextUrl));
          }
        }}
        onCloneParentChange={setCloneParent}
        onCloneFolderNameChange={setCloneFolderName}
        onCreateParentChange={setCreateParent}
        onCreateFolderNameChange={setCreateFolderName}
        onChooseCloneParent={() => {
          void chooseCloneParent();
        }}
        onChooseCreateParent={() => {
          void chooseCreateParent();
        }}
        onCreateProfile={() => {
          void createProfile(profileForm);
        }}
        onCloneRepository={() => {
          void cloneRepository();
        }}
        onCreateRepository={() => {
          void createRepository();
        }}
        onCloseConflict={() => setActiveConflict(null)}
        onSaveConflictDraft={(unresolved) => {
          void saveConflictResolution(false, unresolved);
        }}
        onMarkConflictResolved={() => {
          void saveConflictResolution(true);
        }}
        onApplyConflictChoice={applyConflictChoice}
        onUpdateConflictResult={updateConflictResult}
      />

      <ToastContainer toasts={toasts} onRemove={removeToast} />
      <LoadingTransition content={startupContent} startup />
    </div>
  );
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function renderError(label: string, error: unknown) {
  return `${label}: ${errorMessage(error)}`;
}

function describePaths(paths: string[]) {
  return paths.length === 1 ? paths[0] : `${paths.length} files`;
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
