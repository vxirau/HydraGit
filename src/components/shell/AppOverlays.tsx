import type { GitHost, ProfileInput } from "../../types";
import { MergeResolverModal } from "../git/MergeResolverModal";
import type { ConflictFile } from "../../types";

const hostLabels: Record<GitHost, string> = {
  GitHub: "GitHub",
  GitLab: "GitLab",
  SelfHostedGitLab: "Self-hosted GitLab",
  GenericGit: "Generic Git",
};

interface RepoLoadingOverlayState {
  title: string;
  detail: string;
}

interface AppOverlaysProps {
  showProfileModal: boolean;
  showCloneModal: boolean;
  showCreateModal: boolean;
  showAboutModal: boolean;
  profileForm: ProfileInput;
  cloneUrl: string;
  cloneParent: string;
  cloneFolderName: string;
  createParent: string;
  createFolderName: string;
  savingProfiles: boolean;
  repoLoadingOverlay: RepoLoadingOverlayState | null;
  activeConflict: ConflictFile | null;
  onCloseProfileModal: () => void;
  onCloseCloneModal: () => void;
  onCloseCreateModal: () => void;
  onCloseAboutModal: () => void;
  onProfileFormChange: (input: ProfileInput) => void;
  onCloneUrlChange: (value: string) => void;
  onCloneParentChange: (value: string) => void;
  onCloneFolderNameChange: (value: string) => void;
  onCreateParentChange: (value: string) => void;
  onCreateFolderNameChange: (value: string) => void;
  onChooseCloneParent: () => void;
  onChooseCreateParent: () => void;
  onCreateProfile: () => void;
  onCloneRepository: () => void;
  onCreateRepository: () => void;
  onCloseConflict: () => void;
  onSaveConflictDraft: () => void;
  onMarkConflictResolved: () => void;
  onApplyConflictChoice: (index: number, mode: "ours" | "theirs" | "both") => void;
  onUpdateConflictResult: (index: number, nextValue: string) => void;
}

