import type { GitHost } from "../../types";

interface ProviderLogoProps {
  host: GitHost | null;
  className?: string;
}

export function ProviderLogo({ host, className = "providerLogo" }: ProviderLogoProps) {
  return (
    <span className={className} aria-hidden="true">
      {renderLogo(host)}
    </span>
  );
}

function renderLogo(host: GitHost | null) {
  switch (host) {
    case "GitHub":
      return (
        <svg viewBox="0 0 24 24" className="providerLogoSvg providerLogoGitHub">
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.27-.01-1.01-.02-1.99-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.18-3.1-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.04 11.04 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.24 2.76.12 3.05.74.81 1.18 1.84 1.18 3.1 0 4.42-2.69 5.39-5.25 5.68.41.36.78 1.06.78 2.13 0 1.54-.01 2.78-.01 3.16 0 .31.21.68.8.56C20.21 21.39 23.5 17.07 23.5 12 23.5 5.65 18.35.5 12 .5Z"
          />
        </svg>
      );
    case "GitLab":
    case "SelfHostedGitLab":
      return (
        <svg viewBox="0 0 24 24" className="providerLogoSvg providerLogoGitLab">
          <path
            fill="#E24329"
            d="M12 21.5 7.6 9.4h8.8L12 21.5Z"
          />
          <path
            fill="#FC6D26"
            d="m12 21.5-4.4-12.1H1.7L12 21.5Z"
          />
          <path
            fill="#FCA326"
            d="M1.7 9.4 0.4 13.5a.9.9 0 0 0 .33 1L12 21.5 1.7 9.4Z"
          />
          <path
            fill="#E24329"
            d="M1.7 9.4h5.9L5.06 1.6a.45.45 0 0 0-.86 0L1.7 9.4Z"
          />
          <path
            fill="#FC6D26"
            d="m12 21.5 4.4-12.1h5.9L12 21.5Z"
          />
          <path
            fill="#FCA326"
            d="m22.3 9.4 1.3 4.1a.9.9 0 0 1-.33 1L12 21.5 22.3 9.4Z"
          />
          <path
            fill="#E24329"
            d="M22.3 9.4h-5.9L19 1.6a.45.45 0 0 1 .86 0l2.45 7.8Z"
          />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" className="providerLogoSvg providerLogoGeneric">
          <path
            fill="currentColor"
            d="M23.55 11.21 12.79.45a1.54 1.54 0 0 0-2.18 0L8.4 2.66l2.84 2.84a1.83 1.83 0 0 1 2.32 2.33l2.74 2.74a1.83 1.83 0 1 1-1.1 1.03l-2.55-2.56v6.73a1.83 1.83 0 1 1-1.5-.04V9a1.83 1.83 0 0 1-1-2.4L7.36 3.78.45 10.6a1.54 1.54 0 0 0 0 2.18l10.76 10.77a1.54 1.54 0 0 0 2.18 0l10.16-10.16a1.54 1.54 0 0 0 0-2.18Z"
          />
        </svg>
      );
  }
}
