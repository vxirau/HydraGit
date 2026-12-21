import type {
  GitHost,
  IntegrationInput,
  IntegrationProvider,
  Profile,
} from "../../types";

export type SettingsSection = "general" | "git" | "profiles" | "import" | "reset";

/** Lets a page with an unsaved form ask before the user leaves it. */
export interface LeaveGuard {
  useDirty: (dirty: boolean) => void;
  leave: (action: () => void) => void;
}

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

export function isConnected(profile: Profile, provider: IntegrationProvider) {
  return profile.integrations.some((item) => item.provider === provider && item.connected);
}

export function savedIntegration(profile: Profile, provider: IntegrationProvider): IntegrationInput {
  const saved = profile.integrations.find((item) => item.provider === provider);
  return {
    provider,
    base_url: saved?.base_url || defaultIntegrationBaseUrl(provider),
    account_label: saved?.account_label ?? "",
    username: saved?.username ?? "",
    access_token: saved?.access_token ?? "",
  };
}

export function canSaveIntegration(draft: IntegrationInput) {
  return (
    (draft.account_label.trim() !== "" || draft.username.trim() !== "") &&
    draft.access_token.trim() !== "" &&
    (!requiresCustomBaseUrl(draft.provider) || draft.base_url.trim() !== "")
  );
}

/** For flat form values that are always built with the same key order. */
export function isSame<T extends object>(a: T, b: T) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function trimmed<T extends object>(input: T): T {
  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key, typeof value === "string" ? value.trim() : value]),
  ) as T;
}
