import { ProfileMenu } from "./ProfileMenu";
import { RepoTabBar } from "./RepoTabBar";
import type { Profile } from "../../types";

interface AppTopChromeProps {
  activeProfile: Profile | null;
  profiles: Profile[];
  newTabActive: boolean;
  onOpenSettings: () => void;
  onSelectProfile: (profileId: string) => void;
  onOpenCreateProfile: () => void;
  onManageProfiles: () => void;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onReorderTab: (draggedTabId: string, targetTabId: string | null, placeAfter: boolean) => void;
  onOpenNewTab: () => void;
}

export function AppTopChrome({
  activeProfile,
  profiles,
  newTabActive,
  onOpenSettings,
  onSelectProfile,
  onOpenCreateProfile,
  onManageProfiles,
  onSelectTab,
  onCloseTab,
  onReorderTab,
  onOpenNewTab,
}: AppTopChromeProps) {
  return (
    <header className="topChrome">
      <RepoTabBar
        tabs={activeProfile?.tabs ?? []}
        activeTabId={activeProfile?.active_tab_id ?? null}
        newTabActive={newTabActive}
        onSelectTab={onSelectTab}
        onCloseTab={onCloseTab}
        onReorderTab={onReorderTab}
        onOpenNewTab={onOpenNewTab}
      />
      <div className="topChromeActions">
        <button
          className="chromeIconButton"
          onClick={onOpenSettings}
          title="Settings"
          aria-label="Open settings"
        >
          <SettingsIcon />
        </button>
        <ProfileMenu
          activeProfile={activeProfile}
          profiles={profiles}
          onSelectProfile={onSelectProfile}
          onCreateProfile={onOpenCreateProfile}
          onManageProfiles={onManageProfiles}
        />
      </div>
    </header>
  );
}

function SettingsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 8.25a3.75 3.75 0 1 1 0 7.5 3.75 3.75 0 0 1 0-7.5Z" />
      <path d="M18.2 13.9a7.5 7.5 0 0 0 .05-1.9l2-1.55-1.9-3.28-2.38.96a7.4 7.4 0 0 0-1.64-.95L14 4.65h-4l-.33 2.53a7.4 7.4 0 0 0-1.64.95l-2.38-.96-1.9 3.28 2 1.55a7.5 7.5 0 0 0 .05 1.9l-1.92 1.5 1.9 3.28 2.28-.9c.5.38 1.06.7 1.66.93L10 21.35h4l.28-2.64c.6-.23 1.16-.55 1.66-.93l2.28.9 1.9-3.28-1.92-1.5Z" />
    </svg>
  );
}
