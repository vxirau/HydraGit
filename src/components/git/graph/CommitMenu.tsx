import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { HistoryEntry } from "../../../types";

export interface CommitActions {
  onCheckoutCommit: (commitHash: string) => void;
  onCreateBranchFromCommit: (commitHash: string) => void;
  onCherryPickCommit: (commitHash: string) => void;
  onRevertCommit: (commitHash: string) => void;
  onOpenCommitOnRemote: (commitHash: string) => void;
  onUndoLastCommit: () => void;
  onCheckoutBranch?: (branchName: string) => void;
}

export function CommitMenu({
  entry,
  x,
  y,
  actions,
  onClose,
}: {
  entry: HistoryEntry;
  x: number;
  y: number;
  actions: CommitActions;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);

  const [opener] = useState(() => document.activeElement);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const { width, height } = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - height - 8))}px`;
    menu.focus();
  }, [x, y]);

  useEffect(() => () => {
    // An action may have moved the focus into a dialog; leave it there then.
    if (opener instanceof HTMLElement && document.activeElement === document.body) {
      opener.focus({ preventScroll: true });
    }
  }, [opener]);

  useEffect(() => {
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Escape also leaves the selected commit; here it only closes the menu.
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("pointerdown", onClose);
    window.addEventListener("keydown", closeOnEscape, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("pointerdown", onClose);
      window.removeEventListener("keydown", closeOnEscape, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled")];
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "ArrowDown" ? current + 1 : Math.max(current, 0) - 1;
    items[(next + items.length) % items.length]?.focus();
  }

  const branch = entry.refs.find((ref) => ref.kind === "local_branch" && !ref.current)?.name;
  const isCurrentTip = entry.refs.some((ref) => ref.current || ref.kind === "head");
  const { onCheckoutBranch } = actions;

  const item = (label: string, action: () => void, options?: { disabled?: boolean; title?: string }) => (
    <button
      type="button"
      className="menuItem"
      role="menuitem"
      {...options}
      onClick={() => {
        onClose();
        action();
      }}
    >
      <span className="truncate">{label}</span>
    </button>
  );

  return (
    <div
      ref={menuRef}
      className="menu commitMenu"
      role="menu"
      aria-label={`Commit ${entry.hash}`}
      tabIndex={-1}
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={moveFocus}
    >
      {branch && onCheckoutBranch ? item(`Check out ${branch}`, () => onCheckoutBranch(branch), { title: branch }) : null}
      {item("Check out commit…", () => actions.onCheckoutCommit(entry.hash))}
      {item("Create branch here…", () => actions.onCreateBranchFromCommit(entry.hash))}
      <div className="menuSeparator" />
      {item("Cherry-pick commit", () => actions.onCherryPickCommit(entry.hash))}
      {item("Revert commit", () => actions.onRevertCommit(entry.hash))}
      {item("Undo last commit…", () => actions.onUndoLastCommit(), {
        disabled: !isCurrentTip,
        title: isCurrentTip
          ? "Move the current branch back one commit and keep the changes in your working tree"
          : "Undo is only available on the checked out branch tip",
      })}
      <div className="menuSeparator" />
      {item("Copy commit hash", () => void navigator.clipboard.writeText(entry.full_hash).catch(() => undefined))}
      {item("View on remote host", () => actions.onOpenCommitOnRemote(entry.full_hash))}
    </div>
  );
}
