import type {
  IntegrationInput,
  IntegrationProvider,
  Profile,
} from "../../types";
import { IntegrationProviderIcon } from "./SettingsIcons";
import {
  createEmptyIntegration,
  defaultIntegrationBaseUrl,
  integrationLabels,
  integrationProviders,
  requiresCustomBaseUrl,
  resolveIntegration,
} from "./settingsShared";

interface IntegrationsSettingsSectionProps {
  activeProfile: Profile | null;
  selectedIntegrationProvider: IntegrationProvider;
  integrationDraft: IntegrationInput;
  savingIntegrations: boolean;
  onClose: () => void;
  onSelectIntegrationProvider: (provider: IntegrationProvider) => void;
  onIntegrationDraftChange: (draft: IntegrationInput) => void;
  onUpdateIntegration: (profileId: string, input: IntegrationInput) => void;
  onDisconnectIntegration: (profileId: string, provider: IntegrationProvider) => void;
}

export function IntegrationsSettingsSection({
  activeProfile,
  selectedIntegrationProvider,
  integrationDraft,
  savingIntegrations,
  onClose,
  onSelectIntegrationProvider,
  onIntegrationDraftChange,
  onUpdateIntegration,
  onDisconnectIntegration,
}: IntegrationsSettingsSectionProps) {
  const profile = activeProfile;
  const selectedIntegration = profile
    ? resolveIntegration(profile, selectedIntegrationProvider)
    : createEmptyIntegration(selectedIntegrationProvider);
  const needsBaseUrl = requiresCustomBaseUrl(selectedIntegrationProvider);
  const canConnect =
    !!profile &&
    (!!integrationDraft.account_label.trim() || !!integrationDraft.username.trim()) &&
    !!integrationDraft.access_token.trim() &&
    (!needsBaseUrl || !!integrationDraft.base_url.trim());

  return (
    <>
      <div className="settingsHeader">
        <div>
          <div className="sectionTitle">Connected Services</div>
          <h3>Integrations</h3>
          <p>
            Store provider connection details per profile so GitHub, GitLab, Bitbucket, Azure,
            Jira, and Trello contexts stay separated.
          </p>
        </div>
      </div>

      <div className="settingsSectionBody settingsIntegrationsLayout">
        <div className="settingsIntegrationList">
          {integrationProviders.map((provider) => {
            const integration = profile
              ? resolveIntegration(profile, provider)
              : createEmptyIntegration(provider);

            return (
              <button
                key={provider}
                className={`settingsIntegrationRow ${selectedIntegrationProvider === provider ? "isSelected" : ""}`}
                type="button"
                onClick={() => onSelectIntegrationProvider(provider)}
              >
                <div className="settingsRowIdentity">
                  <IntegrationProviderIcon provider={provider} />
                  <div>
                    <strong>{integrationLabels[provider]}</strong>
                    <span className="settingsRowMetaText">
                      {integration.connected
                        ? integration.account_label || integration.username || "Connected"
                        : "Not connected"}
                    </span>
                  </div>
                </div>
                <span className={`settingsConnectionBadge ${integration.connected ? "isConnected" : ""}`}>
                  {integration.connected ? "Connected" : "Offline"}
                </span>
              </button>
            );
          })}
        </div>

        <div className="newTabInfoCard settingsProfileCard">
          <div className="settingsProfileEditorHeader">
            <div>
              <h3>{integrationLabels[selectedIntegrationProvider]}</h3>
              <p>
                {selectedIntegration.connected
                  ? "This provider is currently connected for the active profile."
                  : "Configure a provider account for the active profile."}
              </p>
            </div>
            {selectedIntegration.connected ? (
              <span className="settingsConnectionBadge isConnected">Connected</span>
            ) : null}
          </div>

          {!profile ? (
            <div className="settingsEmptyState">
              <h4>No active profile</h4>
              <p>Create or select a profile before configuring provider integrations.</p>
            </div>
          ) : (
            <>
              <div className="fieldGrid">
                <label className={needsBaseUrl ? "" : "fieldSpan"}>
                  <span>Account label</span>
                  <input
                    value={integrationDraft.account_label}
                    onChange={(event) =>
                      onIntegrationDraftChange({
                        ...integrationDraft,
                        account_label: event.target.value,
                      })
                    }
                    placeholder="Victor Xirau"
                  />
                </label>
                {needsBaseUrl ? (
                  <label>
                    <span>Base URL</span>
                    <input
                      value={integrationDraft.base_url}
                      onChange={(event) =>
                        onIntegrationDraftChange({
                          ...integrationDraft,
                          base_url: event.target.value,
                        })
                      }
                      placeholder={
                        defaultIntegrationBaseUrl(selectedIntegrationProvider) ||
                        "https://git.company.internal"
                      }
                    />
                  </label>
                ) : null}
                <label className={needsBaseUrl ? "" : "fieldSpan"}>
                  <span>Username or handle</span>
                  <input
                    value={integrationDraft.username}
                    onChange={(event) =>
                      onIntegrationDraftChange({
                        ...integrationDraft,
                        username: event.target.value,
                      })
                    }
                    placeholder="vxirau"
                  />
                </label>
                <label className="fieldSpan">
                  <span>Personal access token</span>
                  <input
                    type="password"
                    value={integrationDraft.access_token}
                    onChange={(event) =>
                      onIntegrationDraftChange({
                        ...integrationDraft,
                        access_token: event.target.value,
                      })
                    }
                    placeholder="Paste a token for this provider"
                  />
                  <small>Stored locally for now. A later pass can move this into the macOS keychain.</small>
                </label>
              </div>

              <div className="newTabInfoCard settingsIntegrationMetaCard">
                <div className="sectionTitle">Scope</div>
                <p>
                  This connection belongs only to <strong>{profile.name}</strong>. Switching profiles
                  will switch provider accounts with it.
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="modalActions">
        <button className="secondaryButton" type="button" onClick={onClose}>
          Close
        </button>
        {profile && selectedIntegration.connected ? (
          <button
            className="secondaryButton dangerButton"
            type="button"
            onClick={() => onDisconnectIntegration(profile.id, selectedIntegrationProvider)}
            disabled={savingIntegrations}
          >
            Disconnect
          </button>
        ) : null}
        <button
          className="primaryButton"
          type="button"
          onClick={() => {
            if (profile) {
              onUpdateIntegration(profile.id, integrationDraft);
            }
          }}
          disabled={savingIntegrations || !canConnect}
        >
          {savingIntegrations
            ? "Saving..."
            : selectedIntegration.connected
              ? "Update Connection"
              : "Connect"}
        </button>
      </div>
    </>
  );
}
