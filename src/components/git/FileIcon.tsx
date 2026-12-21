import {
  File, FileBraces, FileCode, FileCog, FileImage, FileLock, FileText, Folder, Package, type LucideIcon,
} from "lucide-react";
import type { FileChange } from "../../types";

// Icon, lane color and the extensions it stands for.
const types: Array<[LucideIcon, number, string]> = [
  [FileCode, 1, "ts tsx js jsx mjs cjs mts cts vue svelte"],
  [FileCode, 2, "rs go py rb java kt swift c h cc cpp hpp cs php lua zig ex exs sh zsh bash ps1 sql"],
  [FileCode, 3, "css scss sass less html htm xml"],
  [FileBraces, 5, "json jsonc"],
  [FileCog, 5, "yml yaml toml ini env conf config plist gitignore gitattributes editorconfig"],
  [FileLock, 6, "lock"],
  [FileImage, 4, "png jpg jpeg gif webp avif svg ico icns bmp pdf"],
  [FileText, 6, "md mdx txt rst csv log"],
];
const byExtension = new Map(
  types.flatMap(([Icon, lane, extensions]) => extensions.split(" ").map((name) => [name, { Icon, lane }] as const)),
);

export function FileIcon({ name, kind }: { name: string; kind?: FileChange["kind"] }) {
  const { Icon, lane } = kind === "submodule" ? { Icon: Package, lane: 3 }
    : kind === "directory" ? { Icon: Folder, lane: 6 }
    : byExtension.get(name.slice(name.lastIndexOf(".") + 1).toLowerCase()) ?? { Icon: File, lane: 6 };
  return <Icon size={14} className="rowIcon" color={`var(--lane-${lane})`} />;
}
