import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

interface ModalProps {
  label: string;
  className: string;
  onClose: () => void;
  onKeyDown?: (event: KeyboardEvent) => void;
  children: ReactNode;
}

/** Scrim, focus and Escape for everything that covers the workspace. */
export function Modal({ label, className, onClose, onKeyDown, children }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement;
    (ref.current?.querySelector("input") ?? ref.current)?.focus();

    // Captured before the app's own Escape handler, which skips text fields and
    // would close the merge resolver without asking.
    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      event.stopPropagation();
      closeRef.current();
    }
    window.addEventListener("keydown", handleEscape, true);
    return () => {
      window.removeEventListener("keydown", handleEscape, true);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  function keepFocusInside(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab") return;
    const items = ref.current?.querySelectorAll<HTMLElement>(
      "button:not(:disabled), input, select, textarea",
    );
    if (!items?.length) return;
    const edge = event.shiftKey ? items[0] : items[items.length - 1];
    const focused = document.activeElement;
    if (focused !== edge && !(event.shiftKey && focused === ref.current)) return;
    event.preventDefault();
    (event.shiftKey ? items[items.length - 1] : items[0]).focus();
  }

  return (
    <div
      className="modalBackdrop"
      // On press, so that selecting text and letting go outside does not close it.
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div ref={ref} className={className} role="dialog" aria-modal="true" aria-label={label}
        tabIndex={-1} onKeyDown={(event) => {
          keepFocusInside(event);
          onKeyDown?.(event);
        }}>
        {children}
      </div>
    </div>
  );
}
