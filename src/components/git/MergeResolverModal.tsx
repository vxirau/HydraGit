import { ArrowDown, ArrowUp } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import type { ConflictFile } from "../../types";
import { useDialogs } from "../shared/Dialogs";
import { Modal } from "../shared/Modal";
import {
  altKey, countLines, Lines, MergeConflict, resolutionOf, unixLines, type Choice, type LineNumbers,
} from "./MergeConflict";
import { MergeMap } from "./MergeMap";

/** Mount it with the path as `key`: choices belong to one file. */
interface MergeResolverModalProps {
  conflict: ConflictFile;
  /** Git swaps the sides during a rebase. */
  rebasing: boolean;
  saving: boolean;
  onClose: () => void;
  onSaveDraft: (unresolved: ReadonlySet<number>) => void;
  onMarkResolved: () => void;
  onApplyChoice: (index: number, mode: Choice) => void;
  onUpdateResult: (index: number, nextValue: string) => void;
}

/** What stays visible above a conflict after a jump: the column names and three lines. */
const LEAD = 88;

export function MergeResolverModal({
  conflict,
  rebasing,
  saving,
  onClose,
  onSaveDraft,
  onMarkResolved,
  onApplyChoice,
  onUpdateResult,
}: MergeResolverModalProps) {
  const { confirm } = useDialogs();
  const labels = rebasing ? { ours: "Upstream", theirs: "Mine" } : { ours: "Yours", theirs: "Theirs" };
  const [changed, setChanged] = useState(false);
  // An untouched conflict starts with our side as its result, so a different
  // result means it was already settled in an earlier draft.
  const [touchedChunks, setTouchedChunks] = useState(() => new Set(
    conflict.chunks.flatMap((chunk, index) =>
      chunk.kind === "conflict" && chunk.result !== chunk.ours ? [index] : []),
  ));

  const conflictIndexes = useMemo(
    () => conflict.chunks.flatMap((chunk, index) => (chunk.kind === "conflict" ? [index] : [])),
    [conflict.chunks],
  );
  const lineNumbers = useMemo(() => numberLines(conflict), [conflict.chunks]);
  const lastNumbers = lineNumbers[lineNumbers.length - 1];
  const unresolved = conflictIndexes.filter((index) => !touchedChunks.has(index));
  const [active, setActive] = useState<number | undefined>(unresolved[0] ?? conflictIndexes[0]);
  // A new object per request, so that asking for the same conflict scrolls again.
  const [target, setTarget] = useState({ index: active });
  const sections = useRef(new Map<number, HTMLElement>());
  const scrollerRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef(false);

  // After the render, when a choice has already changed the heights.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const section = target.index == null ? undefined : sections.current.get(target.index);
    if (!scroller || !section) return;
    const animate = shownRef.current;
    shownRef.current = true;
    if (animate) section.focus({ preventScroll: true });
    const { offsetTop, offsetHeight } = section;
    const visible = offsetTop >= scroller.scrollTop + LEAD / 2
      && offsetTop + offsetHeight <= scroller.scrollTop + scroller.clientHeight - 16;
    if (visible) return;
    const top = Math.max(0, offsetTop - LEAD);
    if (animate) return glide(scroller, top);
    scroller.scrollTop = top;
  }, [target]);

  function show(index: number) {
    setActive(index);
    setTarget({ index });
  }

  /** Walks the open conflicts, or all of them once everything is resolved. */
  function goToConflict(step: 1 | -1) {
    const stops = unresolved.length > 0 ? unresolved : conflictIndexes;
    const from = active ?? -1;
    const next = step === 1
      ? stops.find((index) => index > from) ?? stops[0]
      : stops.filter((index) => index < from).pop() ?? stops[stops.length - 1];
    if (next != null) show(next);
  }

  function markTouched(index: number) {
    setChanged(true);
    setTouchedChunks((current) => new Set(current).add(index));
  }

  function applyChoice(index: number, choice: Choice) {
    onApplyChoice(index, choice);
    markTouched(index);
    show(unresolved.find((other) => other > index) ?? unresolved.find((other) => other !== index) ?? index);
  }

  /** Back to how the file was opened: our side as a starting point, not as a choice. */
  function reset(index: number) {
    onApplyChoice(index, "ours");
    setChanged(true);
    setTouchedChunks((current) => new Set([...current].filter((other) => other !== index)));
    show(index);
  }

  async function close() {
    const discard = !changed || await confirm({
      title: "Close without saving?",
      message: "Your choices in this file will be lost. Save a draft to keep them.",
      confirmLabel: "Close",
      destructive: true,
    });
    if (discard) onClose();
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (!event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    // Option with B types "∫" on a Mac, so the physical key decides.
    const step = event.code === "ArrowDown" ? 1 : event.code === "ArrowUp" ? -1 : null;
    const choices: Record<string, Choice> = { ArrowLeft: "ours", ArrowRight: "theirs", KeyB: "both" };
    const choice = choices[event.code];
    if (step) {
      goToConflict(step);
    } else if (choice && active != null && !(event.target instanceof HTMLTextAreaElement)) {
      // In the text these keys move the caret by words; replacing it would lose what was typed.
      applyChoice(active, choice);
    } else {
      return;
    }
    event.preventDefault();
  }

  const slash = conflict.path.lastIndexOf("/");
  const allResolved = unresolved.length === 0;

  return (
    <Modal label={`Resolve conflicts in ${conflict.path}`} className="merge"
      onClose={() => void close()} onKeyDown={handleKeyDown}>
      <header className="mergeHeader" data-tauri-drag-region>
        <h2 className="truncate">{conflict.path.slice(slash + 1)}</h2>
        <span className="mergeFolder truncate">{slash > 0 ? conflict.path.slice(0, slash) : ""}</span>
        <div className="mergeProgress" style={{ width: conflictIndexes.length * 32 }}>
          {conflictIndexes.map((index, position) => (
            <button
              key={index}
              type="button"
              tabIndex={-1}
              className={`${touchedChunks.has(index) ? "isResolved" : ""} ${index === active ? "isActive" : ""}`}
              aria-label={`Conflict ${position + 1}, ${touchedChunks.has(index) ? "resolved" : "unresolved"}`}
              aria-current={index === active || undefined}
              onClick={() => show(index)}
            />
          ))}
        </div>
        <span className={`mergeCount ${allResolved ? "isDone" : ""}`} role="status">
          {allResolved ? "All resolved" : `${unresolved.length} of ${conflictIndexes.length} unresolved`}
        </span>
        <button className="iconButton" type="button" onClick={() => goToConflict(-1)} disabled={conflictIndexes.length === 0}
          aria-label="Previous conflict" title={`Previous conflict (${altKey}↑)`}>
          <ArrowUp size={15} />
        </button>
        <button className="iconButton" type="button" onClick={() => goToConflict(1)} disabled={conflictIndexes.length === 0}
          aria-label="Next conflict" title={`Next conflict (${altKey}↓)`}>
          <ArrowDown size={15} />
        </button>
        <div className="toolbarDivider" />
        <button className="button quiet" type="button" onClick={() => void close()}>Close</button>
        <button className="button" type="button" disabled={saving} onClick={() => onSaveDraft(new Set(unresolved))}>
          Save draft
        </button>
        <button className="button primary" type="button" disabled={saving || !allResolved}
          title={allResolved ? undefined : "Resolve every conflict first"} onClick={onMarkResolved}>
          Mark resolved
        </button>
      </header>

      <div className="mergeView">
        <div ref={scrollerRef} className="mergeScroller">
          <div className="mergeFlow"
            style={{ "--digits": String(Math.max(...Object.values(lastNumbers))).length } as CSSProperties}>
            <div className="mergeRow mergeLabels">
              <span className="ours">{labels.ours}</span>
              <span className="mergeGutter" />
              <span>Result</span>
              <span className="mergeGutter" />
              <span className="theirs">{labels.theirs}</span>
            </div>
            {conflict.chunks.map((chunk, index) => chunk.kind === "context" ? (
              // Repeated on each side, so every column reads as a complete file.
              <div key={index} className="mergeRow mergeContext">
                <div aria-hidden="true">
                  <Lines text={unixLines(chunk.text)} path={conflict.path} start={lineNumbers[index].ours} />
                </div>
                <div className="mergeGutter" />
                <Lines text={unixLines(chunk.text)} path={conflict.path} start={lineNumbers[index].result} />
                <div className="mergeGutter" />
                <div aria-hidden="true">
                  <Lines text={unixLines(chunk.text)} path={conflict.path} start={lineNumbers[index].theirs} />
                </div>
              </div>
            ) : (
              <MergeConflict
                key={index}
                chunk={chunk}
                path={conflict.path}
                labels={labels}
                start={lineNumbers[index]}
                resolution={touchedChunks.has(index) ? resolutionOf(chunk) : "unresolved"}
                active={index === active}
                sectionRef={(node) => {
                  if (node) sections.current.set(index, node);
                  else sections.current.delete(index);
                }}
                onFocus={() => setActive(index)}
                onChoose={(choice) => applyChoice(index, choice)}
                onReset={() => reset(index)}
                onEdit={(value) => {
                  markTouched(index);
                  onUpdateResult(index, value);
                }}
              />
            ))}
            <div className="mergeRow mergeRest">
              <div />
              <div className="mergeGutter" />
              <div />
              <div className="mergeGutter" />
            </div>
          </div>
        </div>
        <MergeMap
          scrollerRef={scrollerRef}
          sections={sections}
          conflicts={conflictIndexes.map((index) => ({ index, resolved: touchedChunks.has(index) }))}
          active={active}
          onSelect={show}
        />
      </div>
    </Modal>
  );
}

/**
 * Where each chunk starts in each column, plus a last entry for the end. The
 * chunks count lines in the file with markers, which none of the columns show.
 */
function numberLines({ chunks }: ConflictFile) {
  const next: LineNumbers = { ours: 1, result: 1, theirs: 1 };
  const starts = [{ ...next }];
  for (const chunk of chunks) {
    const texts = chunk.kind === "context" ? { ours: chunk.text, result: chunk.text, theirs: chunk.text } : chunk;
    next.ours += countLines(texts.ours);
    next.result += countLines(texts.result);
    next.theirs += countLines(texts.theirs);
    starts.push({ ...next });
  }
  return starts;
}

/** Shorter than the browser's smooth scrolling. Returns how to stop it. */
function glide(scroller: HTMLElement, to: number) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    scroller.scrollTop = to;
    return undefined;
  }
  const from = scroller.scrollTop;
  const startedAt = performance.now();
  let frame = requestAnimationFrame(function step(now) {
    const progress = Math.min(1, Math.max(0, now - startedAt) / 260);
    scroller.scrollTop = from + (to - from) * (1 - (1 - progress) ** 3);
    if (progress < 1) frame = requestAnimationFrame(step);
  });
  return () => cancelAnimationFrame(frame);
}
