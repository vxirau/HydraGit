import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_SIDEBAR_WIDTH, MIN_SIDEBAR_WIDTH } from "../types";

interface UseSidebarResizeOptions {
  leftWidth: number;
  rightWidth: number;
  /** Called once on pointer release, not during the drag. */
  onCommit: (widths: { left: number; right: number }) => void;
}

/**
 * Drag-to-resize for the two workspace sidebars.
 *
 * Live widths are local state so dragging stays at pointer speed; the persisted
 * preference is only written on release, otherwise every mouse move would hit
 * SQLite.
 */
export function useSidebarResize({ leftWidth, rightWidth, onCommit }: UseSidebarResizeOptions) {
  const [dragging, setDragging] = useState<"left" | "right" | null>(null);
  const [draftLeft, setDraftLeft] = useState(leftWidth);
  const [draftRight, setDraftRight] = useState(rightWidth);

  // Latest values for the window listeners, which are bound once per drag.
  const draft = useRef({ left: leftWidth, right: rightWidth });
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  useEffect(() => {
    if (dragging !== "left") {
      setDraftLeft(leftWidth);
      draft.current.left = leftWidth;
    }
  }, [dragging, leftWidth]);

  useEffect(() => {
    if (dragging !== "right") {
      setDraftRight(rightWidth);
      draft.current.right = rightWidth;
    }
  }, [dragging, rightWidth]);

  useEffect(() => {
    if (!dragging) {
      return undefined;
    }

    const handleMove = (event: PointerEvent) => {
      // The left rail measures from the viewport's left edge; the right rail
      // from its right edge, so it grows as the pointer moves left.
      const next =
        dragging === "left" ? event.clientX : window.innerWidth - event.clientX;
      const clamped = Math.round(
        Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, next)),
      );

      if (dragging === "left") {
        draft.current.left = clamped;
        setDraftLeft(clamped);
      } else {
        draft.current.right = clamped;
        setDraftRight(clamped);
      }
    };

    const handleUp = () => {
      setDragging(null);
      commitRef.current({ ...draft.current });
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);

    // Keep the cursor and prevent text selection for the whole drag, not just
    // while the pointer is over the 6px handle.
    const previousCursor = document.body.style.cursor;
    const previousSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousSelect;
    };
  }, [dragging]);

  const startDrag = useCallback((side: "left" | "right") => setDragging(side), []);

  /** Keyboard resize, so the handles aren't mouse-only. */
  const nudge = useCallback(
    (side: "left" | "right", delta: number) => {
      const current = side === "left" ? draft.current.left : draft.current.right;
      const clamped = Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, current + delta));
      if (side === "left") {
        draft.current.left = clamped;
        setDraftLeft(clamped);
      } else {
        draft.current.right = clamped;
        setDraftRight(clamped);
      }
      commitRef.current({ ...draft.current });
    },
    [],
  );

  return { draftLeft, draftRight, dragging, startDrag, nudge };
}
