import { useLayoutEffect, useRef, useState, type RefObject } from "react";

interface MergeMapProps {
  scrollerRef: RefObject<HTMLDivElement | null>;
  sections: RefObject<Map<number, HTMLElement>>;
  conflicts: Array<{ index: number; resolved: boolean }>;
  active: number | undefined;
  onSelect: (index: number) => void;
}

/** The whole file at the height of the window, with a mark per conflict. */
export function MergeMap({ scrollerRef, sections, conflicts, active, onSelect }: MergeMapProps) {
  const [marks, setMarks] = useState(new Map<number, { top: number; height: number }>());
  const windowRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const flow = scroller?.firstElementChild;
    if (!scroller || !flow) return;

    // Written straight to the element: scrolling should not render anything.
    const follow = () => {
      const view = windowRef.current;
      if (!view) return;
      view.hidden = scroller.scrollHeight <= scroller.clientHeight + 1;
      view.style.top = `${(scroller.scrollTop / scroller.scrollHeight) * 100}%`;
      view.style.height = `${(scroller.clientHeight / scroller.scrollHeight) * 100}%`;
    };
    const measure = () => {
      const percent = 100 / scroller.scrollHeight;
      setMarks(new Map([...sections.current].map(([index, section]) =>
        [index, { top: section.offsetTop * percent, height: section.offsetHeight * percent }])));
      follow();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(flow);
    observer.observe(scroller);
    // A short file fills the window whatever its conflicts measure.
    for (const section of sections.current.values()) observer.observe(section);
    scroller.addEventListener("scroll", follow, { passive: true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", follow);
    };
  }, []);

  return (
    <div
      className="mergeMap"
      onClick={(event) => {
        const scroller = scrollerRef.current;
        if (!scroller || event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        scroller.scrollTop = ((event.clientY - box.top) / box.height) * scroller.scrollHeight - scroller.clientHeight / 2;
      }}
    >
      <div ref={windowRef} className="mergeMapWindow" />
      {conflicts.map(({ index, resolved }, position) => {
        const mark = marks.get(index);
        return mark ? (
          <button
            key={index}
            type="button"
            tabIndex={-1}
            className={`${resolved ? "isResolved" : ""} ${index === active ? "isActive" : ""}`}
            style={{ top: `${mark.top}%`, height: `${mark.height}%` }}
            aria-label={`Show conflict ${position + 1}`}
            onClick={() => onSelect(index)}
          />
        ) : null;
      })}
    </div>
  );
}
