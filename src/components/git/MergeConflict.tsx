import { ArrowLeft, ArrowRight, RotateCcw } from "lucide-react";
import { memo, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { isMac } from "../../lib/platform";
import { syntaxTokens, tokenClass, type SyntaxToken } from "../../lib/syntax";
import { changedRanges, type TextRange } from "../../lib/wordDiff";
import type { ConflictMergeChunk } from "../../types";

export type Side = "ours" | "theirs";
export type Choice = Side | "both";
export type Resolution = "unresolved" | Choice | "manual";
/** The line each column starts at. */
export type LineNumbers = Record<Side | "result", number>;

export const altKey = isMac ? "⌥" : "Alt+";

const GUTTER = 44;
/** Height of the controls above a result; the sides start below it, so their text lines up. */
const TOOLS = 28;

interface MergeConflictProps {
  chunk: ConflictMergeChunk;
  path: string;
  labels: Record<Side, string>;
  start: LineNumbers;
  resolution: Resolution;
  active: boolean;
  sectionRef: (node: HTMLElement | null) => void;
  onFocus: () => void;
  onChoose: (choice: Choice) => void;
  onReset: () => void;
  onEdit: (value: string) => void;
}

export function MergeConflict({
  chunk, path, labels, start, resolution, active, sectionRef, onFocus, onChoose, onReset, onEdit,
}: MergeConflictProps) {
  const [showBase, setShowBase] = useState(false);
  const oursRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const theirsRef = useRef<HTMLDivElement>(null);
  const [ours, result, theirs] = useHeights(oursRef, resultRef, theirsRef);
  const sides = { ours: unixLines(chunk.ours), theirs: unixLines(chunk.theirs), base: unixLines(chunk.base ?? "") };
  const marks = useMemo(() => ({
    ours: usefulMarks(chunk.base == null ? sides.theirs : sides.base, sides.ours),
    theirs: usefulMarks(chunk.base == null ? sides.ours : sides.base, sides.theirs),
  }), [chunk.ours, chunk.theirs, chunk.base]);
  const origins = originOfLines(unixLines(chunk.result), sides, resolution);
  const resolved = resolution !== "unresolved";
  const label = `Conflict at line ${chunk.start_line}`;

  function stateOf(side: Side) {
    if (!resolved) return side;
    const used = resolution === side || resolution === "both" || (resolution === "manual" && origins.includes(side));
    return `${side} ${used ? "isUsed" : "isRejected"}`;
  }

  return (
    <section
      ref={sectionRef}
      className={`mergeRow mergeConflict ${resolved ? "isResolved" : ""} ${active ? "isActive" : ""}`}
      aria-label={`${label}, ${resolved ? "resolved" : "unresolved"}`}
      tabIndex={-1}
      onFocus={onFocus}
    >
      <div ref={oursRef} className={`mergeSide ${stateOf("ours")}`}>
        <SideText path={path} text={sides.ours} start={start.ours} marks={marks.ours} />
      </div>
      <Ribbon side="ours" state={stateOf("ours")} from={ours} to={result} label={`Use ${labels.ours.toLowerCase()}`}
        pressed={resolution === "ours"} onChoose={() => onChoose("ours")} />

      <div ref={resultRef} className="mergeResult">
        <div className="mergeTools">
          <button className="button quiet" type="button" title={`Use both (${altKey}B)`}
            aria-pressed={resolution === "both"} onClick={() => onChoose("both")}>
            Use both
          </button>
          {chunk.base != null ? (
            <button className="button quiet" type="button" aria-expanded={showBase} onClick={() => setShowBase(!showBase)}>
              {showBase ? "Hide base" : "Show base"}
            </button>
          ) : null}
          {resolved ? (
            <button className="button quiet mergeReset" type="button" title="Return to unresolved" onClick={onReset}>
              <RotateCcw size={13} />
              Reset
            </button>
          ) : null}
        </div>
        {/* The copy behind the text area gives it its height, wrapped lines
            included, and shows the text itself: a text area has one color. */}
        <div className="mergeEditor">
          <Lines path={path} text={unixLines(chunk.result)} start={start.result} origins={origins} editable />
          <textarea value={chunk.result} onChange={(event) => onEdit(event.target.value)}
            aria-label={`Result for ${label.toLowerCase()}`} spellCheck={false} autoCapitalize="off" autoCorrect="off" />
        </div>
        {showBase ? <div className="mergeBase"><SideText path={path} text={sides.base} /></div> : null}
      </div>

      <Ribbon side="theirs" state={stateOf("theirs")} from={theirs} to={result} label={`Use ${labels.theirs.toLowerCase()}`}
        pressed={resolution === "theirs"} onChoose={() => onChoose("theirs")} />
      <div ref={theirsRef} className={`mergeSide ${stateOf("theirs")}`}>
        <SideText path={path} text={sides.theirs} start={start.theirs} marks={marks.theirs} />
      </div>
    </section>
  );
}

/** The band that carries a side's block into the result, with its accept button. */
function Ribbon({ side, state, from, to, label, pressed, onChoose }: {
  side: Side;
  state: string;
  from: number;
  to: number;
  label: string;
  pressed: boolean;
  onChoose: () => void;
}) {
  const middle = GUTTER / 2;
  const bottom = TOOLS + from;
  // Half a pixel in, so that the edges line up with the borders of the blocks.
  const top = `M0 ${TOOLS + 0.5}C${middle} ${TOOLS + 0.5} ${middle} 0.5 ${GUTTER} 0.5`;
  const base = `${GUTTER} ${to - 0.5}C${middle} ${to - 0.5} ${middle} ${bottom - 0.5} 0 ${bottom - 0.5}`;
  return (
    <div className={`mergeGutter ${state}`}>
      <svg width={GUTTER} height={Math.max(to, bottom)} aria-hidden="true">
        <g transform={side === "theirs" ? `matrix(-1 0 0 1 ${GUTTER} 0)` : undefined}>
          <path className="ribbonFill" d={`${top}L${base}Z`} />
          <path className="ribbonEdge" d={`${top}M${base}`} />
        </g>
      </svg>
      <button className="mergeUse" type="button" aria-pressed={pressed} onClick={onChoose}
        title={`${label} (${altKey}${side === "ours" ? "←" : "→"})`}>
        {side === "theirs" ? <ArrowLeft size={14} /> : null}
        <span>{label}</span>
        {side === "ours" ? <ArrowRight size={14} /> : null}
      </button>
    </div>
  );
}

function SideText({ text, path, start, marks }: { text: string; path: string; start?: number; marks?: TextRange[] }) {
  return text ? <Lines text={text} path={path} start={start} marks={marks} /> : <p className="mergeNothing">No lines</p>;
}

/** Code with a number per line. Memoized: typing changes a few lines of thousands. */
export const Lines = memo(function Lines({ text, path, start, marks = [], origins, editable = false }: {
  text: string;
  path: string;
  start?: number;
  marks?: TextRange[];
  origins?: Array<Side | undefined>;
  /** Shows the empty line after the last break, where the caret can go. */
  editable?: boolean;
}) {
  const lines = text.split("\n");
  if (!editable && lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  let offset = 0;

  return (
    <pre aria-hidden={editable || undefined}>
      {lines.map((line, index) => {
        const begin = offset;
        offset += line.length + 1;
        const inLine = marks.filter((mark) => mark.start >= begin && mark.start < offset)
          .map((mark) => ({ start: mark.start - begin, end: mark.end - begin }));
        const phantom = editable && index === lines.length - 1 && line === "";
        return (
          <span key={index} className={`mergeLine ${origins?.[index] ?? ""}`}
            data-line={start == null || phantom ? undefined : start + index}>
            {line ? pieces(line, syntaxTokens(line, path), inLine) : " "}
          </span>
        );
      })}
    </pre>
  );
});

/** Where nearly everything differs, marking it all would say nothing. */
function usefulMarks(before: string, after: string) {
  const marks = changedRanges(before, after);
  const marked = marks.reduce((sum, { start, end }) => sum + end - start, 0);
  return marked > after.replace(/\s/g, "").length * 0.8 ? [] : marks;
}

/** Cuts a line wherever its color or its mark changes. */
function pieces(line: string, tokens: SyntaxToken[], marks: TextRange[]) {
  const cuts = [...new Set([0, line.length, ...[...tokens, ...marks].flatMap(({ start, end }) => [start, end])])]
    .sort((a, b) => a - b);
  const covers = (range: TextRange, at: number) => range.start <= at && at < range.end;
  return cuts.slice(0, -1).map((from, index) => {
    const text = line.slice(from, cuts[index + 1]);
    const token = tokens.find((item) => covers(item, from));
    const color = token && tokenClass[token.kind];
    if (marks.some((mark) => covers(mark, from))) return <mark key={from}>{text}</mark>;
    return color ? <span key={from} className={color}>{text}</span> : text;
  });
}

function useHeights(...refs: RefObject<HTMLElement | null>[]) {
  const [heights, setHeights] = useState(() => refs.map(() => 0));
  useLayoutEffect(() => {
    const measure = () => {
      const next = refs.map((ref) => ref.current?.offsetHeight ?? 0);
      setHeights((current) => (next.every((height, index) => height === current[index]) ? current : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const ref of refs) if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return heights;
}

/** Which side each line of a settled result came from, when only one side has it. */
function originOfLines(result: string, sides: Record<Side, string>, resolution: Resolution): Array<Side | undefined> {
  if (resolution === "unresolved") return [];
  const lines = result.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  if (resolution === "ours" || resolution === "theirs") return lines.map(() => resolution);
  const ours = sides.ours.split("\n");
  if (resolution === "both") return lines.map((_, index) => (index < ours.length - 1 ? "ours" : "theirs"));
  const inOurs = new Set(ours);
  const inTheirs = new Set(sides.theirs.split("\n"));
  return lines.map((line) => {
    if (inOurs.has(line) === inTheirs.has(line)) return undefined;
    return inOurs.has(line) ? "ours" : "theirs";
  });
}

export function resolutionOf({ result, ours, theirs }: ConflictMergeChunk): Resolution {
  if (result === ours) return "ours";
  if (result === theirs) return "theirs";
  if (result === `${ours}${theirs}`) return "both";
  return "manual";
}

export function unixLines(text: string) {
  return text.replace(/\r\n/g, "\n");
}

/** How many lines the text takes in a file; the last may lack its line break. */
export function countLines(text: string) {
  return text === "" ? 0 : text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
}
