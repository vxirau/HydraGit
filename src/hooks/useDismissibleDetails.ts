import { useEffect } from "react";

export function useDismissibleDetails(
  ref: React.RefObject<HTMLDetailsElement | null>,
  onDismiss?: () => void,
) {
  useEffect(() => {
    // Read the element on each event: the menu may mount after this effect runs.
    const openNode = () => (ref.current?.open ? ref.current : null);

    const close = () => {
      const node = openNode();
      if (!node) {
        return;
      }
      node.open = false;
      onDismiss?.();
    };

    const handlePointerDown = (event: PointerEvent) => {
      const node = openNode();
      if (!node) {
        return;
      }
      const target = event.target;
      if (target instanceof Node && node.contains(target)) {
        return;
      }
      close();
    };

    const handleFocusIn = (event: FocusEvent) => {
      const node = openNode();
      if (!node) {
        return;
      }
      const target = event.target;
      if (target instanceof Node && node.contains(target)) {
        return;
      }
      close();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("focusin", handleFocusIn);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("focusin", handleFocusIn);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onDismiss, ref]);
}
