import type { ReactNode } from "react";
import type { IntegrationProvider } from "../../types";

interface SettingsGlyphProps {
  glyph: ReactNode;
}

function SettingsGlyph({ glyph }: SettingsGlyphProps) {
  return <span className="settingsGlyph" aria-hidden="true">{glyph}</span>;
}

export function GeneralSettingsIcon() {
  return (
    <SettingsGlyph
      glyph={
        <svg viewBox="0 0 24 24">
          <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.74v-.51a2 2 0 0 1 1-1.72l.15-.1a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      }
    />
  );
}

export function ProfilesSettingsIcon() {
  return (
    <SettingsGlyph
      glyph={
        <svg viewBox="0 0 24 24">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      }
    />
  );
}

export function SshSettingsIcon() {
  return (
    <SettingsGlyph
      glyph={
        <svg viewBox="0 0 24 24">
          <circle cx="7.5" cy="15.5" r="5.5" />
          <path d="m21 2-9.6 9.6" />
          <path d="m15.5 7.5 2 2" />
          <path d="m18 5 2 2" />
        </svg>
      }
    />
  );
}

export function IntegrationsSettingsIcon() {
  return (
    <SettingsGlyph
      glyph={
        <svg viewBox="0 0 24 24">
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      }
    />
  );
}

export function ImportSettingsIcon() {
  return (
    <SettingsGlyph
      glyph={
        <svg viewBox="0 0 24 24">
          <path d="M12 3v12" />
          <path d="m7 10 5 5 5-5" />
          <path d="M5 21h14" />
        </svg>
      }
    />
  );
}

export function IntegrationProviderIcon({ provider }: { provider: IntegrationProvider }) {
  const glyph = (() => {
    switch (provider) {
      case "GitHub":
      case "GitHubEnterprise":
        return "GH";
      case "GitLab":
      case "GitLabSelfManaged":
        return "GL";
      case "Bitbucket":
      case "BitbucketDataCenter":
        return "BB";
      case "AzureDevOps":
        return "AZ";
      case "JiraCloud":
      case "JiraDataCenter":
        return "JR";
      case "Trello":
        return "TR";
      default:
        return "IN";
    }
  })();

  return <span className="settingsProviderBadge" aria-hidden="true">{glyph}</span>;
}
