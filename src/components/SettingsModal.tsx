import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useMemo, useState } from "react";
import type {
  AppPreferences,
  GitHost,
  GitKrakenImportPreview,
  GitKrakenImportSelection,
  IntegrationInput,
  IntegrationProvider,
  ProfileInput,
  ProfileSshInput,
  ProviderIntegration,
  Profile,
} from "../types";

const hostLabels: Record<GitHost, string> = {
  GitHub: "GitHub",
  GitLab: "GitLab",
  SelfHostedGitLab: "Self-hosted GitLab",
  GenericGit: "Generic Git",
};

type SettingsSection = "general" | "profiles" | "ssh" | "integrations" | "import";

interface SettingsModalProps {
  preferences: AppPreferences;
  profiles: Profile[];
  activeProfile: Profile | null;
  savingPreferences: boolean;
  savingProfiles: boolean;
  savingSsh: boolean;
  savingIntegrations: boolean;
  loadingPreview: boolean;
  applyingImport: boolean;
  preview: GitKrakenImportPreview | null;
  onClose: () => void;
  onSavePreferences: (preferences: AppPreferences) => void;
  onCreateProfile: (input: ProfileInput) => void;
  onUpdateProfile: (profileId: string, input: ProfileInput) => void;
  onDeleteProfile: (profileId: string) => void;
  onSelectProfile: (profileId: string) => void;
  onSaveProfileSsh: (profileId: string, input: ProfileSshInput) => void;
  onGenerateProfileSshKey: (profileId: string) => void;
  onUpdateIntegration: (profileId: string, input: IntegrationInput) => void;
  onDisconnectIntegration: (profileId: string, provider: IntegrationProvider) => void;
  onLoadPreview: () => void;
  onApplyImport: (profiles: GitKrakenImportSelection[]) => void;
}

const emptyProfileDraft: ProfileInput = {
  name: "",
  host: "GitHub",
  host_domain: "",
  author_name: "",
  author_email: "",
  ssh_command: "",
};

const emptySshDraft: ProfileSshInput = {
  use_ssh_agent: true,
  ssh_private_key_path: "",
  ssh_public_key_path: "",
  use_git_credential_manager: false,
};

const integrationProviders: IntegrationProvider[] = [
  "GitHub",
  "GitHubEnterprise",
  "GitLab",
  "GitLabSelfManaged",
  "Bitbucket",
  "BitbucketDataCenter",
  "AzureDevOps",
  "JiraCloud",
  "JiraDataCenter",
  "Trello",
];

const integrationLabels: Record<IntegrationProvider, string> = {
  GitHub: "GitHub",
  GitHubEnterprise: "GitHub Enterprise Server",
  GitLab: "GitLab",
  GitLabSelfManaged: "GitLab Self-Managed",
  Bitbucket: "Bitbucket",
  BitbucketDataCenter: "Bitbucket Data Center",
  AzureDevOps: "Azure DevOps",
  JiraCloud: "Jira Cloud",
  JiraDataCenter: "Jira Data Center",
  Trello: "Trello",
};

