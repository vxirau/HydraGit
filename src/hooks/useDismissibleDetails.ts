import { useEffect } from "react";

export function useDismissibleDetails(
  ref: React.RefObject<HTMLDetailsElement | null>,
  onDismiss?: () => void,
) {
  useEffect(() => {
    const node = ref.current;
    if (!node) {
      return;
    }

    const close = () => {
      if (!node.open) {
        return;
      }
      node.open = false;
      onDismiss?.();
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (!node.open) {
        return;
      }
      const target = event.target;
      if (target instanceof Node && node.contains(target)) {
        return;
      }
      close();
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (!node.open) {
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
