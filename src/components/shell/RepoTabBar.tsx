import { useMemo, useRef, useState } from "react";
import type { RepoTab } from "../../types";
import { useDismissibleDetails } from "../../hooks/useDismissibleDetails";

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
  const [tabQuery, setTabQuery] = useState("");
  const detailsRef = useRef<HTMLDetailsElement>(null);
  useDismissibleDetails(detailsRef, () => setTabQuery(""));
  const normalizedQuery = tabQuery.trim().toLowerCase();
  const filteredTabs = useMemo(() => {
    if (!normalizedQuery) {
      return tabs;
    }

    return tabs.filter((tab) => {
      const haystack = `${tab.name} ${tab.path}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [normalizedQuery, tabs]);

  function closeMenu() {
    if (detailsRef.current) {
      detailsRef.current.open = false;
    }
    setTabQuery("");
  }

  return (
    <section className="repoRail">
      <div className="repoTabs">
        {tabs.map((tab) => (
          <div key={tab.id} className={`repoTab ${tab.id === activeTabId && !newTabActive ? "isActive" : ""}`}>
            <button
              className="repoTabButton"
              onClick={() => onSelectTab(tab.id)}
              title={tab.path}
            >
              <span className="repoTabIcon" aria-hidden="true">
                <RepoIcon />
              </span>
              <span className="repoTabLabel">{tab.name}</span>
            </button>
            <button
              className="repoTabClose"
              onClick={() => onCloseTab(tab.id)}
              title={`Close ${tab.name}`}
              aria-label={`Close ${tab.name}`}
            >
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
          <PlusIcon />
        </button>
      </div>
      <details ref={detailsRef} className="repoTabMenu">
        <summary className="repoTabMenuTrigger" aria-label="Search open tabs" title="Open tab list">
          <ChevronDownIcon />
        </summary>
        <div className="repoTabMenuCard">
          <input
            className="repoTabMenuSearch"
            type="search"
            value={tabQuery}
            onChange={(event) => setTabQuery(event.target.value)}
            placeholder="Search tabs"
            autoFocus
          />
          <div className="repoTabMenuList">
            {filteredTabs.length === 0 ? (
              <div className="repoTabMenuEmpty">No matching tabs</div>
            ) : (
              filteredTabs.map((tab) => (
                <div
                  key={tab.id}
                  className={`repoTabMenuItem ${tab.id === activeTabId && !newTabActive ? "isActive" : ""}`}
                >
                  <button
                    className="repoTabMenuItemButton"
                    type="button"
                    onClick={() => {
                      onSelectTab(tab.id);
                      closeMenu();
                    }}
                    title={tab.path}
                  >
                    <span className="repoTabIcon" aria-hidden="true">
                      <RepoIcon />
                    </span>
                    <span className="repoTabMenuItemLabel">{tab.name}</span>
                  </button>
                  <button
                    className="repoTabMenuItemClose"
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onCloseTab(tab.id);
                    }}
                    aria-label={`Close ${tab.name}`}
                    title={`Close ${tab.name}`}
                  >
                    ×
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </details>
    </section>
  );
}

function RepoIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 4.5h5l2 2H17A2.5 2.5 0 0 1 19.5 9v8A2.5 2.5 0 0 1 17 19.5H7A2.5 2.5 0 0 1 4.5 17V7A2.5 2.5 0 0 1 7 4.5Z" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function ChevronDownIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}
