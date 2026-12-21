interface ResizeHandleProps {
  side: "left" | "right";
  width: number;
  isDragging: boolean;
  /** Kept in the grid but inert, so the column count never changes. */
  disabled?: boolean;
  onStart: (side: "left" | "right") => void;
  onNudge: (side: "left" | "right", delta: number) => void;
}

const NUDGE_STEP = 16;

export function ResizeHandle({
  side,
  width,
  isDragging,
  disabled = false,
  onStart,
  onNudge,
}: ResizeHandleProps) {
  return (
    <div
      className={[
        "resizeHandle",
        `resizeHandle--${side}`,
        isDragging ? "isDragging" : "",
        disabled ? "isDisabled" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${side} sidebar`}
      aria-valuenow={width}
      aria-hidden={disabled || undefined}
      tabIndex={disabled ? -1 : 0}
      onPointerDown={(event) => {
        if (disabled) {
          return;
        }
        event.preventDefault();
        onStart(side);
      }}
      onKeyDown={(event) => {
        if (disabled) {
          return;
        }
        // Arrow keys move the visible edge, so left always means narrower on the
        // left rail and wider on the right one.
        const direction = side === "left" ? 1 : -1;
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          onNudge(side, -NUDGE_STEP * direction);
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          onNudge(side, NUDGE_STEP * direction);
        }
      }}
    />
  );
}
