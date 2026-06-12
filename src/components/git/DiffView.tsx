import { useMemo, type ReactNode } from "react";

interface DiffViewProps {
  patch: string;
  filePath?: string;
}

interface RenderedDiffLine {
  kind: "meta" | "file" | "hunk" | "addition" | "deletion" | "context";
  oldLine: number | null;
  newLine: number | null;
  text: string;
}

export function DiffView({ patch, filePath }: DiffViewProps) {
  const language = useMemo(() => inferLanguage(filePath, patch), [filePath, patch]);
  const lines = useMemo(() => parseUnifiedDiff(patch), [patch]);

  return (
    <div className="diffViewer" role="region" aria-label="File diff">
      {lines.map((line, index) => (
        <div key={`${index}-${line.kind}`} className={`diffLine diffLine--${line.kind}`} data-line-kind={line.kind}>
          <span className="diffGutter diffGutter--old">
            {line.oldLine == null ? "" : line.oldLine}
          </span>
          <span className="diffGutter diffGutter--new">
            {line.newLine == null ? "" : line.newLine}
          </span>
          <span className="diffMarker">{lineMarker(line.kind)}</span>
          <code className="diffCode">
            {line.kind === "context" || line.kind === "addition" || line.kind === "deletion"
              ? renderCode(line.text, language)
              : line.text || " "}
          </code>
        </div>
      ))}
    </div>
  );
}

function parseUnifiedDiff(patch: string): RenderedDiffLine[] {
  const rendered: RenderedDiffLine[] = [];
  let oldLine = 0;
  let newLine = 0;

  for (const rawLine of patch.split("\n")) {
    const hunk = parseHunkHeader(rawLine);
    if (hunk) {
      oldLine = hunk.oldStart;
      newLine = hunk.newStart;
      rendered.push({
        kind: "hunk",
        oldLine: null,
        newLine: null,
        text: rawLine,
      });
      continue;
    }

    if (rawLine.startsWith("diff --git") || rawLine.startsWith("index ") || rawLine.startsWith("new file") || rawLine.startsWith("deleted file") || rawLine.startsWith("Binary files")) {
      rendered.push({
        kind: "meta",
        oldLine: null,
        newLine: null,
        text: rawLine,
      });
      continue;
    }

    if (rawLine.startsWith("---") || rawLine.startsWith("+++")) {
      rendered.push({
        kind: "file",
        oldLine: null,
        newLine: null,
        text: rawLine,
      });
      continue;
    }

    if (rawLine.startsWith("+")) {
      rendered.push({
        kind: "addition",
        oldLine: null,
        newLine,
        text: rawLine.slice(1),
      });
      newLine += 1;
      continue;
    }

    if (rawLine.startsWith("-")) {
      rendered.push({
        kind: "deletion",
        oldLine,
        newLine: null,
        text: rawLine.slice(1),
      });
      oldLine += 1;
      continue;
    }

    if (rawLine.startsWith("\\ No newline")) {
      rendered.push({
        kind: "meta",
        oldLine: null,
        newLine: null,
        text: rawLine,
      });
      continue;
    }

    rendered.push({
      kind: "context",
      oldLine,
      newLine,
      text: rawLine.startsWith(" ") ? rawLine.slice(1) : rawLine,
    });
    oldLine += 1;
    newLine += 1;
  }

  return rendered;
}

function parseHunkHeader(line: string) {
  const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
  if (!match) {
    return null;
  }
  return {
    oldStart: Number(match[1]),
    newStart: Number(match[2]),
  };
}

function lineMarker(kind: RenderedDiffLine["kind"]) {
  if (kind === "addition") return "+";
  if (kind === "deletion") return "-";
  return "";
}

function inferLanguage(filePath: string | undefined, patch: string) {
  const targetPath = filePath ?? inferPathFromPatch(patch);
  const extension = targetPath.split(".").pop()?.toLowerCase() ?? "";

  if (["ts", "tsx", "js", "jsx", "mjs", "cjs"].includes(extension)) return "javascript";
  if (["rs"].includes(extension)) return "rust";
  if (["swift"].includes(extension)) return "swift";
  if (["py"].includes(extension)) return "python";
  if (["json", "jsonc"].includes(extension)) return "json";
  if (["css", "scss"].includes(extension)) return "css";
  if (["html", "htm", "xml", "svg"].includes(extension)) return "markup";
  if (["md", "mdx"].includes(extension)) return "markdown";
  return "plain";
}

function inferPathFromPatch(patch: string) {
  const fileLine = patch
    .split("\n")
    .find((line) => line.startsWith("+++ b/") || line.startsWith("--- a/"));
  return fileLine?.slice(6) ?? "";
}

function renderCode(text: string, language: string): ReactNode {
  const value = text || " ";
  if (language === "plain") {
    return markWhitespace(value);
  }

  const tokenPattern =
    /(\/\/.*|#.*|\/\*.*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:async|await|break|case|catch|class|const|continue|def|else|enum|export|false|fn|for|from|func|function|guard|if|import|impl|in|interface|let|match|mut|null|private|pub|public|return|self|static|struct|switch|throw|throws|true|try|type|var|while)\b|\b\d+(?:\.\d+)?\b)/g;
  const parts: ReactNode[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenPattern.exec(value)) !== null) {
    if (match.index > cursor) {
      parts.push(markWhitespace(value.slice(cursor, match.index), parts.length));
    }
    const token = match[0];
    parts.push(
      <span key={`token-${match.index}-${parts.length}`} className={`diffToken ${tokenClass(token)}`}>
        {token}
      </span>,
    );
    cursor = match.index + token.length;
  }

  if (cursor < value.length) {
    parts.push(markWhitespace(value.slice(cursor), parts.length));
  }

  return parts;
}

function tokenClass(token: string) {
  if (token.startsWith("//") || token.startsWith("#") || token.startsWith("/*")) return "isComment";
  if (token.startsWith("\"") || token.startsWith("'") || token.startsWith("`")) return "isString";
  if (/^\d/.test(token)) return "isNumber";
  return "isKeyword";
}

function markWhitespace(value: string, keySeed = 0): ReactNode {
  const trailing = /(\s+)$/.exec(value);
  if (!trailing || trailing.index === 0) {
    return value;
  }
  return [
    value.slice(0, trailing.index),
    <span key={`space-${keySeed}`} className="diffTrailingSpace">
      {trailing[1]}
    </span>,
  ];
}
