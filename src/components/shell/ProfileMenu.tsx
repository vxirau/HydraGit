import { Check, ChevronDown } from "lucide-react";
import { useRef } from "react";
import type { Profile } from "../../types";
import { useDismissibleDetails } from "../../hooks/useDismissibleDetails";
import { ProfileAvatar } from "../shared/ProfileAvatar";

interface ProfileMenuProps {
  activeProfile: Profile | null;
  profiles: Profile[];
  onSelectProfile: (profileId: string) => void;
  onCreateProfile: () => void;
  onManageProfiles: () => void;
}

export function ProfileMenu({
  activeProfile,
  profiles,
  onSelectProfile,
  onCreateProfile,
  onManageProfiles,
}: ProfileMenuProps) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  useDismissibleDetails(detailsRef);

  function run(action: () => void) {
    if (detailsRef.current) detailsRef.current.open = false;
    action();
  }

  // The first-run screen offers to create one.
  if (!activeProfile) return null;

  return (
    <details ref={detailsRef} className="popover alignEnd profileMenu">
      <summary className="profileButton" title="Switch profile">
        <ProfileAvatar profile={activeProfile} />
        <span className="truncate">{activeProfile.name}</span>
        <ChevronDown size={14} />
      </summary>
      <div className="menu">
        {profiles.map((profile) => (
          <button
            key={profile.id}
            className="menuItem"
            type="button"
            onClick={() => run(() => onSelectProfile(profile.id))}
          >
            <ProfileAvatar profile={profile} />
            {/* The email is what tells two profiles apart when committing. */}
            <span className="menuItemText">
              <span className="truncate">{profile.name}</span>
              {profile.author_email ? <small className="truncate">{profile.author_email}</small> : null}
            </span>
            {profile.id === activeProfile.id ? <Check size={15} className="menuCheck" /> : null}
          </button>
        ))}
        <div className="menuSeparator" />
        <button className="menuItem" type="button" onClick={() => run(onCreateProfile)}>
          New profile…
        </button>
        <button className="menuItem" type="button" onClick={() => run(onManageProfiles)}>
          Manage profiles…
        </button>
      </div>
    </details>
  );
}