export function SettingsModal({
  preferences,
  profiles,
  activeProfile,
  savingPreferences,
  savingProfiles,
  savingSsh,
  savingIntegrations,
  loadingPreview,
  applyingImport,
  preview,
  onClose,
  onSavePreferences,
  onCreateProfile,
  onUpdateProfile,
  onDeleteProfile,
  onSelectProfile,
  onSaveProfileSsh,
  onGenerateProfileSshKey,
  onUpdateIntegration,
  onDisconnectIntegration,
  onLoadPreview,
  onApplyImport,
}: SettingsModalProps) {
  const [activeSection, setActiveSection] = useState<SettingsSection>("general");
  const [draftPreferences, setDraftPreferences] = useState<AppPreferences>(preferences);
  const [draftProfiles, setDraftProfiles] = useState<GitKrakenImportSelection[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(
    activeProfile?.id ?? profiles[0]?.id ?? null,
  );
  const [profileDraft, setProfileDraft] = useState<ProfileInput>(emptyProfileDraft);
  const [sshDraft, setSshDraft] = useState<ProfileSshInput>(emptySshDraft);
  const [selectedIntegrationProvider, setSelectedIntegrationProvider] =
    useState<IntegrationProvider>("GitHub");
  const [integrationDraft, setIntegrationDraft] = useState<IntegrationInput>({
    provider: "GitHub",
    base_url: defaultIntegrationBaseUrl("GitHub"),
    account_label: "",
    username: "",
    access_token: "",
  });

  useEffect(() => {
    setDraftPreferences(preferences);
  }, [preferences]);

  useEffect(() => {
    const availableProfileIds = new Set(profiles.map((profile) => profile.id));
    if (selectedProfileId && availableProfileIds.has(selectedProfileId)) {
      return;
    }

    setSelectedProfileId(activeProfile?.id ?? profiles[0]?.id ?? null);
  }, [activeProfile?.id, profiles, selectedProfileId]);

  useEffect(() => {
    const selectedProfile =
      profiles.find((profile) => profile.id === selectedProfileId) ?? null;

    if (!selectedProfile) {
      setProfileDraft(emptyProfileDraft);
      return;
    }

    setProfileDraft({
      name: selectedProfile.name,
      host: selectedProfile.host,
      host_domain: selectedProfile.host_domain,
      author_name: selectedProfile.author_name,
      author_email: selectedProfile.author_email,
      ssh_command: selectedProfile.ssh_command,
    });
  }, [profiles, selectedProfileId]);

  useEffect(() => {
    if (!activeProfile) {
      setSshDraft(emptySshDraft);
      return;
    }

    setSshDraft({
      use_ssh_agent: activeProfile.use_ssh_agent,
      ssh_private_key_path: activeProfile.ssh_private_key_path,
      ssh_public_key_path: activeProfile.ssh_public_key_path,
      use_git_credential_manager: activeProfile.use_git_credential_manager,
    });
  }, [activeProfile]);

  useEffect(() => {
    const integration = activeProfile
      ? resolveIntegration(activeProfile, selectedIntegrationProvider)
      : createEmptyIntegration(selectedIntegrationProvider);

    setIntegrationDraft({
      provider: selectedIntegrationProvider,
      base_url: integration.base_url || defaultIntegrationBaseUrl(selectedIntegrationProvider),
      account_label: integration.account_label,
      username: integration.username,
      access_token: integration.access_token,
    });
  }, [activeProfile, selectedIntegrationProvider]);

  useEffect(() => {
    if (!preview) {
      setDraftProfiles([]);
      return;
    }

    setDraftProfiles(
      preview.profiles.map((profile) => ({
        source_ref: profile.source_ref,
        selected: true,
        name: profile.name,
        host: profile.host,
        host_domain: profile.host_domain,
        author_name: profile.author_name,
        author_email: profile.author_email,
        repos: profile.repo_paths.map((path) => ({
          path,
          selected: true,
        })),
      })),
    );
  }, [preview]);

  const importSummary = useMemo(() => {
    const selectedProfiles = draftProfiles.filter((profile) => profile.selected).length;
    const selectedRepos = draftProfiles.reduce((total, profile) => {
      if (!profile.selected) {
        return total;
      }
      return total + profile.repos.filter((repo) => repo.selected).length;
    }, 0);

    return {
      selectedProfiles,
      selectedRepos,
    };
  }, [draftProfiles]);

  function updateImportProfile(
    sourceRef: string,
    updater: (profile: GitKrakenImportSelection) => GitKrakenImportSelection,
  ) {
    setDraftProfiles((current) =>
      current.map((profile) =>
        profile.source_ref === sourceRef ? updater(profile) : profile,
      ),
    );
  }

  function renderGeneralSection() {
    return (
      <>
        <div className="settingsHeader">
          <div>
            <div className="sectionTitle">Preferences</div>
            <h3>General</h3>
            <p>
              Persisted desktop defaults for graph loading, fetch behavior, and repository creation.
            </p>
          </div>
        </div>

        <div className="settingsSectionBody">
          <div className="fieldGrid">
            <label>
              <span>Auto-fetch interval</span>
              <input
                type="number"
                min="0"
                max="60"
                value={draftPreferences.auto_fetch_interval_minutes}
                onChange={(event) =>
                  setDraftPreferences((current) => ({
                    ...current,
                    auto_fetch_interval_minutes: Number(event.target.value || 0),
                  }))
                }
              />
              <small>In minutes. `0` disables automatic fetch for now.</small>
            </label>

            <label>
              <span>Initial commits in graph</span>
              <input
                type="number"
                min="50"
                max="5000"
                step="50"
                value={draftPreferences.graph_commit_limit}
                onChange={(event) =>
                  setDraftPreferences((current) => ({
                    ...current,
                    graph_commit_limit: Number(event.target.value || 250),
                  }))
                }
              />
              <small>Controls how many commits HydraGit loads into the graph initially.</small>
            </label>

            <label className="fieldSpan">
              <span>Default branch name</span>
              <input
                value={draftPreferences.default_branch_name}
                onChange={(event) =>
                  setDraftPreferences((current) => ({
                    ...current,
                    default_branch_name: event.target.value,
                  }))
                }
              />
              <small>Used when initializing new repositories from HydraGit.</small>
            </label>
          </div>

          <div className="settingsToggleList">
            <label className="settingsToggleRow">
              <div>
                <strong>Auto-prune on fetch</strong>
                <span>Prunes deleted remote refs whenever you fetch from the UI.</span>
              </div>
              <input
                type="checkbox"
                checked={draftPreferences.auto_prune}
                onChange={(event) =>
                  setDraftPreferences((current) => ({
                    ...current,
                    auto_prune: event.target.checked,
                  }))
                }
              />
            </label>

            <label className="settingsToggleRow">
              <div>
                <strong>Lazy load graph</strong>
                <span>Keeps the commit graph lighter on larger repositories.</span>
              </div>
              <input
                type="checkbox"
                checked={draftPreferences.lazy_load_graph}
                onChange={(event) =>
                  setDraftPreferences((current) => ({
                    ...current,
                    lazy_load_graph: event.target.checked,
                  }))
                }
              />
            </label>

            <label className="settingsToggleRow">
              <div>
                <strong>Remember tabs</strong>
                <span>Keep profile-specific tabs persisted between app launches.</span>
              </div>
              <input
                type="checkbox"
                checked={draftPreferences.remember_tabs}
                onChange={(event) =>
                  setDraftPreferences((current) => ({
                    ...current,
                    remember_tabs: event.target.checked,
                  }))
                }
              />
            </label>
          </div>
        </div>

        <div className="modalActions">
          <button className="secondaryButton" type="button" onClick={onClose}>
            Close
          </button>
          <button
            className="primaryButton"
            type="button"
            onClick={() => onSavePreferences(draftPreferences)}
            disabled={savingPreferences || !draftPreferences.default_branch_name.trim()}
          >
            {savingPreferences ? "Saving..." : "Save Preferences"}
          </button>
        </div>
      </>
    );
  }

  function renderProfilesSection() {
    const selectedProfile =
      profiles.find((profile) => profile.id === selectedProfileId) ?? null;
    const creatingNewProfile = selectedProfile == null;

    return (
      <>
        <div className="settingsHeader">
          <div>
            <div className="sectionTitle">Identity</div>
            <h3>Profiles</h3>
            <p>
              Manage Git identities, provider settings, and profile-scoped workspaces from one
              place.
            </p>
          </div>
          <button
            className="primaryButton"
            type="button"
            onClick={() => {
              setSelectedProfileId(null);
              setProfileDraft(emptyProfileDraft);
            }}
          >
            New Profile
          </button>
        </div>

        <div className="settingsSectionBody settingsProfilesLayout">
          <div className="settingsProfileList">
            <div className="sectionTitle">My Profiles</div>
            {profiles.length === 0 ? (
              <div className="settingsEmptyState">
                <h4>No profiles yet</h4>
                <p>Create the first profile to start separating repositories and Git identities.</p>
              </div>
            ) : (
              profiles.map((profile) => {
                const isSelected = profile.id === selectedProfileId;
                const isActive = profile.id === activeProfile?.id;

                return (
                  <button
                    key={profile.id}
                    className={`settingsProfileRow ${isSelected ? "isSelected" : ""}`}
                    type="button"
                    onClick={() => setSelectedProfileId(profile.id)}
                  >
                    <div>
                      <strong>{profile.name}</strong>
                      <span>
                        {hostLabels[profile.host]}
                        {profile.host_domain ? ` · ${profile.host_domain}` : ""}
                      </span>
                    </div>
                    <div className="settingsProfileRowMeta">
                      <span>{profile.tabs.length} tabs</span>
                      {isActive ? <span className="settingsActiveBadge">Active</span> : null}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="newTabInfoCard settingsProfileCard">
            <div className="settingsProfileEditorHeader">
              <div>
                <h3>{creatingNewProfile ? "Create Profile" : profileDraft.name || "Edit Profile"}</h3>
                <p>
                  {creatingNewProfile
                    ? "Set up a new Git identity and isolated tab workspace."
                    : "Update the identity and provider details used by this profile."}
                </p>
              </div>
              {!creatingNewProfile && selectedProfile && selectedProfile.id !== activeProfile?.id ? (
                <button
                  className="secondaryButton"
                  type="button"
                  onClick={() => onSelectProfile(selectedProfile.id)}
                  disabled={savingProfiles}
                >
                  Set Active
                </button>
              ) : null}
            </div>

            <div className="settingsProfileGrid">
              {!creatingNewProfile && selectedProfile ? (
                <>
                  <div>
                    <span className="sectionTitle">Open tabs</span>
                    <strong>{selectedProfile.tabs.length}</strong>
                  </div>
                  <div>
                    <span className="sectionTitle">Source</span>
                    <strong>{selectedProfile.source === "gitkraken" ? "Imported" : "Manual"}</strong>
                  </div>
                </>
              ) : null}
            </div>

            <div className="fieldGrid">
              <label>
                <span>Profile name</span>
                <input
                  value={profileDraft.name}
                  onChange={(event) =>
                    setProfileDraft((current) => ({ ...current, name: event.target.value }))
                  }
                />
              </label>
              <label>
                <span>Provider</span>
                <select
                  value={profileDraft.host}
                  onChange={(event) =>
                    setProfileDraft((current) => ({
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
              {(profileDraft.host === "SelfHostedGitLab" || profileDraft.host === "GenericGit") ? (
                <label className="fieldSpan">
                  <span>Host domain</span>
                  <input
                    value={profileDraft.host_domain}
                    onChange={(event) =>
                      setProfileDraft((current) => ({
                        ...current,
                        host_domain: event.target.value,
                      }))
                    }
                    placeholder="git.company.internal"
                  />
                </label>
              ) : null}
              <label>
                <span>Author name</span>
                <input
                  value={profileDraft.author_name}
                  onChange={(event) =>
                    setProfileDraft((current) => ({
                      ...current,
                      author_name: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                <span>Author email</span>
                <input
                  value={profileDraft.author_email}
                  onChange={(event) =>
                    setProfileDraft((current) => ({
                      ...current,
                      author_email: event.target.value,
                    }))
                  }
                />
              </label>
            </div>

            <div className="modalActions">
              <button className="secondaryButton" type="button" onClick={onClose}>
                Close
              </button>
              {!creatingNewProfile && selectedProfile ? (
                <button
                  className="secondaryButton dangerButton"
                  type="button"
                  onClick={() => {
                    if (window.confirm(`Delete profile "${selectedProfile.name}"?`)) {
                      onDeleteProfile(selectedProfile.id);
                    }
                  }}
                  disabled={savingProfiles}
                >
                  Delete Profile
                </button>
              ) : (
                <button
                  className="secondaryButton"
                  type="button"
                  onClick={() => {
                    if (activeProfile) {
                      setSelectedProfileId(activeProfile.id);
                    }
                    setProfileDraft(emptyProfileDraft);
                  }}
                  disabled={savingProfiles || profiles.length === 0}
                >
                  Cancel
                </button>
              )}

              <button
                className="primaryButton"
                type="button"
                onClick={() => {
                  if (creatingNewProfile) {
                    onCreateProfile(profileDraft);
                    return;
                  }

                  if (selectedProfile) {
                    onUpdateProfile(selectedProfile.id, profileDraft);
                  }
                }}
                disabled={savingProfiles || !profileDraft.name.trim()}
              >
                {savingProfiles
                  ? "Saving..."
                  : creatingNewProfile
                    ? "Create Profile"
                    : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      </>
    );
  }

  async function browseSshKey(kind: "private" | "public") {
    const selected = await open({ directory: false, multiple: false });
    if (!selected || Array.isArray(selected)) {
      return;
    }

    setSshDraft((current) => ({
      ...current,
      [kind === "private" ? "ssh_private_key_path" : "ssh_public_key_path"]: selected,
    }));
  }

  function renderSshSection() {
    const profile = activeProfile;
    const effectiveCommand = profile?.ssh_command.trim()
      ? profile.ssh_command.trim()
      : sshDraft.use_ssh_agent
        ? "ssh"
        : sshDraft.ssh_private_key_path.trim()
          ? `ssh -i "${sshDraft.ssh_private_key_path}" -o IdentitiesOnly=yes`
          : "System default SSH behavior";

    return (
      <>
        <div className="settingsHeader">
          <div>
            <div className="sectionTitle">Transport</div>
            <h3>SSH</h3>
            <p>
              Configure the active profile’s SSH behavior, key paths, and the command HydraGit will
              use for Git operations.
            </p>
          </div>
        </div>

        <div className="settingsSectionBody">
          {!profile ? (
            <div className="settingsEmptyState">
              <h4>No active profile</h4>
              <p>Select or create a profile first, then configure its SSH behavior here.</p>
            </div>
          ) : (
            <>
              <div className="newTabInfoCard settingsProfileCard">
                <h3>{profile.name}</h3>
                <p>{hostLabels[profile.host]}</p>
                <div className="settingsToggleList">
                  <label className="settingsToggleRow">
                    <div>
                      <strong>Use local SSH agent</strong>
                      <span>Let the system agent provide identities instead of forcing a key file.</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={sshDraft.use_ssh_agent}
                      onChange={(event) =>
                        setSshDraft((current) => ({
                          ...current,
                          use_ssh_agent: event.target.checked,
                        }))
                      }
                    />
                  </label>

                  <label className="settingsToggleRow">
                    <div>
                      <strong>Use Git credential manager</strong>
                      <span>Persist this preference for future HTTPS and integration flows.</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={sshDraft.use_git_credential_manager}
                      onChange={(event) =>
                        setSshDraft((current) => ({
                          ...current,
                          use_git_credential_manager: event.target.checked,
                        }))
                      }
                    />
                  </label>
                </div>
              </div>

              <div className="fieldGrid">
                <label>
                  <span>SSH private key</span>
                  <div className="settingsBrowseField">
                    <input
                      value={sshDraft.ssh_private_key_path}
                      onChange={(event) =>
                        setSshDraft((current) => ({
                          ...current,
                          ssh_private_key_path: event.target.value,
                        }))
                      }
                      placeholder="/Users/you/.ssh/id_ed25519"
                    />
                    <button
                      className="secondaryButton"
                      type="button"
                      onClick={() => {
                        void browseSshKey("private");
                      }}
                    >
                      Browse
                    </button>
                  </div>
                </label>
                <label>
                  <span>SSH public key</span>
                  <div className="settingsBrowseField">
                    <input
                      value={sshDraft.ssh_public_key_path}
                      onChange={(event) =>
                        setSshDraft((current) => ({
                          ...current,
                          ssh_public_key_path: event.target.value,
                        }))
                      }
                      placeholder="/Users/you/.ssh/id_ed25519.pub"
                    />
                    <button
                      className="secondaryButton"
                      type="button"
                      onClick={() => {
                        void browseSshKey("public");
                      }}
                    >
                      Browse
                    </button>
                  </div>
                </label>
              </div>

              <div className="newTabInfoCard settingsSshCommandCard">
                <div className="sectionTitle">Effective SSH Command</div>
                <code>{effectiveCommand}</code>
                <p>
                  Existing manual `ssh_command` overrides still take precedence until this profile’s
                  SSH settings are saved here.
                </p>
              </div>
            </>
          )}
        </div>

        <div className="modalActions">
          <button className="secondaryButton" type="button" onClick={onClose}>
            Close
          </button>
          {profile ? (
            <button
              className="secondaryButton"
              type="button"
              onClick={() => onGenerateProfileSshKey(profile.id)}
              disabled={savingSsh}
            >
              Generate Keypair
            </button>
          ) : null}
          <button
            className="primaryButton"
            type="button"
            onClick={() => {
              if (profile) {
                onSaveProfileSsh(profile.id, sshDraft);
              }
            }}
            disabled={savingSsh || !profile}
          >
            {savingSsh ? "Saving..." : "Save SSH Settings"}
          </button>
        </div>
      </>
    );
  }

  function renderIntegrationsSection() {
    const profile = activeProfile;
    const selectedIntegration = profile
      ? resolveIntegration(profile, selectedIntegrationProvider)
      : createEmptyIntegration(selectedIntegrationProvider);
    const needsBaseUrl = requiresCustomBaseUrl(selectedIntegrationProvider);
    const canConnect =
      !!profile &&
      (!!integrationDraft.account_label.trim() || !!integrationDraft.username.trim()) &&
      !!integrationDraft.access_token.trim() &&
      (!needsBaseUrl || !!integrationDraft.base_url.trim());

    return (
      <>
        <div className="settingsHeader">
          <div>
            <div className="sectionTitle">Connected Services</div>
            <h3>Integrations</h3>
            <p>
              Store provider connection details per profile so GitHub, GitLab, Bitbucket, Azure,
              Jira, and Trello contexts stay separated.
            </p>
          </div>
        </div>

        <div className="settingsSectionBody settingsIntegrationsLayout">
          <div className="settingsIntegrationList">
            {integrationProviders.map((provider) => {
              const integration = profile
                ? resolveIntegration(profile, provider)
                : createEmptyIntegration(provider);

              return (
                <button
                  key={provider}
                  className={`settingsIntegrationRow ${selectedIntegrationProvider === provider ? "isSelected" : ""}`}
                  type="button"
                  onClick={() => setSelectedIntegrationProvider(provider)}
                >
                  <div>
                    <strong>{integrationLabels[provider]}</strong>
                    <span>
                      {integration.connected
                        ? integration.account_label || integration.username || "Connected"
                        : "Not connected"}
                    </span>
                  </div>
                  <span className={`settingsConnectionBadge ${integration.connected ? "isConnected" : ""}`}>
                    {integration.connected ? "Connected" : "Offline"}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="newTabInfoCard settingsProfileCard">
            <div className="settingsProfileEditorHeader">
              <div>
                <h3>{integrationLabels[selectedIntegrationProvider]}</h3>
                <p>
                  {selectedIntegration.connected
                    ? "This provider is currently connected for the active profile."
                    : "Configure a provider account for the active profile."}
                </p>
              </div>
              {selectedIntegration.connected ? (
                <span className="settingsConnectionBadge isConnected">Connected</span>
              ) : null}
            </div>

            {!profile ? (
              <div className="settingsEmptyState">
                <h4>No active profile</h4>
                <p>Create or select a profile before configuring provider integrations.</p>
              </div>
            ) : (
              <>
                <div className="fieldGrid">
                  <label className={needsBaseUrl ? "" : "fieldSpan"}>
                    <span>Account label</span>
                    <input
                      value={integrationDraft.account_label}
                      onChange={(event) =>
                        setIntegrationDraft((current) => ({
                          ...current,
                          account_label: event.target.value,
                        }))
                      }
                      placeholder="Victor Xirau"
                    />
                  </label>
                  {needsBaseUrl ? (
                    <label>
                      <span>Base URL</span>
                      <input
                        value={integrationDraft.base_url}
                        onChange={(event) =>
                          setIntegrationDraft((current) => ({
                            ...current,
                            base_url: event.target.value,
                          }))
                        }
                        placeholder={defaultIntegrationBaseUrl(selectedIntegrationProvider) || "https://git.company.internal"}
                      />
                    </label>
                  ) : null}
                  <label className={needsBaseUrl ? "" : "fieldSpan"}>
                    <span>Username or handle</span>
                    <input
                      value={integrationDraft.username}
                      onChange={(event) =>
                        setIntegrationDraft((current) => ({
                          ...current,
                          username: event.target.value,
                        }))
                      }
                      placeholder="vxirau"
                    />
                  </label>
                  <label className="fieldSpan">
                    <span>Personal access token</span>
                    <input
                      type="password"
                      value={integrationDraft.access_token}
                      onChange={(event) =>
                        setIntegrationDraft((current) => ({
                          ...current,
                          access_token: event.target.value,
                        }))
                      }
                      placeholder="Paste a token for this provider"
                    />
                    <small>
                      Stored locally for now. A later pass can move this into the macOS keychain.
                    </small>
                  </label>
                </div>

                <div className="newTabInfoCard settingsIntegrationMetaCard">
                  <div className="sectionTitle">Scope</div>
                  <p>
                    This connection belongs only to <strong>{profile.name}</strong>. Switching
                    profiles will switch provider accounts with it.
                  </p>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="modalActions">
          <button className="secondaryButton" type="button" onClick={onClose}>
            Close
          </button>
          {profile && selectedIntegration.connected ? (
            <button
              className="secondaryButton dangerButton"
              type="button"
              onClick={() => onDisconnectIntegration(profile.id, selectedIntegrationProvider)}
              disabled={savingIntegrations}
            >
              Disconnect
            </button>
          ) : null}
          <button
            className="primaryButton"
            type="button"
            onClick={() => {
              if (profile) {
                onUpdateIntegration(profile.id, integrationDraft);
              }
            }}
            disabled={savingIntegrations || !canConnect}
          >
            {savingIntegrations
              ? "Saving..."
              : selectedIntegration.connected
                ? "Update Connection"
                : "Connect"}
          </button>
        </div>
      </>
    );
  }

  function renderImportSection() {
    return (
      <>
        <div className="settingsHeader">
          <div>
            <div className="sectionTitle">Import</div>
            <h3>GitKraken</h3>
            <p>
              Scan local GitKraken workspace metadata, review what HydraGit found, then customize
              exactly which workspaces and repositories should become profile-scoped tabs.
            </p>
          </div>
          <button
            className="primaryButton"
            type="button"
            onClick={onLoadPreview}
            disabled={loadingPreview || applyingImport}
          >
            {loadingPreview
              ? "Scanning GitKraken..."
              : preview
                ? "Refresh Preview"
                : "Scan GitKraken"}
          </button>
        </div>

        {!preview && !loadingPreview ? (
          <div className="settingsEmptyState">
            <h4>Import preview required</h4>
            <p>
              Run a scan first. HydraGit will not import anything until you confirm the reviewed
              selection from this screen.
            </p>
          </div>
        ) : null}

        {loadingPreview ? (
          <div className="settingsEmptyState">
            <h4>Inspecting GitKraken data</h4>
            <p>Reading local workspaces, resolving repository paths, and building the import preview.</p>
          </div>
        ) : null}

        {preview ? (
          <div className="settingsReview">
            <div className="settingsReviewList">
              {draftProfiles.map((profile) => (
                <article key={profile.source_ref} className="importProfileCard">
                  <div className="importProfileHeader">
                    <label className="importToggle">
                      <input
                        type="checkbox"
                        checked={profile.selected}
                        onChange={(event) =>
                          updateImportProfile(profile.source_ref, (current) => ({
                            ...current,
                            selected: event.target.checked,
                          }))
                        }
                      />
                      <span>Import this workspace</span>
                    </label>
                    <div className="newTabBadge">
                      {profile.repos.filter((repo) => repo.selected).length} repos
                    </div>
                  </div>

                  <div className="fieldGrid importFieldGrid">
                    <label>
                      <span>HydraGit profile name</span>
                      <input
                        value={profile.name}
                        onChange={(event) =>
                          updateImportProfile(profile.source_ref, (current) => ({
                            ...current,
                            name: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label>
                      <span>Provider</span>
                      <select
                        value={profile.host}
                        onChange={(event) =>
                          updateImportProfile(profile.source_ref, (current) => ({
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
                    {(profile.host === "SelfHostedGitLab" || profile.host === "GenericGit") ? (
                      <label className="fieldSpan">
                        <span>Host domain</span>
                        <input
                          value={profile.host_domain}
                          onChange={(event) =>
                            updateImportProfile(profile.source_ref, (current) => ({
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
                        value={profile.author_name}
                        onChange={(event) =>
                          updateImportProfile(profile.source_ref, (current) => ({
                            ...current,
                            author_name: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label>
                      <span>Author email</span>
                      <input
                        value={profile.author_email}
                        onChange={(event) =>
                          updateImportProfile(profile.source_ref, (current) => ({
                            ...current,
                            author_email: event.target.value,
                          }))
                        }
                      />
                    </label>
                  </div>

                  <div className="importRepoList">
                    <div className="sectionTitle">Repositories</div>
                    {profile.repos.map((repo) => (
                      <label key={repo.path} className="importRepoRow">
                        <input
                          type="checkbox"
                          checked={repo.selected}
                          onChange={(event) =>
                            updateImportProfile(profile.source_ref, (current) => ({
                              ...current,
                              repos: current.repos.map((item) =>
                                item.path === repo.path
                                  ? { ...item, selected: event.target.checked }
                                  : item,
                              ),
                            }))
                          }
                        />
                        <div>
                          <strong>{repoNameFromPath(repo.path)}</strong>
                          <span>{repo.path}</span>
                        </div>
                      </label>
                    ))}
                  </div>
                </article>
              ))}
            </div>

            <aside className="settingsSummary">
              <div className="newTabInfoCard">
                <h3>Import Summary</h3>
                <p>{importSummary.selectedProfiles} workspaces selected</p>
                <p>{importSummary.selectedRepos} repositories selected</p>
              </div>

              <div className="newTabInfoCard">
                <h3>Source Scope</h3>
                <p>
                  Only GitKraken is supported here right now. More client importers will land under this
                  same section later.
                </p>
              </div>

              <div className="newTabInfoCard">
                <h3>Skipped Paths</h3>
                <p>
                  {preview.skipped_paths.length > 0
                    ? `${preview.skipped_paths.length} entries were not valid Git working trees and will stay out of the import.`
                    : "No invalid paths were detected in the preview."}
                </p>
                {preview.skipped_paths.length > 0 ? (
                  <div className="importSkippedList">
                    {preview.skipped_paths.slice(0, 8).map((path) => (
                      <code key={path}>{path}</code>
                    ))}
                  </div>
                ) : null}
              </div>
            </aside>
          </div>
        ) : null}

        <div className="modalActions">
          <button className="secondaryButton" type="button" onClick={onClose}>
            Close
          </button>
          <button
            className="primaryButton"
            type="button"
            onClick={() => onApplyImport(draftProfiles)}
            disabled={
              !preview ||
              applyingImport ||
              importSummary.selectedProfiles === 0 ||
              importSummary.selectedRepos === 0
            }
          >
            {applyingImport ? "Importing..." : "Import Selected"}
          </button>
        </div>
      </>
    );
  }

  return (
    <div className="modalBackdrop" onClick={onClose}>
      <div className="settingsModal" onClick={(event) => event.stopPropagation()}>
        <aside className="settingsSidebar">
          <div>
            <div className="sectionTitle">Settings</div>
            <h2>Preferences</h2>
            <p>Configure HydraGit defaults, inspect the current identity, and manage client imports.</p>
          </div>

          <button
            className={`settingsNavItem ${activeSection === "general" ? "isActive" : ""}`}
            type="button"
            onClick={() => setActiveSection("general")}
          >
            <strong>General</strong>
            <span>Desktop behavior and Git defaults</span>
          </button>

          <button
            className={`settingsNavItem ${activeSection === "profiles" ? "isActive" : ""}`}
            type="button"
            onClick={() => setActiveSection("profiles")}
          >
            <strong>Profiles</strong>
            <span>Current identity and workspace context</span>
          </button>

          <button
            className={`settingsNavItem ${activeSection === "ssh" ? "isActive" : ""}`}
            type="button"
            onClick={() => setActiveSection("ssh")}
          >
            <strong>SSH</strong>
            <span>Keys, agent usage, and transport defaults</span>
          </button>

          <button
            className={`settingsNavItem ${activeSection === "integrations" ? "isActive" : ""}`}
            type="button"
            onClick={() => setActiveSection("integrations")}
          >
            <strong>Integrations</strong>
            <span>Provider accounts and hosted service connections</span>
          </button>

          <button
            className={`settingsNavItem ${activeSection === "import" ? "isActive" : ""}`}
            type="button"
            onClick={() => setActiveSection("import")}
          >
            <strong>Import</strong>
            <span>Bring in workspaces from other clients</span>
          </button>
        </aside>

        <section className="settingsContent">
          {activeSection === "general" ? renderGeneralSection() : null}
          {activeSection === "profiles" ? renderProfilesSection() : null}
          {activeSection === "ssh" ? renderSshSection() : null}
          {activeSection === "integrations" ? renderIntegrationsSection() : null}
          {activeSection === "import" ? renderImportSection() : null}
        </section>
      </div>
    </div>
  );
}

function repoNameFromPath(path: string) {
  const parts = path.replace(/\/$/, "").split("/");
  return parts[parts.length - 1] || path;
}

function requiresCustomBaseUrl(provider: IntegrationProvider) {
  return provider === "GitHubEnterprise" || provider === "GitLabSelfManaged" || provider === "BitbucketDataCenter" || provider === "JiraDataCenter";
}

function defaultIntegrationBaseUrl(provider: IntegrationProvider) {
  switch (provider) {
    case "GitHub":
      return "https://github.com";
    case "GitLab":
      return "https://gitlab.com";
    case "Bitbucket":
      return "https://bitbucket.org";
    case "AzureDevOps":
      return "https://dev.azure.com";
    case "JiraCloud":
      return "https://your-domain.atlassian.net";
    case "Trello":
      return "https://trello.com";
    default:
      return "";
  }
}

function createEmptyIntegration(provider: IntegrationProvider): ProviderIntegration {
  return {
    provider,
    connected: false,
    base_url: defaultIntegrationBaseUrl(provider),
    account_label: "",
    username: "",
    access_token: "",
  };
}

function resolveIntegration(profile: Profile, provider: IntegrationProvider): ProviderIntegration {
  return profile.integrations.find((integration) => integration.provider === provider) ?? createEmptyIntegration(provider);
}
