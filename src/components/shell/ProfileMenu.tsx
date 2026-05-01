import { useRef } from "react";
import type { GitHost, Profile } from "../../types";
import { useDismissibleDetails } from "../../hooks/useDismissibleDetails";
import { ProfileAvatar } from "../shared/ProfileAvatar";
import { ProviderLogo } from "../shared/ProviderLogo";

const hostLabels: Record<GitHost, string> = {
  GitHub: "GitHub",
  GitLab: "GitLab",
  SelfHostedGitLab: "Self-hosted GitLab",
  GenericGit: "Generic Git",
};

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

  function closeMenu() {
    if (detailsRef.current) {
      detailsRef.current.open = false;
    }
  }

  return (
    <details ref={detailsRef} className="profileMenu">
      <summary className="profileMenuTrigger">
        <ProviderLogo host={activeProfile?.host ?? null} className="profileMenuProvider" />
        <span className="profileMenuLabel">{activeProfile?.name ?? "Profiles"}</span>
        <span className="profileMenuChevron">▾</span>
      </summary>

      <div className="profileMenuCard">
        {activeProfile ? (
          <div className="profileMenuSection">
            <span className="profileMenuSectionLabel">Current profile</span>
            <div className="profileMenuCurrent">
              <ProfileAvatar profile={activeProfile} className="profileMenuCurrentAvatar" />
              <div className="profileMenuCurrentMeta">
                <strong>{activeProfile.name}</strong>
                <span className="profileMenuHost">
                  <ProviderLogo host={activeProfile.host} className="profileMenuHostLogo" />
                  {hostLabels[activeProfile.host]}
                  {activeProfile.host_domain ? ` · ${activeProfile.host_domain}` : ""}
                </span>
              </div>
            </div>
          </div>
        ) : null}

        <div className="profileMenuSection">
          <span className="profileMenuSectionLabel">Profiles</span>
          <div className="profileMenuOptions">
            {profiles.map((profile) => (
              <button
                key={profile.id}
                className={`profileMenuOption ${profile.id === activeProfile?.id ? "isActive" : ""}`}
                type="button"
                onClick={() => {
                  onSelectProfile(profile.id);
                  closeMenu();
                }}
              >
                <ProfileAvatar profile={profile} className="profileMenuOptionAvatar" />
                <div className="profileMenuOptionMeta">
                  <strong>{profile.name}</strong>
                  <span className="profileMenuHost">
                    <ProviderLogo host={profile.host} className="profileMenuHostLogo" />
                    {hostLabels[profile.host]}
                    {profile.host_domain ? ` · ${profile.host_domain}` : ""}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {activeProfile ? (
          <div className="profileMenuIdentity">
            <span className="profileMenuSectionLabel">Commit signature</span>
            <strong>{activeProfile.author_name || "Not set"}</strong>
            <span>{activeProfile.author_email || "No email configured"}</span>
          </div>
        ) : null}

        <div className="profileMenuActions">
          <button
            className="profileMenuAction"
            type="button"
            onClick={() => {
              onManageProfiles();
              closeMenu();
            }}
          >
            Manage Profiles
          </button>
          <button
            className="profileMenuAction"
            type="button"
            onClick={() => {
              onCreateProfile();
              closeMenu();
            }}
          >
            New Profile
          </button>
        </div>
      </div>
    </details>
  );
}
