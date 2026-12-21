import type { ConflictFile } from "../types";

/**
 * Rebuilds the file from its chunks. Chunks listed in `unresolved` keep their
 * conflict markers, so a draft can be reopened and finished later.
 */
export function serializeConflict(conflict: ConflictFile, unresolved: ReadonlySet<number> = new Set()) {
  return conflict.chunks
    .map((chunk, index) => {
      if (chunk.kind === "context") return chunk.text;
      if (!unresolved.has(index)) return chunk.result;
      const eol = lineEnding(chunk.ours + chunk.theirs);
      const base = chunk.base == null ? "" : `||||||| base${eol}${chunk.base}`;
      return `<<<<<<< ours${eol}${chunk.ours}${base}=======${eol}${chunk.theirs}>>>>>>> theirs${eol}`;
    })
    .join("");
}

/** Text areas always produce LF, which would mix line endings in a CRLF file. */
export function matchLineEndings(edited: string, original: string) {
  const normalized = edited.replace(/\r\n/g, "\n");
  return lineEnding(original) === "\r\n" ? normalized.replace(/\n/g, "\r\n") : normalized;
}

function lineEnding(text: string) {
  return text.includes("\r\n") ? "\r\n" : "\n";
}
