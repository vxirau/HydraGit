import { useDeferredValue, useMemo } from "react";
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
}: NewTabHubProps) {
  const deferredSearch = useDeferredValue(search.trim().toLowerCase());
  const filteredRecents = useMemo(() => {
    if (!deferredSearch) {
      return recentRepos;
    }

    return recentRepos.filter((repo) => {
      const haystack = `${repo.name} ${repo.path}`.toLowerCase();
      return haystack.includes(deferredSearch);
    });
  }, [deferredSearch, recentRepos]);

  return (
    <main className="newTabHub">
      <section className="newTabPanel newTabPanelFull">
        <div className="newTabHeader">
          <div>
            <h2>Repositories</h2>
            <p>
              {profile
                ? `Open, clone, or create repositories inside ${profile.name}.`
                : "Create a profile to start opening repositories in tabs."}
            </p>
          </div>
          <div className="newTabBadge">New Tab</div>
        </div>

        <div className="newTabActions">
          <button className="secondaryButton" onClick={onOpenRepo} disabled={!profile}>
            Open
          </button>
          <button className="secondaryButton" onClick={onCloneRepo} disabled={!profile}>
            Clone
          </button>
          <button className="secondaryButton" onClick={onCreateRepo} disabled={!profile}>
            Create
          </button>
        </div>

        <input
          className="newTabSearch"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search repositories"
        />

        <div className="recentList">
          <div className="sectionTitle">Recent</div>
          <div className="recentRows">
            {filteredRecents.map((repo) => (
              <button key={repo.path} className="recentRow" onClick={() => onOpenRecent(repo.path)}>
                <strong>{repo.name}</strong>
                <span>{repo.path}</span>
              </button>
            ))}
            {filteredRecents.length === 0 ? (
              <div className="emptyList">No recent repositories</div>
            ) : null}
          </div>
        </div>
      </section>
    </main>
  );
}
