import { useEffect, useState } from "react";
import { ImportSettingsSection } from "../imports/ImportSettingsSection";
import type {
  AppPreferences,
  ImportPreview,
  ImportRequest,
  ImportSourceInfo,
  IntegrationInput,
  IntegrationProvider,
  Profile,
  ProfileInput,
  ProfileSshInput,
} from "../../types";
import { GeneralSettingsSection } from "./GeneralSettingsSection";
import { IntegrationsSettingsSection } from "./IntegrationsSettingsSection";
import { ProfilesSettingsSection } from "./ProfilesSettingsSection";
import { SettingsSidebarNav } from "./SettingsSidebarNav";
import { SshSettingsSection } from "./SshSettingsSection";
import {
  createEmptyIntegration,
  defaultIntegrationBaseUrl,
  resolveIntegration,
  type SettingsSection,
} from "./settingsShared";

interface SettingsModalProps {
  preferences: AppPreferences;
  profiles: Profile[];
  activeProfile: Profile | null;
  savingPreferences: boolean;
  savingProfiles: boolean;
  savingSsh: boolean;
  savingIntegrations: boolean;
  resettingData: boolean;
  loadingImportSourceKey: string | null;
  applyingImports: boolean;
  importSources: ImportSourceInfo[];
  importPreviews: Record<string, ImportPreview | undefined>;
  importPreviewErrors: Record<string, string | null | undefined>;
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
  onLoadPreview: (sourceKey: string) => void;
  onApplyImports: (imports: ImportRequest[]) => void;
  onResetAllData: () => void;
}

const emptyProfileDraft: ProfileInput = {
  name: "",
  profile_avatar_path: "",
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

export function SettingsModal({
  preferences,
  profiles,
  activeProfile,
  savingPreferences,
  savingProfiles,
  savingSsh,
  savingIntegrations,
  resettingData,
  loadingImportSourceKey,
  applyingImports,
  importSources,
  importPreviews,
  importPreviewErrors,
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
  onApplyImports,
  onResetAllData,
}: SettingsModalProps) {
  const [activeSection, setActiveSection] = useState<SettingsSection>("general");
  const [draftPreferences, setDraftPreferences] = useState<AppPreferences>(preferences);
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
    const selectedProfile = profiles.find((profile) => profile.id === selectedProfileId) ?? null;
    if (!selectedProfile) {
      setProfileDraft(emptyProfileDraft);
      return;
    }

    setProfileDraft({
      name: selectedProfile.name,
      profile_avatar_path: selectedProfile.profile_avatar_path,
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

  return (
    <div className="modalBackdrop" onClick={onClose}>
      <div className="settingsModal" onClick={(event) => event.stopPropagation()}>
        <SettingsSidebarNav
          activeSection={activeSection}
          onSelectSection={setActiveSection}
        />

        <section className="settingsContent">
          {activeSection === "general" ? (
            <GeneralSettingsSection
              draftPreferences={draftPreferences}
              savingPreferences={savingPreferences}
              resettingData={resettingData}
              onClose={onClose}
              onPreferencesChange={setDraftPreferences}
              onSavePreferences={onSavePreferences}
              onResetAllData={onResetAllData}
            />
          ) : null}

          {activeSection === "profiles" ? (
            <ProfilesSettingsSection
              profiles={profiles}
              activeProfile={activeProfile}
              selectedProfileId={selectedProfileId}
              profileDraft={profileDraft}
              savingProfiles={savingProfiles}
              onClose={onClose}
              onSelectProfileId={setSelectedProfileId}
              onProfileDraftChange={setProfileDraft}
              onSetActiveProfile={onSelectProfile}
              onDeleteProfile={onDeleteProfile}
              onCreateProfile={onCreateProfile}
              onUpdateProfile={onUpdateProfile}
              onStartNewProfile={() => {
                setSelectedProfileId(null);
                setProfileDraft(emptyProfileDraft);
              }}
              onCancelNewProfile={() => {
                if (activeProfile) {
                  setSelectedProfileId(activeProfile.id);
                }
                setProfileDraft(emptyProfileDraft);
              }}
            />
          ) : null}

          {activeSection === "ssh" ? (
            <SshSettingsSection
              activeProfile={activeProfile}
              sshDraft={sshDraft}
              savingSsh={savingSsh}
              onClose={onClose}
              onSshDraftChange={setSshDraft}
              onGenerateProfileSshKey={onGenerateProfileSshKey}
              onSaveProfileSsh={onSaveProfileSsh}
            />
          ) : null}

          {activeSection === "integrations" ? (
            <IntegrationsSettingsSection
              activeProfile={activeProfile}
              selectedIntegrationProvider={selectedIntegrationProvider}
              integrationDraft={integrationDraft}
              savingIntegrations={savingIntegrations}
              onClose={onClose}
              onSelectIntegrationProvider={setSelectedIntegrationProvider}
              onIntegrationDraftChange={setIntegrationDraft}
              onUpdateIntegration={onUpdateIntegration}
              onDisconnectIntegration={onDisconnectIntegration}
            />
          ) : null}

          {activeSection === "import" ? (
            <ImportSettingsSection
              importSources={importSources}
              previews={importPreviews}
              previewErrors={importPreviewErrors}
              loadingSourceKey={loadingImportSourceKey}
              applyingImports={applyingImports}
              onClose={onClose}
              onLoadPreview={onLoadPreview}
              onApplyImports={onApplyImports}
            />
          ) : null}
        </section>
      </div>
    </div>
  );
}
