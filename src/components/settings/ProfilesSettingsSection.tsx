import { open } from "@tauri-apps/plugin-dialog";
import type { GitHost, Profile, ProfileInput } from "../../types";
import { ProfileAvatar } from "../shared/ProfileAvatar";
import { hostLabels } from "./settingsShared";

interface ProfilesSettingsSectionProps {
  profiles: Profile[];
  activeProfile: Profile | null;
  selectedProfileId: string | null;
  profileDraft: ProfileInput;
  savingProfiles: boolean;
  onClose: () => void;
  onSelectProfileId: (profileId: string | null) => void;
  onProfileDraftChange: (draft: ProfileInput) => void;
  onSetActiveProfile: (profileId: string) => void;
  onDeleteProfile: (profileId: string) => void;
  onCreateProfile: (input: ProfileInput) => void;
  onUpdateProfile: (profileId: string, input: ProfileInput) => void;
  onStartNewProfile: () => void;
  onCancelNewProfile: () => void;
}

export function ProfilesSettingsSection({
  profiles,
  activeProfile,
  selectedProfileId,
  profileDraft,
  savingProfiles,
  onClose,
  onSelectProfileId,
  onProfileDraftChange,
  onSetActiveProfile,
  onDeleteProfile,
  onCreateProfile,
  onUpdateProfile,
  onStartNewProfile,
  onCancelNewProfile,
}: ProfilesSettingsSectionProps) {
  const selectedProfile = profiles.find((profile) => profile.id === selectedProfileId) ?? null;
  const creatingNewProfile = selectedProfile == null;
  const previewProfile = {
    name: profileDraft.name.trim() || selectedProfile?.name || "Profile",
    profile_avatar_path: profileDraft.profile_avatar_path,
  };

  async function chooseProfileAvatar() {
    const selectedPath = await open({
      directory: false,
      multiple: false,
      filters: [
        {
          name: "Images",
          extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp", "icns"],
        },
      ],
    });

    if (typeof selectedPath !== "string" || !selectedPath.trim()) {
      return;
    }

    onProfileDraftChange({
      ...profileDraft,
      profile_avatar_path: selectedPath,
    });
  }

  return (
    <>
      <div className="settingsHeader">
        <div>
          <div className="sectionTitle">Identity</div>
          <h3>Profiles</h3>
          <p>Each profile keeps its own Git identity, host, SSH settings, integrations, and tabs.</p>
        </div>
        <button className="primaryButton" type="button" onClick={onStartNewProfile}>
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
                  onClick={() => onSelectProfileId(profile.id)}
                >
                  <div className="settingsRowIdentity">
                    <ProfileAvatar
                      profile={profile}
                      className="settingsProviderBadge settingsProviderAvatar"
                    />
                    <div>
                      <strong>{profile.name}</strong>
                      <span className="settingsRowMetaText">
                        {hostLabels[profile.host]}
                        {profile.host_domain ? ` · ${profile.host_domain}` : ""}
                      </span>
                    </div>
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
                  ? "Create a separate workspace for repositories and tabs."
                  : "Update the profile identity used for commits and provider defaults."}
              </p>
            </div>
            {!creatingNewProfile && selectedProfile && selectedProfile.id !== activeProfile?.id ? (
              <button
                className="secondaryButton"
                type="button"
                onClick={() => onSetActiveProfile(selectedProfile.id)}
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
                  <strong>{selectedProfile.source?.includes("gitkraken") ? "Imported" : "Manual"}</strong>
                </div>
              </>
            ) : null}
          </div>

          <div className="fieldGrid">
            <label className="fieldSpan">
              <span>Profile picture</span>
              <div className="settingsAvatarField">
                <ProfileAvatar
                  profile={previewProfile}
                  className="settingsProfileAvatarPreview"
                />
                <div className="settingsAvatarFieldBody">
                  <span className="settingsAvatarPath">
                    {profileDraft.profile_avatar_path || "No image selected"}
                  </span>
                  <div className="settingsAvatarActions">
                    <button className="secondaryButton" type="button" onClick={() => void chooseProfileAvatar()}>
                      Choose Image
                    </button>
                    <button
                      className="secondaryButton"
                      type="button"
                      onClick={() =>
                        onProfileDraftChange({
                          ...profileDraft,
                          profile_avatar_path: "",
                        })
                      }
                      disabled={!profileDraft.profile_avatar_path}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            </label>
            <label>
              <span>Profile name</span>
              <input
                value={profileDraft.name}
                onChange={(event) =>
                  onProfileDraftChange({ ...profileDraft, name: event.target.value })
                }
              />
            </label>
            <label>
              <span>Provider</span>
              <select
                value={profileDraft.host}
                onChange={(event) =>
                  onProfileDraftChange({
                    ...profileDraft,
                    host: event.target.value as GitHost,
                  })
                }
              >
                {Object.entries(hostLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {profileDraft.host === "SelfHostedGitLab" || profileDraft.host === "GenericGit" ? (
              <label className="fieldSpan">
                <span>Host domain</span>
                <input
                  value={profileDraft.host_domain}
                  onChange={(event) =>
                    onProfileDraftChange({
                      ...profileDraft,
                      host_domain: event.target.value,
                    })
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
                  onProfileDraftChange({
                    ...profileDraft,
                    author_name: event.target.value,
                  })
                }
              />
            </label>
            <label>
              <span>Author email</span>
              <input
                value={profileDraft.author_email}
                onChange={(event) =>
                  onProfileDraftChange({
                    ...profileDraft,
                    author_email: event.target.value,
                  })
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
                onClick={onCancelNewProfile}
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
              {savingProfiles ? "Saving..." : creatingNewProfile ? "Create Profile" : "Save Changes"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
