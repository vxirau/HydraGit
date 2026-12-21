import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { parseUnifiedDiff, type DiffLine } from "../../lib/diff";
import { syntaxTokens, tokenClass } from "../../lib/syntax";

interface DiffViewProps {
  patch: string;
  filePath?: string;
}

/** Rendering every line of a generated file or lockfile would freeze the window. */
const LINES_PER_PAGE = 2000;

const markers: Partial<Record<DiffLine["kind"], string>> = { addition: "+", deletion: "-" };

export function DiffView({ patch, filePath }: DiffViewProps) {
  const path = useMemo(() => filePath ?? pathFromPatch(patch), [filePath, patch]);
  const lines = useMemo(() => readableLines(parseUnifiedDiff(patch)), [patch]);
  const digits = useMemo(
    () => String(lines.reduce((max, line) => Math.max(max, line.oldLine ?? 0, line.newLine ?? 0), 0)).length,
    [lines],
  );
  const [visibleLines, setVisibleLines] = useState(LINES_PER_PAGE);
  useEffect(() => setVisibleLines(LINES_PER_PAGE), [filePath]);
  const hiddenLines = lines.length - visibleLines;

  return (
    <div
      className="diff"
      role="region"
      aria-label="File diff"
      tabIndex={0}
      style={{ "--diff-digits": Math.max(2, digits) } as CSSProperties}
    >
      <div className="diffLines">
        {lines.slice(0, visibleLines).map((line, index) => (
          <div key={index} className={`diffLine ${line.kind}`}>
            {line.kind === "hunk" || line.kind === "meta" ? (
              <span className="diffNote">{line.text}</span>
            ) : (
              <>
                <span className="diffGutter">
                  <span>{line.oldLine}</span>
                  <span>{line.newLine}</span>
                  <span className="diffMarker">{markers[line.kind]}</span>
                </span>
                <code>{renderCode(line, path)}</code>
              </>
            )}
          </div>
        ))}
      </div>
      {hiddenLines > 0 ? (
        <button
          type="button"
          className="button diffShowMore"
          onClick={() => setVisibleLines((count) => count + LINES_PER_PAGE * 2)}
        >
          Show more ({hiddenLines.toLocaleString()} lines left)
        </button>
      ) : null}
    </div>
  );
}

/** Leaves out the header lines that only Git needs and words the others. */
function readableLines(lines: DiffLine[]): DiffLine[] {
  const result: DiffLine[] = [];
  let inHeader = true;
  let oldMode = "";

  for (const line of lines) {
    if (line.kind === "meta" && line.text.startsWith("diff --")) inHeader = true;
    if (line.text.startsWith("@@")) inHeader = false;

    if (line.kind === "hunk") {
      const text = line.text.replace(/^@@.*?@@ ?/, "");
      // The row marks a gap between lines; before the first line there is none.
      if (text || result.some((item) => item.kind !== "meta")) result.push({ ...line, text });
    } else if (inHeader) {
      if (line.text.startsWith("old mode ")) oldMode = line.text.slice(9);
      const text = headerText(line.text, oldMode);
      if (text) result.push({ ...line, kind: "meta", text });
    } else if (line.kind === "meta" && line.text.startsWith("\\ ")) {
      result.push({ ...line, text: line.text.slice(2) });
    } else {
      // The parser has no numbers for the combined diff of a merge, but its text is still code.
      result.push(line.kind === "meta" ? { ...line, kind: "context" } : line);
    }
  }
  return result;
}

function headerText(text: string, oldMode: string) {
  if (text.startsWith("new file mode")) return "New file";
  if (text.startsWith("deleted file mode")) return "Deleted file";
  if (text.startsWith("new mode ")) return `Mode changed from ${oldMode} to ${text.slice(9)}`;
  if (text.startsWith("rename from ")) return `Renamed from ${text.slice(12)}`;
  if (text.startsWith("copy from ")) return `Copied from ${text.slice(10)}`;
  if (text.startsWith("Binary files ") || text === "GIT binary patch") return "Binary file";
  return /^(diff --\w+|index|similarity index|dissimilarity index|old mode|rename to|copy to|---|\+\+\+) /.test(text)
    ? ""
    : text;
}

function pathFromPatch(patch: string) {
  const fileLine = patch
    .split("\n")
    .find((line) => line.startsWith("+++ b/") || line.startsWith("--- a/"));
  return fileLine?.slice(6) ?? "";
}

function renderCode({ text, kind }: DiffLine, path: string): ReactNode {
  const trailing = kind === "addition" ? /[ \t]+$/.exec(text)?.[0] ?? "" : "";
  const code = trailing ? text.slice(0, -trailing.length) : text;
  const parts: ReactNode[] = [];
  let cursor = 0;

  for (const token of syntaxTokens(code, path)) {
    parts.push(
      code.slice(cursor, token.start),
      <span key={token.start} className={tokenClass[token.kind]}>{code.slice(token.start, token.end)}</span>,
    );
    cursor = token.end;
  }
  parts.push(code.slice(cursor));
  if (trailing) parts.push(<span key="trailing" className="trailingSpace">{trailing}</span>);
  // Keeps the height of an empty line.
  return text ? parts : " ";
}
