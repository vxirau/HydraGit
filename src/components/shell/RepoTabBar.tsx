import { useMemo, useRef, useState, type DragEvent } from "react";
import type { RepoTab } from "../../types";
import { useDismissibleDetails } from "../../hooks/useDismissibleDetails";

type DropPlacement = "before" | "after";
const tabDragType = "application/x-hydragit-tab";

interface RepoTabBarProps {
  tabs: RepoTab[];
  activeTabId: string | null;
  newTabActive: boolean;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onReorderTab: (draggedTabId: string, targetTabId: string | null, placeAfter: boolean) => void;
  onOpenNewTab: () => void;
}

export function RepoTabBar({
  tabs,
  activeTabId,
  newTabActive,
  onSelectTab,
  onCloseTab,
  onReorderTab,
  onOpenNewTab,
}: RepoTabBarProps) {
  const [tabQuery, setTabQuery] = useState("");
  const [draggedTabId, setDraggedTabId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ tabId: string | null; placement: DropPlacement } | null>(null);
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

  function clearDragState() {
    setDraggedTabId(null);
    setDropTarget(null);
  }

  function resolvePlacement(event: DragEvent<HTMLElement>): DropPlacement {
    const bounds = event.currentTarget.getBoundingClientRect();
    return event.clientX - bounds.left > bounds.width / 2 ? "after" : "before";
  }

  function isInternalTabDrag(event: DragEvent<HTMLElement>) {
    return draggedTabId != null && Array.from(event.dataTransfer.types).includes(tabDragType);
  }

  function handleTabDrop(event: DragEvent<HTMLElement>, targetTabId: string) {
    event.preventDefault();
    event.stopPropagation();
    if (!draggedTabId || draggedTabId === targetTabId) {
      clearDragState();
      return;
    }

    const placement = resolvePlacement(event);
    onReorderTab(draggedTabId, targetTabId, placement === "after");
    clearDragState();
  }

  return (
    <section className="repoRail">
      <div
        className="repoTabs"
        onDragOver={(event) => {
          if (!isInternalTabDrag(event) || tabs.length === 0) {
            return;
          }
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          if (event.target === event.currentTarget) {
            setDropTarget({ tabId: null, placement: "after" });
          }
        }}
        onDrop={(event) => {
          const tabId = draggedTabId;
          if (!isInternalTabDrag(event) || !tabId) {
            return;
          }
          event.preventDefault();
          onReorderTab(tabId, null, true);
          clearDragState();
        }}
      >
        {tabs.map((tab) => (
          <div
            key={tab.id}
            className={[
              "repoTab",
              tab.id === activeTabId && !newTabActive ? "isActive" : "",
              draggedTabId === tab.id ? "isDragging" : "",
              dropTarget?.tabId === tab.id && dropTarget.placement === "before" ? "isDropBefore" : "",
              dropTarget?.tabId === tab.id && dropTarget.placement === "after" ? "isDropAfter" : "",
            ].filter(Boolean).join(" ")}
            onDragOver={(event) => {
              if (!isInternalTabDrag(event) || draggedTabId === tab.id) {
                return;
              }
              event.preventDefault();
              event.stopPropagation();
              event.dataTransfer.dropEffect = "move";
              setDropTarget({ tabId: tab.id, placement: resolvePlacement(event) });
            }}
            onDrop={(event) => handleTabDrop(event, tab.id)}
          >
            <button
              className="repoTabButton"
              draggable
              onDragStart={(event) => {
                setDraggedTabId(tab.id);
                setDropTarget({ tabId: tab.id, placement: "after" });
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData(tabDragType, tab.id);
                event.dataTransfer.setData("text/plain", tab.id);
              }}
              onDragEnd={clearDragState}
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
              onDragStart={(event) => event.preventDefault()}
              onClick={() => onCloseTab(tab.id)}
              title={`Close ${tab.name}`}
              aria-label={`Close ${tab.name}`}
            >
              x
            </button>
          </div>
        ))}
        <button
          className={`repoNewTab ${newTabActive ? "isActive" : ""} ${dropTarget?.tabId == null && draggedTabId ? "isDropAfter" : ""}`}
          onClick={onOpenNewTab}
          aria-label="Open new tab"
          title="New Tab"
        >
          <PlusIcon />
        </button>
      </div>
      <div className="repoTabMenuWrapper">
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
      </div>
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
