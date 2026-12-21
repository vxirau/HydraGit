import { Settings } from "lucide-react";
import type { Profile } from "../../types";
import { ProfileMenu } from "./ProfileMenu";
import { RepoTabBar } from "./RepoTabBar";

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
    <header className="titleBar" data-tauri-drag-region>
      <RepoTabBar
        tabs={activeProfile?.tabs ?? []}
        activeTabId={activeProfile?.active_tab_id ?? null}
        newTabActive={newTabActive}
        onSelectTab={onSelectTab}
        onCloseTab={onCloseTab}
        onReorderTab={onReorderTab}
        onOpenNewTab={onOpenNewTab}
      />
      <div className="titleBarSpace" data-tauri-drag-region />
      <ProfileMenu
        activeProfile={activeProfile}
        profiles={profiles}
        onSelectProfile={onSelectProfile}
        onCreateProfile={onOpenCreateProfile}
        onManageProfiles={onManageProfiles}
      />
      <button className="iconButton" type="button" onClick={onOpenSettings} title="Settings" aria-label="Settings">
        <Settings size={16} />
      </button>
    </header>
  );
}
