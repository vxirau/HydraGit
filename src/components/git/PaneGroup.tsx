import { ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";

interface PaneGroupProps {
  title: string;
  count: number;
  defaultOpen?: boolean;
  /** Keeps the group open while a filter has matches in it. */
  forceOpen?: boolean;
  action?: ReactNode;
  children: ReactNode;
}

/** A foldable list in a side pane. */
export function PaneGroup({ title, count, defaultOpen = true, forceOpen = false, action, children }: PaneGroupProps) {
  const [open, setOpen] = useState(defaultOpen);
  const shown = open || forceOpen;

  return (
    <section className="paneGroup" aria-label={title}>
      <div className="groupHeader">
        <button className="groupToggle" type="button" aria-expanded={shown} onClick={() => setOpen(!shown)}>
          <ChevronRight size={14} className={`foldIcon ${shown ? "isOpen" : ""}`} />
          <span className="truncate">{title}</span>
          <span className="groupCount">{count}</span>
        </button>
        {action}
      </div>
      {shown ? children : null}
    </section>
  );
}
