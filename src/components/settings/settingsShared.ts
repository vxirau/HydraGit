import type {
  GitHost,
  IntegrationProvider,
  Profile,
  ProviderIntegration,
} from "../../types";

export type SettingsSection = "general" | "profiles" | "ssh" | "integrations" | "import";

export const hostLabels: Record<GitHost, string> = {
  GitHub: "GitHub",
  GitLab: "GitLab",
  SelfHostedGitLab: "Self-hosted GitLab",
  GenericGit: "Generic Git",
};

export const integrationProviders: IntegrationProvider[] = [
  "GitHub",
  "GitHubEnterprise",
  "GitLab",
  "GitLabSelfManaged",
  "Bitbucket",
  "BitbucketDataCenter",
  "AzureDevOps",
  "JiraCloud",
  "JiraDataCenter",
  "Trello",
];

export const integrationLabels: Record<IntegrationProvider, string> = {
  GitHub: "GitHub",
  GitHubEnterprise: "GitHub Enterprise Server",
  GitLab: "GitLab",
  GitLabSelfManaged: "GitLab Self-Managed",
  Bitbucket: "Bitbucket",
  BitbucketDataCenter: "Bitbucket Data Center",
  AzureDevOps: "Azure DevOps",
  JiraCloud: "Jira Cloud",
  JiraDataCenter: "Jira Data Center",
  Trello: "Trello",
};

export function requiresCustomBaseUrl(provider: IntegrationProvider) {
  return (
    provider === "GitHubEnterprise" ||
    provider === "GitLabSelfManaged" ||
    provider === "BitbucketDataCenter" ||
    provider === "JiraDataCenter"
  );
}

export function defaultIntegrationBaseUrl(provider: IntegrationProvider) {
  switch (provider) {
    case "GitHub":
      return "https://github.com";
    case "GitLab":
      return "https://gitlab.com";
    case "Bitbucket":
      return "https://bitbucket.org";
    case "AzureDevOps":
      return "https://dev.azure.com";
    case "JiraCloud":
      return "https://your-domain.atlassian.net";
    case "Trello":
      return "https://trello.com";
    default:
      return "";
  }
}

export function createEmptyIntegration(provider: IntegrationProvider): ProviderIntegration {
  return {
    provider,
    connected: false,
    base_url: defaultIntegrationBaseUrl(provider),
    account_label: "",
    username: "",
    access_token: "",
  };
}

export function resolveIntegration(profile: Profile, provider: IntegrationProvider): ProviderIntegration {
  return (
    profile.integrations.find((integration) => integration.provider === provider) ??
    createEmptyIntegration(provider)
  );
}
