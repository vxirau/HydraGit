import { useEffect, useRef, useState } from "react";
import type {
  IntegrationInput,
  IntegrationProvider,
  Profile,
  ProfileInput,
  ProfileSshInput,
} from "../../types";
import { useDialogs } from "../shared/Dialogs";
import { IdentityRows, PictureRow } from "./IdentityRows";
import { IntegrationList } from "./IntegrationList";
import { Page, Segmented } from "./SettingsControls";
import { SshRows, type SshDraft } from "./SshRows";
import { canSaveIntegration, isSame, savedIntegration, trimmed, type LeaveGuard } from "./settingsShared";

export interface ProfileEditorActions {
  savingProfiles: boolean;
  savingSsh: boolean;
  savingIntegrations: boolean;
  onUpdateProfile: (profileId: string, input: ProfileInput) => void;
  onDeleteProfile: (profileId: string) => void;
  onSelectProfile: (profileId: string) => void;
  onSaveProfileSsh: (profileId: string, input: ProfileSshInput) => void;
  onGenerateProfileSshKey: (profileId: string) => void;
  onUpdateIntegration: (profileId: string, input: IntegrationInput) => void;
  onDisconnectIntegration: (profileId: string, provider: IntegrationProvider) => void;
}

interface ProfileEditorProps extends ProfileEditorActions {
  profile: Profile;
  active: boolean;
  guard: LeaveGuard;
  onBack: () => void;
}

/** What the user changed and has not saved. A missing entry shows the saved value. */
interface Edits {
  identity?: ProfileInput;
  ssh?: SshDraft;
  integrations: Partial<Record<IntegrationProvider, IntegrationInput>>;
}

type Tab = "identity" | "ssh" | "integrations";

const tabs: { value: Tab; label: string }[] = [
  { value: "identity", label: "Identity" },
  { value: "ssh", label: "SSH" },
  { value: "integrations", label: "Integrations" },
];

