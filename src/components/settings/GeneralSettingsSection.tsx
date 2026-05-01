import { useState } from "react";
import type { AppPreferences } from "../../types";

interface GeneralSettingsSectionProps {
  draftPreferences: AppPreferences;
  savingPreferences: boolean;
  resettingData: boolean;
  onClose: () => void;
  onPreferencesChange: (preferences: AppPreferences) => void;
  onSavePreferences: (preferences: AppPreferences) => void;
  onResetAllData: () => void;
}

export function GeneralSettingsSection({
  draftPreferences,
  savingPreferences,
  resettingData,
  onClose,
  onPreferencesChange,
  onSavePreferences,
  onResetAllData,
}: GeneralSettingsSectionProps) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  return (
    <>
      <div className="settingsHeader">
        <div>
          <div className="sectionTitle">Preferences</div>
          <h3>General</h3>
          <p>Set the default repository behavior and the graph loading profile.</p>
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

        <div className="settingsDangerZone">
          <h4>Danger Zone</h4>
          <div className="settingsDangerRow">
            <div>
              <strong>Reset HydraGit</strong>
              <span>Removes all HydraGit settings, profiles, and tab history. Your repositories, files, and git history are never touched.</span>
            </div>
            {!showDeleteConfirm ? (
              <button
                className="dangerButton"
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                disabled={resettingData}
              >
                Reset App Data
              </button>
            ) : (
              <div className="settingsConfirmRow">
                <span>This only removes HydraGit app data. Continue?</span>
                <button
                  className="secondaryButton"
                  type="button"
                  onClick={() => setShowDeleteConfirm(false)}
                  disabled={resettingData}
                >
                  Cancel
                </button>
                <button
                  className="dangerButton"
                  type="button"
                  onClick={onResetAllData}
                  disabled={resettingData}
                >
                  {resettingData ? "Resetting..." : "Yes, Reset App Data"}
                </button>
              </div>
            )}
          </div>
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
