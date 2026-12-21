import { CloudDownload, FolderOpen, FolderPlus, Search } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { isMac } from "../../lib/platform";
import type { Profile, RecentRepo } from "../../types";

interface NewTabHubProps {
  profile: Profile | null;
  recentRepos: RecentRepo[];
  search: string;
  onSearchChange: (value: string) => void;
  onOpenRepo: () => void;
  onCloneRepo: () => void;
  onCreateRepo: () => void;
  onOpenRecent: (path: string) => void;
  onCreateProfile?: () => void;
}

export function NewTabHub({
  profile,
  recentRepos,
  search,
  onSearchChange,
  onOpenRepo,
  onCloneRepo,
  onCreateRepo,
  onOpenRecent,
  onCreateProfile,
}: NewTabHubProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const query = useDeferredValue(search.trim().toLowerCase());
  const repos = useMemo(
    () => recentRepos.filter((repo) => `${repo.name} ${repo.path}`.toLowerCase().includes(query)),
    [query, recentRepos],
  );
  const selected = Math.min(selectedIndex, repos.length - 1);

  useEffect(() => {
    listRef.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  if (!profile) {
    return (
      <main className="welcome">
        <img className="hydra" src="/hydragit.png" alt="" width={200} height={200} />
        <h1>Create a profile with your name and email</h1>
        {onCreateProfile ? (
          <button className="button primary" type="button" onClick={onCreateProfile}>
            Create profile…
          </button>
        ) : null}
      </main>
    );
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && search) {
      onSearchChange("");
    } else if (event.key === "Escape") {
      // The app's "go back" ignores Escape inside text fields, and this field
      // always has the focus. Hand the key over once there is nothing to clear.
      event.currentTarget.blur();
      document.body.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    } else if (event.key === "ArrowDown") {
      setSelectedIndex(Math.min(selected + 1, repos.length - 1));
    } else if (event.key === "ArrowUp") {
      setSelectedIndex(Math.max(selected - 1, 0));
    } else if (event.key === "Enter" && repos[selected]) {
      onOpenRecent(repos[selected].path);
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <main className="hub">
      <img className="hydra" src="/hydragit.png" alt="" width={120} height={120} />
      {recentRepos.length > 0 ? (
        <>
          <label className="search">
            <Search size={14} />
            <input
              value={search}
              onChange={(event) => {
                onSearchChange(event.target.value);
                setSelectedIndex(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Find a recent repository"
              role="combobox"
              aria-label="Find a recent repository"
              aria-expanded
              aria-controls="recentRepos"
              aria-activedescendant={repos[selected] ? `recentRepo${selected}` : undefined}
              spellCheck={false}
              autoFocus
            />
          </label>
          <div ref={listRef} id="recentRepos" className="hubRecents" role="listbox" aria-label="Recent repositories">
            {repos.map((repo, index) => (
              <button
                key={repo.path}
                id={`recentRepo${index}`}
                className="hubRow"
                type="button"
                role="option"
                aria-selected={index === selected}
                tabIndex={-1}
                onClick={() => onOpenRecent(repo.path)}
                title={repo.path}
              >
                <span className="monogram" style={{ "--tint": `var(--lane-${tintOf(repo.name)})` } as CSSProperties} aria-hidden="true">
                  {repo.name.charAt(0).toUpperCase()}
                </span>
                <span className="hubName truncate">{repo.name}</span>
                <span className="hubPath truncate">{location(repo)}</span>
              </button>
            ))}
            {repos.length === 0 ? <p className="hubEmpty truncate">No match for “{search.trim()}”</p> : null}
          </div>
        </>
      ) : null}
      <div className="hubActions">
        <HubAction icon={<FolderOpen size={15} />} label="Open…" keys="O" onClick={onOpenRepo} />
        <HubAction icon={<CloudDownload size={15} />} label="Clone…" keys="O" shift onClick={onCloneRepo} />
        <HubAction icon={<FolderPlus size={15} />} label="Create…" keys="N" onClick={onCreateRepo} />
      </div>
    </main>
  );
}

function HubAction({ icon, label, keys, shift = false, onClick }: {
  icon: ReactNode;
  label: string;
  keys: string;
  shift?: boolean;
  onClick: () => void;
}) {
  return (
    <button className="hubRow" type="button" onClick={onClick}>
      {icon}
      <span>{label}</span>
      <span className="hubKeys">
        {isMac ? `${shift ? "⇧" : ""}⌘${keys}` : `Ctrl+${shift ? "Shift+" : ""}${keys}`}
      </span>
    </button>
  );
}

/** One of the graph's colors, always the same for a name. Lane 0 stays for the current branch. */
function tintOf(name: string) {
  let sum = 0;
  for (const character of name) sum = (sum * 31 + character.charCodeAt(0)) % 9973;
  return 1 + (sum % 6);
}

/** The folder a repository is in, or its whole path when the folder has another name. */
function location({ name, path }: RecentRepo) {
  const parts = path.split(/[\\/]/);
  const shown = parts[parts.length - 1] === name ? path.slice(0, -name.length - 1) : path;
  return shown.replace(/^(\/Users\/[^/]+|\/home\/[^/]+|[A-Z]:\\Users\\[^\\]+)(?=[\\/]|$)/, "~") || "/";
}