export function ProfileEditor({
  profile,
  active,
  guard,
  onBack,
  savingProfiles,
  savingSsh,
  savingIntegrations,
  onUpdateProfile,
  onDeleteProfile,
  onSelectProfile,
  onSaveProfileSsh,
  onGenerateProfileSshKey,
  onUpdateIntegration,
  onDisconnectIntegration,
}: ProfileEditorProps) {
  const { confirm } = useDialogs();
  const [tab, setTab] = useState<Tab>("identity");
  const [edits, setEdits] = useState<Edits>({ integrations: {} });
  const [openProvider, setOpenProvider] = useState<IntegrationProvider | null>(null);
  const saving = savingProfiles || savingSsh || savingIntegrations;

  // Saving happens in App and only shows here as a new profile object. Until
  // then the edits stay, so a failed save loses nothing and the other tabs keep
  // theirs.
  const onSaved = useRef<((edits: Edits) => Edits) | null>(null);
  useEffect(() => {
    if (onSaved.current) setEdits(onSaved.current);
    onSaved.current = null;
  }, [profile]);

  const savedIdentity: ProfileInput = {
    name: profile.name,
    profile_avatar_path: profile.profile_avatar_path,
    host: profile.host,
    host_domain: profile.host_domain,
    author_name: profile.author_name,
    author_email: profile.author_email,
    ssh_command: profile.ssh_command,
  };
  const savedKeys: ProfileSshInput = {
    use_ssh_agent: profile.use_ssh_agent,
    ssh_private_key_path: profile.ssh_private_key_path,
    ssh_public_key_path: profile.ssh_public_key_path,
    use_git_credential_manager: profile.use_git_credential_manager,
  };
  const usesCommand = profile.ssh_command.trim() !== "";

  const identity = edits.identity ?? savedIdentity;
  const ssh = edits.ssh ?? { custom: usesCommand, command: profile.ssh_command, keys: savedKeys };
  const provider = openProvider;
  const integration = provider ? edits.integrations[provider] ?? savedIntegration(profile, provider) : null;

  const commandChanged = ssh.command.trim() !== profile.ssh_command.trim();
  const identityDirty = !isSame(identity, savedIdentity);
  const sshDirty = commandChanged || (usesCommand && !ssh.custom) || !isSame(ssh.keys, savedKeys);
  const unsavedProviders = Object.values(edits.integrations)
    .filter((draft) => !isSame(draft, savedIntegration(profile, draft.provider)))
    .map((draft) => draft.provider);
  guard.useDirty(identityDirty || sshDirty || unsavedProviders.length > 0);

  const canSave = !saving && (
    tab === "identity" ? identityDirty && identity.name.trim() !== ""
    : tab === "ssh" ? (ssh.custom ? commandChanged && ssh.command.trim() !== "" : sshDirty)
    : integration != null && unsavedProviders.includes(integration.provider) && canSaveIntegration(integration)
  );

  function clearSsh(current: Edits): Edits {
    return { ...current, ssh: undefined };
  }

  function clearIntegration(current: Edits, cleared: IntegrationProvider): Edits {
    const { [cleared]: _, ...integrations } = current.integrations;
    return { ...current, integrations };
  }

  function save() {
    if (!canSave) return;
    if (tab === "identity") {
      onSaved.current = (current) => ({ ...current, identity: undefined });
      onUpdateProfile(profile.id, trimmed(identity));
    } else if (tab === "ssh") {
      onSaved.current = clearSsh;
      // A custom command replaces the keys, and saving the keys clears the
      // command, so exactly one of the two is ever saved.
      if (ssh.custom) onUpdateProfile(profile.id, { ...savedIdentity, ssh_command: ssh.command.trim() });
      else onSaveProfileSsh(profile.id, trimmed(ssh.keys));
    } else if (integration) {
      onSaved.current = (current) => clearIntegration(current, integration.provider);
      onUpdateIntegration(profile.id, trimmed(integration));
    }
  }

  async function askToDelete() {
    const confirmed = await confirm({
      title: `Delete ${profile.name}?`,
      message: "Its tabs and settings are removed. Your repositories stay where they are.",
      confirmLabel: "Delete profile",
      destructive: true,
    });
    if (confirmed) onDeleteProfile(profile.id);
  }

  const saveButton = (
    <button className="button primary" type="submit" disabled={!canSave}>
      {saving ? "Saving…" : "Save"}
    </button>
  );

  return (
    <Page
      title={profile.name}
      onBack={onBack}
      backLabel="Back to profiles"
      onSubmit={save}
      status={active ? <span className="settingState">Active</span> : (
        <button
          className="button quiet"
          type="button"
          disabled={saving}
          onClick={() => {
            onSaved.current = null;
            onSelectProfile(profile.id);
          }}
        >
          Make active
        </button>
      )}
      footer={
        <>
          {tab === "identity" ? (
            <button className="button quiet danger" type="button" onClick={() => void askToDelete()} disabled={saving}>
              Delete profile…
            </button>
          ) : null}
          {tab === "integrations" ? null : saveButton}
        </>
      }
    >
      <Segmented name="Profile settings" value={tab} options={tabs} onChange={setTab} />

      {tab === "identity" ? (
        <>
          <PictureRow draft={identity} onChange={(next) => setEdits({ ...edits, identity: next })} />
          <IdentityRows
            value={identity}
            onChange={(patch) => setEdits({ ...edits, identity: { ...identity, ...patch } })}
          />
        </>
      ) : null}

      {tab === "ssh" ? (
        <SshRows
          draft={ssh}
          saving={saving}
          onChange={(next) => setEdits({ ...edits, ssh: next })}
          onGenerateKey={() => {
            onSaved.current = clearSsh;
            onGenerateProfileSshKey(profile.id);
          }}
        />
      ) : null}

      {tab === "integrations" ? (
        <IntegrationList
          profile={profile}
          draft={integration}
          unsaved={unsavedProviders}
          saving={saving}
          saveButton={saveButton}
          onOpen={setOpenProvider}
          onChange={(next) =>
            setEdits({ ...edits, integrations: { ...edits.integrations, [next.provider]: next } })}
          onRemove={(removed) => {
            onSaved.current = (current) => clearIntegration(current, removed);
            onDisconnectIntegration(profile.id, removed);
          }}
        />
      ) : null}
    </Page>
  );
}
