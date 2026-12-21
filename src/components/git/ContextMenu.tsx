import { Fragment, useEffect, useLayoutEffect, useRef, type MouseEvent } from "react";
import { createPortal } from "react-dom";

export interface MenuPoint {
  x: number;
  y: number;
}

export interface MenuEntry {
  label: string;
  /** Spoken name, when the label alone does not say what it acts on. */
  hint?: string;
  run: () => void;
  disabled?: boolean;
  danger?: boolean;
}

/** Where a menu opens: at the pointer on a right-click, below the button on a click. */
export function menuPoint(event: MouseEvent<HTMLElement>): MenuPoint {
  event.preventDefault();
  if (event.type === "contextmenu") {
    return { x: event.clientX, y: event.clientY };
  }
  const { left, bottom } = event.currentTarget.getBoundingClientRect();
  return { x: left, y: bottom + 4 };
}

/** Groups are separated by a line. */
export function ContextMenu({ at, groups, onClose }: { at: MenuPoint; groups: MenuEntry[][]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return undefined;
    const { width, height } = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(at.x, window.innerWidth - width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(at.y, window.innerHeight - height - 8))}px`;
  }, [at]);

  useLayoutEffect(() => {
    const menu = ref.current;
    const opener = document.activeElement;
    menu?.focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      if (opener instanceof HTMLElement && (active === document.body || menu?.contains(active))) {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    const close = () => closeRef.current();
    const closeOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Node && ref.current?.contains(event.target))) close();
    };
    // Captured on the window, so the view underneath does not react to the same key.
    const handleKey = (event: KeyboardEvent) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (step) {
        const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button:enabled") ?? [])];
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        items[index < 0 ? (step > 0 ? 0 : items.length - 1) : (index + step + items.length) % items.length]?.focus();
      } else if (event.key === "Escape" || event.key === "Tab") {
        close();
      } else {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    };

    window.addEventListener("pointerdown", closeOutside);
    window.addEventListener("keydown", handleKey, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", closeOutside);
      window.removeEventListener("keydown", handleKey, true);
      window.removeEventListener("resize", close);
    };
  }, []);

  return createPortal(
    <div ref={ref} className="menu paneMenu" role="menu" tabIndex={-1} onContextMenu={(event) => event.preventDefault()}>
      {groups.filter((group) => group.length > 0).map((group, index) => (
        <Fragment key={group[0].label}>
          {index > 0 ? <div className="menuSeparator" role="separator" /> : null}
          {group.map((entry) => (
            <button
              key={entry.label}
              className={`menuItem ${entry.danger ? "danger" : ""}`}
              type="button"
              role="menuitem"
              aria-label={entry.hint}
              disabled={entry.disabled}
              onClick={() => {
                entry.run();
                onClose();
              }}
            >
              {entry.label}
            </button>
          ))}
        </Fragment>
      ))}
    </div>,
    document.body,
  );
}
