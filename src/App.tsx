import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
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
  },
};

const statusFallback = "HydraGit ready";
const INITIAL_HISTORY_LIMIT = 120;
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

function App() {
  const [state, setState] = useState<PersistedState>(emptyState);
  const [repoSnapshots, setRepoSnapshots] = useState<Record<string, RepoSnapshot>>({});
  const [snapshotErrors, setSnapshotErrors] = useState<Record<string, string | null>>({});
  const [historyLimitByTab, setHistoryLimitByTab] = useState<Record<string, number>>({});
  const [loadingMoreHistoryTabId, setLoadingMoreHistoryTabId] = useState<string | null>(null);
  const [commitMessage, setCommitMessage] = useState<Record<string, string>>({});
  const [commitDescription, setCommitDescription] = useState<Record<string, string>>({});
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
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [selectedHistoryCommit, setSelectedHistoryCommit] = useState<Record<string, string | null>>({});
  const [selectedWorkingTreeFile, setSelectedWorkingTreeFile] = useState<Record<string, SelectedWorkingTreeFile | null>>({});
  const [commitDetails, setCommitDetails] = useState<Record<string, CommitDetails>>({});
  const [loadingCommitHash, setLoadingCommitHash] = useState<string | null>(null);
  const [repoLoadingOverlay, setRepoLoadingOverlay] = useState<RepoLoadingOverlayState | null>(null);
  const [activeCommandAction, setActiveCommandAction] = useState<CommandActionKey | null>(null);
  const repoLoadingTimeoutRef = useRef<number | null>(null);
  const snapshotLoadsInFlightRef = useRef<Set<string>>(new Set());
  const { toasts, removeToast, toast } = useToast();

  const deferredCommitSearch = useDeferredValue(commitSearch.trim().toLowerCase());

  useEffect(() => {
    void loadState();
  }, []);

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
  const detachedHead = isDetachedHead(activeSnapshot);
  const activeHistoryLimit = activeTab ? historyLimitByTab[activeTab.id] ?? INITIAL_HISTORY_LIMIT : INITIAL_HISTORY_LIMIT;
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

  const handleEscapeBack = useCallback(() => {
    if (activeConflict) {
      setActiveConflict(null);
      return;
    }

    if (showAboutModal) {
      setShowAboutModal(false);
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

    if (showNewTabHub && activeTab) {
      setShowNewTabHub(false);
    }
  }, [
    activeConflict,
    activeTab,
    selectedHistoryCommit,
    showAboutModal,
    showCloneModal,
    showCreateModal,
    showNewTabHub,
    showProfileModal,
    showSettingsModal,
  ]);

  useEscapeBackNavigation(handleEscapeBack);

  async function loadImportSources() {
    try {
      const sources = await invoke<ImportSourceInfo[]>("list_import_sources");
      startTransition(() => {
        setImportSources(sources);
      });
    } catch (error) {
      setStatus(renderError("Unable to load import sources", error));
    }
  }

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
    if (!tab || !profile || repoSnapshots[tab.id] || snapshotErrors[tab.id]) {
      return;
    }
    await refreshSnapshot(profile, tab, {
      overlayTitle: "Opening repo",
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

    const refreshActiveSnapshot = () => {
      void refreshSnapshot(activeProfile, activeTab, {
        silent: true,
        background: true,
        preserveSelection: true,
      });
    };
    const handleFocus = () => refreshActiveSnapshot();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refreshActiveSnapshot();
      }
    };
    const interval = window.setInterval(refreshActiveSnapshot, 30_000);

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [activeTab, activeProfile, isNewTabActive, activeHistoryLimit]);

  function beginRepoLoadingOverlay(overlay: RepoLoadingOverlayState) {
    if (repoLoadingTimeoutRef.current != null) {
      window.clearTimeout(repoLoadingTimeoutRef.current);
    }

    repoLoadingTimeoutRef.current = window.setTimeout(() => {
      setRepoLoadingOverlay(overlay);
      repoLoadingTimeoutRef.current = null;
    }, 180);
  }

  function endRepoLoadingOverlay() {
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
    if (snapshotLoadsInFlightRef.current.has(tab.id)) {
      return;
    }

    snapshotLoadsInFlightRef.current.add(tab.id);
    try {
      if (options?.overlayTitle && options.overlayDetail) {
        beginRepoLoadingOverlay({
          title: options.overlayTitle,
          detail: options.overlayDetail,
        });
      }
      if (!options?.background) {
        setLoadingSnapshot(tab.id);
      }
      setSnapshotErrors((current) => ({ ...current, [tab.id]: null }));
      const snapshot = await invoke<RepoSnapshot>("load_repo_snapshot", {
        profileId: profile.id,
        repoPath: tab.path,
        commitLimit: options?.commitLimit ?? historyLimitByTab[tab.id] ?? INITIAL_HISTORY_LIMIT,
      });
      startTransition(() => {
        setRepoSnapshots((current) => ({
          ...current,
          [tab.id]: snapshot,
        }));
        if (!options?.preserveSelection) {
          setSelectedHistoryCommit((current) => ({ ...current, [tab.id]: null }));
          setSelectedWorkingTreeFile((current) => ({ ...current, [tab.id]: null }));
        }
      });
      if (!options?.silent) {
        setStatus(`Refreshed ${tab.name}`);
      }
    } catch (error) {
      const message = renderError(`Failed to refresh ${tab.name}`, error);
      setSnapshotErrors((current) => ({ ...current, [tab.id]: message }));
      if (!options?.silent) {
        setStatus(message);
      }
    } finally {
      snapshotLoadsInFlightRef.current.delete(tab.id);
      endRepoLoadingOverlay();
      if (!options?.background) {
        setLoadingSnapshot((current) => (current === tab.id ? null : current));
      }
    }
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
        profileId: profile.id,
        repoPath: tab.path,
        commitHash: entryHash,
      });
      startTransition(() => {
        setCommitDetails((current) => ({ ...current, [entryHash]: details }));
      });
    } catch (error) {
      setStatus(renderError(`Failed to load commit ${entryHash}`, error));
    } finally {
      setLoadingCommitHash((current) => (current === entryHash ? null : current));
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
    const nextState = await mutateState("select_profile", { profileId }, "Switched profile");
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
      setStatus("Profile name is required");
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

    beginRepoLoadingOverlay({
      title: "Cloning repo",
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
          await refreshSnapshot(nextProfile, nextTab, {
            overlayTitle: "Opening cloned repo",
            overlayDetail:
              "HydraGit is indexing branches, commit history, and the working tree for the new clone.",
          });
        }
      }
    } finally {
      endRepoLoadingOverlay();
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

    beginRepoLoadingOverlay({
      title: "Opening repo",
      detail:
        "Large repositories may take longer to open the first time. We’ll load commit history, branches, and working tree state next.",
    });

    try {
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
          await refreshSnapshot(nextProfile, nextTab, {
            overlayTitle: "Opening repo",
            overlayDetail:
              "Large repositories may take longer to open the first time. We’ll optimize the view so future opens are faster.",
          });
        }
      }
    } finally {
      endRepoLoadingOverlay();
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
      setStatus(`Prepared ${preview.source_label} import preview with ${preview.profiles.length} profiles`);
    } catch (error) {
      const message = renderError(`Import preview failed for ${sourceKey}`, error);
      startTransition(() => {
        setImportPreviewErrors((current) => ({ ...current, [sourceKey]: message }));
      });
      setStatus(message);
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
      toast.success("Preferences saved");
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

    const nextLimit = (historyLimitByTab[tab.id] ?? INITIAL_HISTORY_LIMIT) + HISTORY_LIMIT_INCREMENT;
    try {
      setLoadingMoreHistoryTabId(tab.id);
      setHistoryLimitByTab((current) => ({ ...current, [tab.id]: nextLimit }));
      await refreshSnapshot(profile, tab, {
        commitLimit: nextLimit,
        silent: true,
      });
    } catch {
      setHistoryLimitByTab((current) => ({
        ...current,
        [tab.id]: Math.max(INITIAL_HISTORY_LIMIT, nextLimit - HISTORY_LIMIT_INCREMENT),
      }));
    } finally {
      setLoadingMoreHistoryTabId((current) => (current === tab.id ? null : current));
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

    beginRepoLoadingOverlay({
      title: "Creating repo",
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
          await refreshSnapshot(nextProfile, nextTab, {
            overlayTitle: "Opening repo",
            overlayDetail:
              "HydraGit is loading the initial branch, history, and working tree for the new repository.",
          });
        }
      }
    } finally {
      endRepoLoadingOverlay();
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
      void ensureSnapshot(nextTab, nextProfile);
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

  async function reorderTab(draggedTabId: string, targetTabId: string | null, placeAfter: boolean) {
    const profile = activeProfile;
    if (!profile || draggedTabId === targetTabId) {
      return;
    }

    await mutateState(
      "reorder_tab",
      { profileId: profile.id, draggedTabId, targetTabId, placeAfter },
      "Reordered tabs",
    );
  }

  async function runRepoMutation(
    command: string,
    payload: Record<string, unknown>,
    successLabel: string,
  ) {
    const profile = activeProfile;
    const tab = activeTab;
    if (!profile || !tab) {
      return false;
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
      toast.success(successLabel);
      return true;
    } catch (error) {
      toast.error(renderError("Git operation failed", error));
      return false;
    }
  }

  async function runRepoBatchMutation(
    command: string,
    filePaths: string[],
    successLabel: string,
  ) {
    const profile = activeProfile;
    const tab = activeTab;
    if (!profile || !tab) {
      return;
    }

    const uniquePaths = Array.from(
      new Set(filePaths.map((path) => path.trim()).filter(Boolean)),
    );
    if (uniquePaths.length === 0) {
      return;
    }

    try {
      let snapshot: RepoSnapshot | null = null;
      for (const filePath of uniquePaths) {
        snapshot = await invoke<RepoSnapshot>(command, {
          profileId: profile.id,
          repoPath: tab.path,
          filePath,
        });
      }
      if (snapshot) {
        startTransition(() => {
          setRepoSnapshots((current) => ({
            ...current,
            [tab.id]: snapshot,
          }));
          setSelectedHistoryCommit((current) => ({ ...current, [tab.id]: null }));
          setSelectedWorkingTreeFile((current) => ({ ...current, [tab.id]: null }));
        });
      }
      toast.success(successLabel);
    } catch (error) {
      toast.error(renderError("Git operation failed", error));
    }
  }

  async function commitChanges() {
    const tab = activeTab;
    if (!tab) {
      return;
    }
    if (detachedHead) {
      setStatus("Commit is disabled while HEAD is detached. Checkout or create a branch first.");
      return;
    }
    const summary = (commitMessage[tab.id] ?? "").trim();
    const description = (commitDescription[tab.id] ?? "").trim();
    if (!summary) {
      setStatus("Commit summary is required");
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

  async function createBranch(branchNameInput: string, startPoint?: string) {
    const tab = activeTab;
    if (!tab) {
      return;
    }
    const branchName = branchNameInput.trim();
    if (!branchName) {
      setStatus("Branch name is required");
      return;
    }
    await runRepoMutation(
      "create_branch",
      startPoint ? { branchName, startPoint } : { branchName },
      `Created branch ${branchName}`,
    );
  }

  async function checkoutCommit(commitHash: string) {
    await runRepoMutation(
      "checkout_commit",
      { commitHash },
      `Checked out ${commitHash} in detached HEAD. Create a branch here before committing.`,
    );
  }

  async function createBranchFromCommit(commitHash: string) {
    const branchName = window.prompt("New branch name", "");
    if (!branchName) {
      return;
    }
    await createBranch(branchName, commitHash);
  }

  async function refreshActiveTab() {
    if (activeProfile && activeTab) {
      await refreshSnapshot(activeProfile, activeTab);
    }
  }

  async function runCommandAction(action: CommandActionKey, task: () => Promise<void>) {
    if (activeCommandAction) {
      return;
    }
    setActiveCommandAction(action);
    try {
      await task();
    } finally {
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
      <AppTopChrome
        activeProfile={activeProfile}
        profiles={state.profiles}
        newTabActive={isNewTabActive}
        onOpenSettings={() => setShowSettingsModal(true)}
        onSelectProfile={(profileId) => {
          void selectProfile(profileId);
        }}
        onOpenCreateProfile={() => setShowProfileModal(true)}
        onManageProfiles={() => setShowSettingsModal(true)}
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
        isNewTabActive={isNewTabActive}
        activeProfile={activeProfile}
        recentRepos={state.recent_repos}
        newTabSearch={newTabSearch}
        onNewTabSearchChange={setNewTabSearch}
        onOpenRepo={() => {
          void openRepository();
        }}
        onOpenCloneRepo={() => setShowCloneModal(true)}
        onOpenCreateRepo={() => setShowCreateModal(true)}
        onOpenRecentRepo={(repoPath) => {
          void openRepoPath(repoPath, "Opened recent repository");
        }}
        activeTab={activeTab}
        activeSnapshot={activeSnapshot}
        snapshotError={activeTab ? snapshotErrors[activeTab.id] ?? null : null}
        commitSearch={commitSearch}
        onCommitSearchChange={setCommitSearch}
        onRefresh={() => {
          void runCommandAction("refresh", async () => {
            await refreshActiveTab();
          });
        }}
        onFetch={() => {
          void runCommandAction("fetch", async () => {
            await runRepoMutation("fetch_repo", {}, "Fetched remotes");
          });
        }}
        onPull={() => {
          void runCommandAction("pull", async () => {
            if (detachedHead) {
              setStatus("Pull is disabled while HEAD is detached. Checkout or create a branch first.");
              return;
            }
            await runRepoMutation("pull_repo", {}, "Pulled upstream changes");
          });
        }}
        onPush={() => {
          void runCommandAction("push", async () => {
            if (detachedHead) {
              setStatus("Push is disabled while HEAD is detached. Checkout or create a branch first.");
              return;
            }
            await runRepoMutation("push_repo", {}, "Pushed branch");
          });
        }}
        onStash={() => {
          void runCommandAction("stash", async () => {
            await runRepoMutation("stash_changes", {}, "Stashed working tree");
          });
        }}
        onPopStash={() => {
          void runCommandAction("pop", async () => {
            await runRepoMutation("pop_stash", {}, "Applied latest stash");
          });
        }}
        onStageAll={() => {
          void runCommandAction("stage", async () => {
            await runRepoMutation("stage_all_changes", {}, "Staged all changes");
          });
        }}
        activeCommandAction={activeCommandAction}
        onCheckoutBranch={(branchName) => {
          void runRepoMutation("checkout_branch", { branchName }, `Checked out ${branchName}`);
        }}
        onCreateBranch={(branchName) => {
          void createBranch(branchName);
        }}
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
        onCreateBranchFromCommit={(commitHash) => {
          void createBranchFromCommit(commitHash);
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
        onStageFile={(filePath) => {
          void runRepoMutation("stage_file_change", { filePath }, `Staged ${filePath}`);
        }}
        onStagePaths={(filePaths) => {
          void runRepoBatchMutation(
            "stage_file_change",
            filePaths,
            `Staged ${filePaths.length} ${filePaths.length === 1 ? "path" : "paths"}`,
          );
        }}
        onUnstageFile={(filePath) => {
          void runRepoMutation("unstage_file_change", { filePath }, `Unstaged ${filePath}`);
        }}
        onUnstagePaths={(filePaths) => {
          void runRepoBatchMutation(
            "unstage_file_change",
            filePaths,
            `Unstaged ${filePaths.length} ${filePaths.length === 1 ? "path" : "paths"}`,
          );
        }}
        onDiscardPaths={(filePaths) => {
          void runRepoBatchMutation(
            "discard_path_change",
            filePaths,
            `Discarded ${filePaths.length} ${filePaths.length === 1 ? "path" : "paths"}`,
          );
        }}
        onIgnorePath={(filePath) => {
          void runRepoMutation("ignore_path_change", { filePath }, `Ignored ${filePath}`);
        }}
        isDetachedHead={detachedHead}
      />

      <footer className="statusBar">
        <span className="statusBarPath" title={activeTab?.path ?? ""}>
          {activeTab?.path ?? ""}
        </span>
        <span className="statusBarMessage">{status}</span>
      </footer>

      {showSettingsModal ? (
        <SettingsModal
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
        showAboutModal={showAboutModal}
        profileForm={profileForm}
        cloneUrl={cloneUrl}
        cloneParent={cloneParent}
        cloneFolderName={cloneFolderName}
        createParent={createParent}
        createFolderName={createFolderName}
        savingProfiles={savingProfiles}
        repoLoadingOverlay={repoLoadingOverlay}
        activeConflict={activeConflict}
        onCloseProfileModal={() => setShowProfileModal(false)}
        onCloseCloneModal={() => setShowCloneModal(false)}
        onCloseCreateModal={() => setShowCreateModal(false)}
        onCloseAboutModal={() => setShowAboutModal(false)}
        onProfileFormChange={setProfileForm}
        onCloneUrlChange={(nextUrl) => {
          setCloneUrl(nextUrl);
          if (!cloneFolderName.trim()) {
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
        onSaveConflictDraft={() => {
          void saveConflictResolution(false);
        }}
        onMarkConflictResolved={() => {
          void saveConflictResolution(true);
        }}
        onApplyConflictChoice={applyConflictChoice}
        onUpdateConflictResult={updateConflictResult}
      />

      <ToastContainer toasts={toasts} onRemove={removeToast} />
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