export function AppOverlays({
  showProfileModal,
  showCloneModal,
  showCreateModal,
  showAboutModal,
  profileForm,
  cloneUrl,
  cloneParent,
  cloneFolderName,
  createParent,
  createFolderName,
  savingProfiles,
  repoLoadingOverlay,
  activeConflict,
  onCloseProfileModal,
  onCloseCloneModal,
  onCloseCreateModal,
  onCloseAboutModal,
  onProfileFormChange,
  onCloneUrlChange,
  onCloneParentChange,
  onCloneFolderNameChange,
  onCreateParentChange,
  onCreateFolderNameChange,
  onChooseCloneParent,
  onChooseCreateParent,
  onCreateProfile,
  onCloneRepository,
  onCreateRepository,
  onCloseConflict,
  onSaveConflictDraft,
  onMarkConflictResolved,
  onApplyConflictChoice,
  onUpdateConflictResult,
}: AppOverlaysProps) {
  return (
    <>
      {showProfileModal ? (
        <div className="modalBackdrop" onClick={onCloseProfileModal}>
          <div className="modalCard" onClick={(event) => event.stopPropagation()}>
            <h3>Create profile</h3>
            <p>Profiles isolate Git identity, SSH behavior, and their own repository tab sessions.</p>
            <div className="fieldGrid">
              <label>
                <span>Profile name</span>
                <input
                  value={profileForm.name}
                  onChange={(event) =>
                    onProfileFormChange({ ...profileForm, name: event.target.value })
                  }
                />
              </label>
              <label>
                <span>Provider</span>
                <select
                  value={profileForm.host}
                  onChange={(event) =>
                    onProfileFormChange({
                      ...profileForm,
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
              {profileForm.host === "SelfHostedGitLab" || profileForm.host === "GenericGit" ? (
                <label className="fieldSpan">
                  <span>Host domain</span>
                  <input
                    value={profileForm.host_domain}
                    onChange={(event) =>
                      onProfileFormChange({
                        ...profileForm,
                        host_domain: event.target.value,
                      })
                    }
                  />
                </label>
              ) : null}
              <label>
                <span>Author name</span>
                <input
                  value={profileForm.author_name}
                  onChange={(event) =>
                    onProfileFormChange({
                      ...profileForm,
                      author_name: event.target.value,
                    })
                  }
                />
              </label>
              <label>
                <span>Author email</span>
                <input
                  value={profileForm.author_email}
                  onChange={(event) =>
                    onProfileFormChange({
                      ...profileForm,
                      author_email: event.target.value,
                    })
                  }
                />
              </label>
              <label className="fieldSpan">
                <span>SSH command override</span>
                <input
                  value={profileForm.ssh_command}
                  onChange={(event) =>
                    onProfileFormChange({
                      ...profileForm,
                      ssh_command: event.target.value,
                    })
                  }
                  placeholder="Advanced override: custom GIT_SSH_COMMAND"
                />
              </label>
            </div>
            <div className="modalActions">
              <button className="secondaryButton" onClick={onCloseProfileModal}>
                Cancel
              </button>
              <button className="primaryButton" disabled={savingProfiles} onClick={onCreateProfile}>
                Create Profile
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showCloneModal ? (
        <div className="modalBackdrop" onClick={onCloseCloneModal}>
          <div className="modalCard" onClick={(event) => event.stopPropagation()}>
            <h3>Clone repository</h3>
            <p>Clone directly into the active profile and open the new repo as a tab.</p>
            <div className="fieldGrid">
              <label className="fieldSpan">
                <span>Remote URL</span>
                <input
                  value={cloneUrl}
                  onChange={(event) => onCloneUrlChange(event.target.value)}
                  placeholder="git@github.com:org/repo.git"
                />
              </label>
              <label className="fieldSpan">
                <span>Destination parent folder</span>
                <div className="inlineField">
                  <input value={cloneParent} onChange={(event) => onCloneParentChange(event.target.value)} />
                  <button className="secondaryButton" onClick={onChooseCloneParent}>
                    Choose
                  </button>
                </div>
              </label>
              <label className="fieldSpan">
                <span>Repository folder name</span>
                <input
                  value={cloneFolderName}
                  onChange={(event) => onCloneFolderNameChange(event.target.value)}
                />
              </label>
            </div>
            <div className="modalActions">
              <button className="secondaryButton" onClick={onCloseCloneModal}>
                Cancel
              </button>
              <button className="primaryButton" onClick={onCloneRepository}>
                Clone Into Profile
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showCreateModal ? (
        <div className="modalBackdrop" onClick={onCloseCreateModal}>
          <div className="modalCard" onClick={(event) => event.stopPropagation()}>
            <h3>Create repository</h3>
            <p>Create a fresh Git repository and open it as a new tab in the active profile.</p>
            <div className="fieldGrid">
              <label className="fieldSpan">
                <span>Destination parent folder</span>
                <div className="inlineField">
                  <input value={createParent} onChange={(event) => onCreateParentChange(event.target.value)} />
                  <button className="secondaryButton" onClick={onChooseCreateParent}>
                    Choose
                  </button>
                </div>
              </label>
              <label className="fieldSpan">
                <span>Repository folder name</span>
                <input
                  value={createFolderName}
                  onChange={(event) => onCreateFolderNameChange(event.target.value)}
                  placeholder="my-new-repo"
                />
              </label>
            </div>
            <div className="modalActions">
              <button className="secondaryButton" onClick={onCloseCreateModal}>
                Cancel
              </button>
              <button className="primaryButton" onClick={onCreateRepository}>
                Create Repository
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {activeConflict ? (
        <MergeResolverModal
          conflict={activeConflict}
          onClose={onCloseConflict}
          onSaveDraft={onSaveConflictDraft}
          onMarkResolved={onMarkConflictResolved}
          onApplyChoice={onApplyConflictChoice}
          onUpdateResult={onUpdateConflictResult}
        />
      ) : null}

      {repoLoadingOverlay ? (
        <div className="loadingOverlay">
          <div className="loadingOverlayCard">
            <div className="loadingOverlayMark" aria-hidden="true">
              <div className="loadingLogoAura" />
              <div className="loadingGraphOrbit loadingGraphOrbitOne">
                <span />
              </div>
              <div className="loadingGraphOrbit loadingGraphOrbitTwo">
                <span />
              </div>
              <div className="loadingGraphOrbit loadingGraphOrbitThree">
                <span />
              </div>
              <img src="/hydragit.png" alt="" className="loadingOverlayLogo" />
            </div>
            <div className="loadingProgressRail" aria-hidden="true">
              <span />
            </div>
            <h2>{repoLoadingOverlay.title}</h2>
            <p>{repoLoadingOverlay.detail}</p>
          </div>
        </div>
      ) : null}

      {showAboutModal ? (
        <div className="modalBackdrop" onClick={onCloseAboutModal}>
          <div className="aboutCard" onClick={(event) => event.stopPropagation()}>
            <button className="aboutClose" onClick={onCloseAboutModal}>
              <svg viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12" /></svg>
            </button>
            <div className="aboutLogoWrap">
              <div className="aboutLogoGlow" />
              <img src="/hydragit.png" alt="HydraGit" className="aboutLogo" />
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
    </>
  );
}
