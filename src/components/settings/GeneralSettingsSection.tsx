import type { AppPreferences } from "../../types";

interface GeneralSettingsSectionProps {
  draftPreferences: AppPreferences;
  savingPreferences: boolean;
  onClose: () => void;
  onPreferencesChange: (preferences: AppPreferences) => void;
  onSavePreferences: (preferences: AppPreferences) => void;
}

export function GeneralSettingsSection({
  draftPreferences,
  savingPreferences,
  onClose,
  onPreferencesChange,
  onSavePreferences,
}: GeneralSettingsSectionProps) {
  return (
    <>
      <div className="settingsHeader">
        <div>
          <div className="sectionTitle">Preferences</div>
          <h3>General</h3>
          <p>Persisted desktop defaults for graph loading, fetch behavior, and repository creation.</p>
        </div>
      </div>

      <div className="settingsSectionBody">
        <div className="fieldGrid">
          <label>
            <span>Auto-fetch interval</span>
            <input
              type="number"
              min="0"
              max="60"
              value={draftPreferences.auto_fetch_interval_minutes}
              onChange={(event) =>
                onPreferencesChange({
                  ...draftPreferences,
                  auto_fetch_interval_minutes: Number(event.target.value || 0),
                })
              }
            />
            <small>In minutes. `0` disables automatic fetch for now.</small>
          </label>

          <label>
            <span>Initial commits in graph</span>
            <input
              type="number"
              min="50"
              max="5000"
              step="50"
              value={draftPreferences.graph_commit_limit}
              onChange={(event) =>
                onPreferencesChange({
                  ...draftPreferences,
                  graph_commit_limit: Number(event.target.value || 250),
                })
              }
            />
            <small>Controls how many commits HydraGit loads into the graph initially.</small>
          </label>

          <label className="fieldSpan">
            <span>Default branch name</span>
            <input
              value={draftPreferences.default_branch_name}
              onChange={(event) =>
                onPreferencesChange({
                  ...draftPreferences,
                  default_branch_name: event.target.value,
                })
              }
            />
            <small>Used when initializing new repositories from HydraGit.</small>
          </label>
        </div>

        <div className="settingsToggleList">
          <label className="settingsToggleRow">
            <div>
              <strong>Auto-prune on fetch</strong>
              <span>Prunes deleted remote refs whenever you fetch from the UI.</span>
            </div>
            <input
              type="checkbox"
              checked={draftPreferences.auto_prune}
              onChange={(event) =>
                onPreferencesChange({
                  ...draftPreferences,
                  auto_prune: event.target.checked,
                })
              }
            />
          </label>

          <label className="settingsToggleRow">
            <div>
              <strong>Lazy load graph</strong>
              <span>Keeps the commit graph lighter on larger repositories.</span>
            </div>
            <input
              type="checkbox"
              checked={draftPreferences.lazy_load_graph}
              onChange={(event) =>
                onPreferencesChange({
                  ...draftPreferences,
                  lazy_load_graph: event.target.checked,
                })
              }
            />
          </label>

          <label className="settingsToggleRow">
            <div>
              <strong>Remember tabs</strong>
              <span>Keep profile-specific tabs persisted between app launches.</span>
            </div>
            <input
              type="checkbox"
              checked={draftPreferences.remember_tabs}
              onChange={(event) =>
                onPreferencesChange({
                  ...draftPreferences,
                  remember_tabs: event.target.checked,
                })
              }
            />
          </label>
        </div>
      </div>

      <div className="modalActions">
        <button className="secondaryButton" type="button" onClick={onClose}>
          Close
        </button>
        <button
          className="primaryButton"
          type="button"
          onClick={() => onSavePreferences(draftPreferences)}
          disabled={savingPreferences || !draftPreferences.default_branch_name.trim()}
        >
          {savingPreferences ? "Saving..." : "Save Preferences"}
        </button>
      </div>
    </>
  );
}
