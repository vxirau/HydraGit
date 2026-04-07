import type { GitHost, Profile } from "../../types";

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
  return (
    <details className="profileMenu">
      <summary className="profileMenuTrigger">
        <span className="profileMenuAvatar">
          {activeProfile?.name.trim().charAt(0).toUpperCase() || "P"}
        </span>
        <span className="profileMenuLabel">{activeProfile?.name ?? "Profiles"}</span>
        <span className="profileMenuChevron">▾</span>
      </summary>

      <div className="profileMenuCard">
        <div className="profileMenuSection">
          <span className="profileMenuSectionLabel">Current profile</span>
          <select
            className="profileMenuSelect"
            value={activeProfile?.id ?? ""}
            onChange={(event) => {
              if (!event.target.value) {
                return;
              }
              onSelectProfile(event.target.value);
            }}
            disabled={profiles.length === 0}
          >
            {profiles.length === 0 ? <option value="">No profiles</option> : null}
            {profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name} · {hostLabels[profile.host]}
              </option>
            ))}
          </select>
        </div>

        {activeProfile ? (
          <div className="profileMenuIdentity">
            <span className="profileMenuSectionLabel">Commit signature</span>
            <strong>{activeProfile.author_name || "Not set"}</strong>
            <span>{activeProfile.author_email || "No email configured"}</span>
          </div>
        ) : null}

        <div className="profileMenuActions">
          <button className="profileMenuAction" type="button" onClick={onManageProfiles}>
            Manage Profiles
          </button>
          <button className="profileMenuAction" type="button" onClick={onCreateProfile}>
            New Profile
          </button>
        </div>
      </div>
    </details>
  );
}
