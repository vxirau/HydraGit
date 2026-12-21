export interface TextRange {
  start: number;
  end: number;
}

/** Past this many cells the comparison would be felt while typing or opening. */
const MAX_CELLS = 4_000_000;

/** The parts of `after` that are not in `before`, by whole words and symbols. */
export function changedRanges(before: string, after: string): TextRange[] {
  const old = tokens(before);
  const now = tokens(after);
  let head = 0;
  while (head < old.length && head < now.length && old[head] === now[head]) head += 1;

  const rows = old.length - head;
  const columns = now.length - head;
  if ((rows + 1) * (columns + 1) > MAX_CELLS) return [];

  // Longest common subsequence of what follows the shared start.
  const width = columns + 1;
  const common = new Uint32Array((rows + 1) * width);
  for (let row = rows - 1; row >= 0; row -= 1) {
    for (let column = columns - 1; column >= 0; column -= 1) {
      common[row * width + column] = old[head + row] === now[head + column]
        ? common[(row + 1) * width + column + 1] + 1
        : Math.max(common[(row + 1) * width + column], common[row * width + column + 1]);
    }
  }

  const ranges: TextRange[] = [];
  let offset = now.slice(0, head).join("").length;
  let row = 0;
  let column = 0;
  while (column < columns) {
    const token = now[head + column];
    if (row < rows && token === old[head + row]) {
      row += 1;
    } else if (row < rows && common[(row + 1) * width + column] >= common[row * width + column + 1]) {
      row += 1;
      continue;
    } else if (token.trim()) {
      const last = ranges[ranges.length - 1];
      // One mark reads better than one per word, but never across lines.
      if (last && /^[^\S\n]*$/.test(after.slice(last.end, offset))) last.end = offset + token.length;
      else ranges.push({ start: offset, end: offset + token.length });
    }
    offset += token.length;
    column += 1;
  }
  return ranges;
}

function tokens(text: string) {
  return text.match(/[\p{L}\p{N}_]+|\n|[^\S\n]+|[^\p{L}\p{N}_\s]/gu) ?? [];
}
