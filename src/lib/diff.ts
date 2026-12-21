export interface DiffLine {
  kind: "meta" | "file" | "hunk" | "addition" | "deletion" | "context";
  oldLine: number | null;
  newLine: number | null;
  text: string;
}

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/**
 * Parses a unified diff. Hunk headers say how many lines follow, and only that
 * tells a removed `-- comment` (shown as `--- comment`) from a file header.
 */
export function parseUnifiedDiff(patch: string): DiffLine[] {
  const lines: DiffLine[] = [];
  let oldLine = 0;
  let newLine = 0;
  let oldRemaining = 0;
  let newRemaining = 0;

  const rawLines = patch.split("\n");
  if (rawLines[rawLines.length - 1] === "") rawLines.pop();

  for (const raw of rawLines) {
    if (raw.startsWith("\\")) {
      lines.push({ kind: "meta", oldLine: null, newLine: null, text: raw });
      continue;
    }

    if (oldRemaining > 0 || newRemaining > 0) {
      const text = raw.slice(1);
      if (raw.startsWith("+")) {
        lines.push({ kind: "addition", oldLine: null, newLine, text });
        newLine += 1;
        newRemaining -= 1;
      } else if (raw.startsWith("-")) {
        lines.push({ kind: "deletion", oldLine, newLine: null, text });
        oldLine += 1;
        oldRemaining -= 1;
      } else {
        lines.push({ kind: "context", oldLine, newLine, text });
        oldLine += 1;
        newLine += 1;
        oldRemaining -= 1;
        newRemaining -= 1;
      }
      continue;
    }

    const hunk = HUNK_HEADER.exec(raw);
    if (hunk) {
      oldLine = Number(hunk[1]);
      oldRemaining = Number(hunk[2] ?? 1);
      newLine = Number(hunk[3]);
      newRemaining = Number(hunk[4] ?? 1);
      lines.push({ kind: "hunk", oldLine: null, newLine: null, text: raw });
      continue;
    }

    const isFile = raw.startsWith("--- ") || raw.startsWith("+++ ");
    lines.push({ kind: isFile ? "file" : "meta", oldLine: null, newLine: null, text: raw });
  }

  return lines;
}
