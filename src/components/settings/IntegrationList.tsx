import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import type { IntegrationInput, IntegrationProvider, Profile } from "../../types";
import { ProviderLogo } from "../shared/ProviderLogo";
import { Row } from "./SettingsControls";
import { integrationLabels, integrationProviders, isConnected, requiresCustomBaseUrl } from "./settingsShared";

export function IntegrationList({ profile, draft, unsaved, saving, saveButton, onOpen, onChange, onRemove }: {
  profile: Profile;
  /** The provider that is open, with its edits. */
  draft: IntegrationInput | null;
  unsaved: IntegrationProvider[];
  saving: boolean;
  saveButton: ReactNode;
  onOpen: (provider: IntegrationProvider | null) => void;
  onChange: (draft: IntegrationInput) => void;
  onRemove: (provider: IntegrationProvider) => void;
}) {
  function field(label: string, key: Exclude<keyof IntegrationInput, "provider">, placeholder?: string) {
    if (!draft) return null;
    return (
      <Row label={label}>
        <input
          className="field"
          type={key === "access_token" ? "password" : "text"}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          value={draft[key]}
          placeholder={placeholder}
          onChange={(event) => onChange({ ...draft, [key]: event.target.value })}
        />
      </Row>
    );
  }

  return (
    <>
      <p className="settingsNote">HydraGit stores these accounts but does not use them yet.</p>
      {integrationProviders.map((provider) => {
        const isOpen = draft?.provider === provider;
        const connected = isConnected(profile, provider);
        const state = unsaved.includes(provider) ? "Not saved" : connected ? "Saved" : null;

        return (
          <div key={provider} className="integration">
            <button
              className="settingItem"
              type="button"
              aria-expanded={isOpen}
              onClick={() => onOpen(isOpen ? null : provider)}
            >
              <ProviderLogo host={provider} />
              <span className="settingItemText truncate">{integrationLabels[provider]}</span>
              {state ? <span className="settingState">{state}</span> : null}
              <ChevronRight size={14} />
            </button>
            {isOpen ? (
              <div className="settingFields">
                {field("Account label", "account_label")}
                {requiresCustomBaseUrl(provider) ? field("Server address", "base_url", "https://git.example.com") : null}
                {field("Username", "username")}
                {field("Access token", "access_token")}
                <div className="settingActions">
                  {connected ? (
                    <button className="button quiet danger" type="button" onClick={() => onRemove(provider)} disabled={saving}>
                      Remove
                    </button>
                  ) : null}
                  {saveButton}
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </>
  );
}
