import { ChevronRight, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Profile, ProfileInput } from "../../types";
import { ProfileAvatar } from "../shared/ProfileAvatar";
import { IdentityRows, PictureRow } from "./IdentityRows";
import { ProfileEditor, type ProfileEditorActions } from "./ProfileEditor";
import { Page } from "./SettingsControls";
import { isSame, trimmed, type LeaveGuard } from "./settingsShared";

interface ProfilesPageProps extends ProfileEditorActions {
  profiles: Profile[];
  activeProfile: Profile | null;
  guard: LeaveGuard;
  onCreateProfile: (input: ProfileInput) => void;
}

const emptyProfile: ProfileInput = {
  name: "",
  profile_avatar_path: "",
  host: "GitHub",
  host_domain: "",
  author_name: "",
  author_email: "",
  ssh_command: "",
};

export function ProfilesPage({ profiles, activeProfile, guard, onCreateProfile, ...actions }: ProfilesPageProps) {
  /** A profile id, "new", or null for the list. */
  const [view, setView] = useState<string | null>(null);
  const knownIds = useRef<Set<string> | null>(null);

  // Creation finishes in App, so the new profile shows up as an id that was not
  // there when the form was submitted.
  useEffect(() => {
    const created = knownIds.current && profiles.find((profile) => !knownIds.current?.has(profile.id));
    if (created) {
      knownIds.current = null;
      setView(created.id);
    }
  }, [profiles]);

  const back = () => guard.leave(() => setView(null));

  if (view === "new") {
    return (
      <NewProfile
        guard={guard}
        saving={actions.savingProfiles}
        onBack={back}
        onCreate={(input) => {
          knownIds.current = new Set(profiles.map((profile) => profile.id));
          onCreateProfile(input);
        }}
      />
    );
  }

  const opened = profiles.find((profile) => profile.id === view);
  if (opened) {
    return (
      <ProfileEditor
        key={opened.id}
        profile={opened}
        active={opened.id === activeProfile?.id}
        guard={guard}
        onBack={back}
        {...actions}
      />
    );
  }

  return (
    <Page title="Profiles">
      {profiles.map((profile) => (
        <button key={profile.id} className="settingItem" type="button" onClick={() => setView(profile.id)}>
          <ProfileAvatar profile={profile} />
          <span className="settingItemText">
            <span className="truncate">{profile.name}</span>
            {profile.author_email ? <small className="truncate">{profile.author_email}</small> : null}
          </span>
          {profile.id === activeProfile?.id ? <span className="settingState">Active</span> : null}
          <ChevronRight size={14} />
        </button>
      ))}
      <button className="settingItem isAction" type="button" onClick={() => setView("new")}>
        <Plus size={16} />
        New profile
      </button>
    </Page>
  );
}

function NewProfile({ guard, saving, onBack, onCreate }: {
  guard: LeaveGuard;
  saving: boolean;
  onBack: () => void;
  onCreate: (input: ProfileInput) => void;
}) {
  const [draft, setDraft] = useState(emptyProfile);
  guard.useDirty(!isSame(draft, emptyProfile));

  return (
    <Page
      title="New profile"
      onBack={onBack}
      backLabel="Back to profiles"
      onSubmit={() => onCreate(trimmed(draft))}
      footer={
        <button className="button primary" type="submit" disabled={saving || !draft.name.trim()}>
          {saving ? "Creating…" : "Create profile"}
        </button>
      }
    >
      <PictureRow draft={draft} onChange={setDraft} />
      <IdentityRows autoFocus value={draft} onChange={(patch) => setDraft({ ...draft, ...patch })} />
    </Page>
  );
}
