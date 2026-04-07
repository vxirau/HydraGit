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
        onOpenNewTab={onOpenNewTab}
      />
      <div className="topChromeActions">
        <button
          className="chromeIconButton"
          onClick={onOpenSettings}
          title="Settings"
          aria-label="Open settings"
        >
          ⚙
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
