import { Ellipsis } from "lucide-react";
import { useState, type MouseEvent } from "react";
import type { FileChange } from "../../types";
import { ContextMenu, menuPoint, type MenuPoint } from "./ContextMenu";
import { FileIcon } from "./FileIcon";
import { splitPath } from "./fileTree";
import { PaneGroup } from "./PaneGroup";

interface ConflictPanelProps {
  busy: boolean;
  /** Git swaps the sides during a rebase: "ours" is the branch being rebased onto. */
  rebasing: boolean;
  conflicted: FileChange[];
  loadingConflictPath: string | null;
  onResolveSide: (filePath: string, side: "ours" | "theirs") => void;
  onMerge: (filePath: string) => void;
}

export function ConflictPanel({
  busy,
  rebasing,
  conflicted,
  loadingConflictPath,
  onResolveSide,
  onMerge,
}: ConflictPanelProps) {
  const [menu, setMenu] = useState<{ at: MenuPoint; path: string } | null>(null);
  const disabled = busy || loadingConflictPath !== null;
  const openMenu = (event: MouseEvent<HTMLElement>, path: string) => setMenu({ at: menuPoint(event), path });

  return (
    <PaneGroup title="Conflicts" count={conflicted.length}>
      <ul>
        {conflicted.map(({ path }) => {
          const { name, directory } = splitPath(path);
          return (
            <li key={path} className="paneRow conflictRow" title={path} onContextMenu={(event) => openMenu(event, path)}>
              <FileIcon name={name} />
              <span className="rowName">{name}</span>
              <span className="rowDetail">{directory}</span>
              <button className="button compact" type="button" disabled={disabled}
                aria-label={`Resolve conflicts in ${path}`} onClick={() => onMerge(path)}>
                {loadingConflictPath === path ? "Opening…" : "Resolve"}
              </button>
              <button className="iconButton small" type="button" disabled={disabled} title="Keep one side"
                aria-label={`Keep one side of ${path}`} aria-haspopup="menu" onClick={(event) => openMenu(event, path)}>
                <Ellipsis size={15} />
              </button>
            </li>
          );
        })}
      </ul>
      {menu ? (
        <ContextMenu
          at={menu.at}
          onClose={() => setMenu(null)}
          groups={[[
            {
              label: rebasing ? "Keep upstream" : "Keep current",
              hint: `Use ${rebasing ? "upstream" : "current"} version of ${menu.path}`,
              disabled,
              run: () => onResolveSide(menu.path, "ours"),
            },
            {
              label: rebasing ? "Keep mine" : "Keep incoming",
              hint: `Use ${rebasing ? "my" : "incoming"} version of ${menu.path}`,
              disabled,
              run: () => onResolveSide(menu.path, "theirs"),
            },
          ]]}
        />
      ) : null}
    </PaneGroup>
  );
}
