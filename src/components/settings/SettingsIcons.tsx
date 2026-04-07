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
          <path d="M12 3v4M12 17v4M4.2 7.2l2.8 2.8M17 14l2.8 2.8M3 12h4M17 12h4M4.2 16.8L7 14M17 10l2.8-2.8M12 9a3 3 0 100 6 3 3 0 000-6z" />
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
          <path d="M16 19v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM17 11l2 2 4-4M17 19h4" />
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
          <path d="M14 3a6 6 0 014.7 9.7L21 15l-2 2-1.5-1.5L15 18l-2-2 1.5-2.5L12 11l2.3-2.3A6 6 0 0114 3zM10 14l-7 7M7 14l3 3" />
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
          <path d="M8 12a3 3 0 013-3h2a3 3 0 010 6h-2a3 3 0 01-3-3zm-5 0a3 3 0 013-3h2m8 6h2a3 3 0 100-6h-2" />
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
          <path d="M12 3v11M8 10l4 4 4-4M5 19h14" />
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
