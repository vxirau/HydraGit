import type { ComponentPropsWithoutRef } from "react";
import gitKrakenIcon from "../../assets/import-sources/gitkraken.svg";
import gitnuroIcon from "../../assets/import-sources/gitnuro.svg";
import lithiumGitIcon from "../../assets/import-sources/lithiumgit.svg";
import placeholderIcon from "../../assets/import-sources/placeholder.svg";
import sourceGitIcon from "../../assets/import-sources/sourcegit.svg";

export type ImportSourceKey = "gitkraken" | "sourcegit" | "gitnuro" | "lithiumgit";

const importSourceIcons: Record<ImportSourceKey, string> = {
  gitkraken: gitKrakenIcon,
  sourcegit: sourceGitIcon,
  gitnuro: gitnuroIcon,
  lithiumgit: lithiumGitIcon,
};

const importSourceLabels: Record<ImportSourceKey, string> = {
  gitkraken: "GitKraken",
  sourcegit: "SourceGit",
  gitnuro: "Gitnuro",
  lithiumgit: "LithiumGit",
};

export interface ImportSourceIconProps
  extends Omit<ComponentPropsWithoutRef<"img">, "src" | "alt" | "width" | "height"> {
  source: ImportSourceKey | string;
  size?: number;
  title?: string;
}

export function ImportSourceIcon({
  source,
  size = 22,
  className,
  title,
  style,
  ...rest
}: ImportSourceIconProps) {
  const key = source in importSourceIcons ? (source as ImportSourceKey) : null;
  const src = key ? importSourceIcons[key] : placeholderIcon;
  const label = key ? importSourceLabels[key] : "Import source";
  const resolvedTitle = title ?? label;

  return (
    <img
      src={src}
      alt={resolvedTitle}
      title={resolvedTitle}
      width={size}
      height={size}
      className={className}
      style={{
        display: "block",
        width: size,
        height: size,
        ...style,
      }}
      {...rest}
    />
  );
}

export const importSourceIconMap = importSourceIcons;
export const importSourceLabelMap = importSourceLabels;
