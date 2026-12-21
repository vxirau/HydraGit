import { Check, ChevronDown, Plus, Search, X } from "lucide-react";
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
    <>
      <div
        className="tabs"
        role="tablist"
        aria-label="Repositories"
        onDragOver={(event) => {
          if (!isInternalTabDrag(event) || tabs.length === 0) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
        }}
        onDrop={(event) => {
          const tabId = draggedTabId;
          if (!isInternalTabDrag(event) || !tabId) return;
          event.preventDefault();
          onReorderTab(tabId, null, true);
          clearDragState();
        }}
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId && !newTabActive;
          return (
            <div
              key={tab.id}
              className={[
                "tab",
                isActive ? "isActive" : "",
                draggedTabId === tab.id ? "isDragging" : "",
                dropTarget?.tabId === tab.id && dropTarget.placement === "before" ? "isDropBefore" : "",
                dropTarget?.tabId === tab.id && dropTarget.placement === "after" ? "isDropAfter" : "",
              ].filter(Boolean).join(" ")}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData(tabDragType, tab.id);
                event.dataTransfer.setData("text/plain", tab.id);
                // WebKit cancels the drag if the DOM mutates during dragstart,
                // so the re-rendering state update must wait one frame.
                requestAnimationFrame(() => setDraggedTabId(tab.id));
              }}
              onDragEnd={clearDragState}
              onDragOver={(event) => {
                if (!isInternalTabDrag(event) || draggedTabId === tab.id) return;
                event.preventDefault();
                event.stopPropagation();
                event.dataTransfer.dropEffect = "move";
                setDropTarget({ tabId: tab.id, placement: resolvePlacement(event) });
              }}
              onDrop={(event) => handleTabDrop(event, tab.id)}
              onAuxClick={(event) => {
                if (event.button === 1) onCloseTab(tab.id);
              }}
            >
              <button
                className="tabLabel truncate"
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectTab(tab.id)}
                title={tab.path}
              >
                {tab.name}
              </button>
              <button
                className="tabClose"
                type="button"
                onClick={() => onCloseTab(tab.id)}
                aria-label={`Close ${tab.name}`}
              >
                <X size={13} />
              </button>
            </div>
          );
        })}
      </div>
      <button
        className="iconButton"
        type="button"
        onClick={onOpenNewTab}
        aria-label="New tab"
        aria-pressed={newTabActive}
        title="New tab"
      >
        <Plus size={16} />
      </button>
      {/* Only useful once tabs start running out of room. */}
      {tabs.length > 5 ? (
        <details ref={detailsRef} className="popover tabMenu">
          <summary className="iconButton" aria-label="All tabs" title="All tabs">
            <ChevronDown size={16} />
          </summary>
          <div className="menu">
            <label className="search">
              <Search size={14} />
              <input
                value={tabQuery}
                onChange={(event) => setTabQuery(event.target.value)}
                placeholder="Find a tab"
                aria-label="Find a tab"
                autoFocus
              />
            </label>
            <div className="menuList">
              {filteredTabs.map((tab) => (
                <button
                  key={tab.id}
                  className="menuItem"
                  type="button"
                  title={tab.path}
                  onClick={() => {
                    onSelectTab(tab.id);
                    closeMenu();
                  }}
                >
                  <span className="menuItemText truncate">{tab.name}</span>
                  {tab.id === activeTabId && !newTabActive ? <Check size={15} className="menuCheck" /> : null}
                </button>
              ))}
              {filteredTabs.length === 0 ? <div className="menuLabel">No matching tabs</div> : null}
            </div>
          </div>
        </details>
      ) : null}
    </>
  );
}
