import { open } from "@tauri-apps/plugin-dialog";
import type { Profile, ProfileSshInput } from "../../types";
import { hostLabels } from "./settingsShared";

interface SshSettingsSectionProps {
  activeProfile: Profile | null;
  sshDraft: ProfileSshInput;
  savingSsh: boolean;
  onClose: () => void;
  onSshDraftChange: (draft: ProfileSshInput) => void;
  onGenerateProfileSshKey: (profileId: string) => void;
  onSaveProfileSsh: (profileId: string, input: ProfileSshInput) => void;
}

export function SshSettingsSection({
  activeProfile,
  sshDraft,
  savingSsh,
  onClose,
  onSshDraftChange,
  onGenerateProfileSshKey,
  onSaveProfileSsh,
}: SshSettingsSectionProps) {
  async function browseSshKey(kind: "private" | "public") {
    const selected = await open({ directory: false, multiple: false });
    if (!selected || Array.isArray(selected)) {
      return;
    }

    onSshDraftChange({
      ...sshDraft,
      [kind === "private" ? "ssh_private_key_path" : "ssh_public_key_path"]: selected,
    });
  }

  const profile = activeProfile;
  const managedKnownHostsLabel = "<HydraGit>/ssh/known_hosts";
  const managedKeyLabel = "<HydraGit-managed-key>";
  const managedBaseCommand = `ssh -F /dev/null -o UserKnownHostsFile="${managedKnownHostsLabel}" -o GlobalKnownHostsFile=/dev/null -o StrictHostKeyChecking=accept-new`;
  const effectiveCommand = profile?.ssh_command.trim()
    ? profile.ssh_command.trim()
    : `${managedBaseCommand}${sshDraft.use_ssh_agent ? "" : " -o IdentityAgent=none"}${
        sshDraft.ssh_private_key_path.trim()
          ? ` -i "${managedKeyLabel}" -o IdentitiesOnly=yes`
          : ""
      }`;

  return (
    <>
      <div className="settingsHeader">
        <div>
          <div className="sectionTitle">Transport</div>
          <h3>SSH</h3>
          <p>HydraGit stores managed SSH material in its own app directory.</p>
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
              <div className="settingsProfileEditorHeader">
                <div>
                  <div className="sectionTitle">{hostLabels[profile.host]}</div>
                  <h3>{profile.name}</h3>
                  <p>Choose how HydraGit authenticates SSH commands for this profile.</p>
                </div>
              </div>
              <div className="settingsToggleList">
                <label className="settingsToggleRow">
                  <div>
                    <strong>Use local SSH agent</strong>
                    <span>Use the current SSH agent.</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={sshDraft.use_ssh_agent}
                    onChange={(event) =>
                      onSshDraftChange({
                        ...sshDraft,
                        use_ssh_agent: event.target.checked,
                      })
                    }
                  />
                </label>

                <label className="settingsToggleRow">
                  <div>
                    <strong>Use Git credential manager</strong>
                    <span>Persist this preference for HTTPS flows.</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={sshDraft.use_git_credential_manager}
                    onChange={(event) =>
                      onSshDraftChange({
                        ...sshDraft,
                        use_git_credential_manager: event.target.checked,
                      })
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
                      onSshDraftChange({
                        ...sshDraft,
                        ssh_private_key_path: event.target.value,
                      })
                    }
                    placeholder="/path/to/private/key"
                  />
                  <button className="secondaryButton" type="button" onClick={() => void browseSshKey("private")}>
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
                      onSshDraftChange({
                        ...sshDraft,
                        ssh_public_key_path: event.target.value,
                      })
                    }
                    placeholder="/path/to/public/key.pub"
                  />
                  <button className="secondaryButton" type="button" onClick={() => void browseSshKey("public")}>
                    Browse
                  </button>
                </div>
              </label>
            </div>

            <div className="newTabInfoCard settingsSshCommandCard">
              <div className="sectionTitle">Effective SSH Command</div>
              <code>{effectiveCommand}</code>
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
