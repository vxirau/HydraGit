import { ChevronsUpDown } from "lucide-react";
import type { InputHTMLAttributes, ReactNode } from "react";
import type { ConflictFile, GitHost, ProfileInput } from "../../types";
import { MergeResolverModal } from "../git/MergeResolverModal";
import { Modal } from "../shared/Modal";
import { LoadingTransition } from "./LoadingTransition";

const hostLabels: Record<GitHost, string> = {
  GitHub: "GitHub",
  GitLab: "GitLab",
  SelfHostedGitLab: "Self-hosted GitLab",
  GenericGit: "Other",
};

interface AppOverlaysProps {
  showProfileModal: boolean;
  showCloneModal: boolean;
  showCreateModal: boolean;
  profileForm: ProfileInput;
  cloneUrl: string;
  cloneParent: string;
  cloneFolderName: string;
  createParent: string;
  createFolderName: string;
  savingProfiles: boolean;
  repoLoadingOverlay: { title: string; detail: string } | null;
  activeConflict: ConflictFile | null;
  rebasing: boolean;
  savingConflict: boolean;
  onCloseProfileModal: () => void;
  onCloseCloneModal: () => void;
  onCloseCreateModal: () => void;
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
  onSaveConflictDraft: (unresolved: ReadonlySet<number>) => void;
  onMarkConflictResolved: () => void;
  onApplyConflictChoice: (index: number, mode: "ours" | "theirs" | "both") => void;
  onUpdateConflictResult: (index: number, nextValue: string) => void;
}

export function AppOverlays(props: AppOverlaysProps) {
  const { profileForm, activeConflict, repoLoadingOverlay } = props;
  const editProfile = (patch: Partial<ProfileInput>) => props.onProfileFormChange({ ...profileForm, ...patch });

  return (
    <>
      {props.showProfileModal ? (
        <FormModal
          title="New profile"
          submitLabel="Create profile"
          disabled={props.savingProfiles || !profileForm.name.trim()}
          onClose={props.onCloseProfileModal}
          onSubmit={props.onCreateProfile}
        >
          <TextField label="Name" value={profileForm.name} onValue={(name) => editProfile({ name })} />
          <TextField label="Author name" value={profileForm.author_name}
            onValue={(author_name) => editProfile({ author_name })} />
          <TextField label="Author email" type="email" value={profileForm.author_email}
            onValue={(author_email) => editProfile({ author_email })} />
          <label className="formField">
            Host
            <span className="selectField">
              <select className="field" value={profileForm.host}
                onChange={(event) => editProfile({ host: event.target.value as GitHost })}>
                {Object.entries(hostLabels).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
              <ChevronsUpDown size={14} />
            </span>
          </label>
          {profileForm.host === "SelfHostedGitLab" || profileForm.host === "GenericGit" ? (
            <TextField label="Domain" value={profileForm.host_domain} placeholder="git.example.com"
              onValue={(host_domain) => editProfile({ host_domain })} />
          ) : null}
        </FormModal>
      ) : null}

      {/* The progress panel takes the form's place. If cloning fails the form
          comes back as it was, since its values live in the parent. */}
      {props.showCloneModal && !repoLoadingOverlay ? (
        <FormModal
          title="Clone repository"
          submitLabel="Clone"
          disabled={!props.cloneUrl.trim() || !props.cloneParent.trim() || !props.cloneFolderName.trim()}
          onClose={props.onCloseCloneModal}
          onSubmit={props.onCloneRepository}
        >
          <TextField label="URL" value={props.cloneUrl} onValue={props.onCloneUrlChange}
            placeholder="git@github.com:org/repo.git" />
          <FolderField value={props.cloneParent} onValue={props.onCloneParentChange}
            onChoose={props.onChooseCloneParent} />
          <TextField label="Folder name" value={props.cloneFolderName} onValue={props.onCloneFolderNameChange} />
        </FormModal>
      ) : null}

      {props.showCreateModal && !repoLoadingOverlay ? (
        <FormModal
          title="New repository"
          submitLabel="Create repository"
          disabled={!props.createParent.trim() || !props.createFolderName.trim()}
          onClose={props.onCloseCreateModal}
          onSubmit={props.onCreateRepository}
        >
          <TextField label="Name" value={props.createFolderName} onValue={props.onCreateFolderNameChange} />
          <FolderField value={props.createParent} onValue={props.onCreateParentChange}
            onChoose={props.onChooseCreateParent} />
        </FormModal>
      ) : null}

      {activeConflict ? (
        <MergeResolverModal
          key={activeConflict.path}
          conflict={activeConflict}
          rebasing={props.rebasing}
          saving={props.savingConflict}
          onClose={props.onCloseConflict}
          onSaveDraft={props.onSaveConflictDraft}
          onMarkResolved={props.onMarkConflictResolved}
          onApplyChoice={props.onApplyConflictChoice}
          onUpdateResult={props.onUpdateConflictResult}
        />
      ) : null}

      <LoadingTransition content={repoLoadingOverlay} />
    </>
  );
}

function FormModal({ title, submitLabel, disabled, onClose, onSubmit, children }: {
  title: string;
  submitLabel: string;
  disabled: boolean;
  onClose: () => void;
  onSubmit: () => void;
  children: ReactNode;
}) {
  return (
    <Modal label={title} className="modalCard" onClose={onClose}>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!disabled) onSubmit();
        }}
      >
        <h2>{title}</h2>
        {children}
        <div className="modalActions">
          <button className="button" type="button" onClick={onClose}>Cancel</button>
          <button className="button primary" type="submit" disabled={disabled}>{submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}

function TextField({ label, onValue, ...input }: {
  label: string;
  onValue: (value: string) => void;
} & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="formField">
      {label}
      <input className="field" spellCheck={false} autoCapitalize="off" autoCorrect="off" autoComplete="off"
        {...input} onChange={(event) => onValue(event.target.value)} />
    </label>
  );
}

function FolderField({ value, onValue, onChoose }: {
  value: string;
  onValue: (value: string) => void;
  onChoose: () => void;
}) {
  return (
    <div className="folderField">
      <TextField label="Location" value={value} onValue={onValue} />
      <button className="button" type="button" onClick={onChoose}>Choose…</button>
    </div>
  );
}
