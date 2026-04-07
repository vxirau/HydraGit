import type { RepoTab } from "../types";

interface RepoTabBarProps {
  tabs: RepoTab[];
  activeTabId: string | null;
  newTabActive: boolean;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onOpenNewTab: () => void;
}

export function RepoTabBar({
  tabs,
  activeTabId,
  newTabActive,
  onSelectTab,
  onCloseTab,
  onOpenNewTab,
}: RepoTabBarProps) {
  return (
    <section className="repoRail">
      <div className="repoTabs">
        {tabs.map((tab) => (
          <div key={tab.id} className={`repoTab ${tab.id === activeTabId && !newTabActive ? "isActive" : ""}`}>
            <button className="repoTabButton" onClick={() => onSelectTab(tab.id)}>
              <span>{tab.name}</span>
              <small>{tab.path}</small>
            </button>
            <button className="repoTabClose" onClick={() => onCloseTab(tab.id)}>
              x
            </button>
          </div>
        ))}
        <button
          className={`repoNewTab ${newTabActive ? "isActive" : ""}`}
          onClick={onOpenNewTab}
          aria-label="Open new tab"
          title="New Tab"
        >
          +
        </button>
      </div>
    </section>
  );
}
