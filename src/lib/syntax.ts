/**
 * Restrained syntax coloring, one line at a time. Classes per kind, defined in
 * history.css and usable anywhere: comment `tokenComment`, string `tokenString`,
 * number `tokenNumber`, keyword `tokenKeyword` (see `tokenClass`).
 */
export type TokenKind = "comment" | "string" | "number" | "keyword";

export interface SyntaxToken {
  start: number;
  end: number;
  kind: TokenKind;
}

export const tokenClass: Record<TokenKind, string> = {
  comment: "tokenComment",
  string: "tokenString",
  number: "tokenNumber",
  keyword: "tokenKeyword",
};

const doubleQuoted = String.raw`"(?:\\.|[^"\\])*"`;
const singleQuoted = String.raw`'(?:\\.|[^'\\])*'`;
const backQuoted = "`(?:\\\\.|[^`\\\\])*`";
const numbers = String.raw`\b\d[\d_]*(?:\.\d+)?\b`;
// The second form is the inside of a block comment.
const slashComments = String.raw`\/\/.*|\/\*.*?(?:\*\/|$)|^\s*\*(?:[\s/].*|$)`;
const words = (list: string) => `\\b(?:${list.replaceAll(" ", "|")})\\b`;

function syntaxOf(comments: string, strings: string[], keywords = "") {
  const parts = [`(?<comment>${comments || "(?!)"})`, `(?<string>${strings.join("|")})`, `(?<number>${numbers})`];
  if (keywords) parts.push(`(?<keyword>${words(keywords)})`);
  return new RegExp(parts.join("|"), "g");
}

const syntaxes: Array<[extensions: string, syntax: RegExp]> = [
  ["ts tsx js jsx mjs cjs mts cts", syntaxOf(slashComments, [doubleQuoted, singleQuoted, backQuoted],
    "async await break case catch class const continue default delete do else enum export extends false finally for from function if implements import in instanceof interface let new null private protected public readonly return static super switch this throw true try type typeof undefined var void while yield")],
  // A single quote is also a lifetime in Rust, so only whole characters count.
  ["rs", syntaxOf(slashComments, [doubleQuoted, String.raw`'(?:\\.[^']*|[^'\\])'`],
    "as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while")],
  ["swift", syntaxOf(slashComments, [doubleQuoted],
    "as async await break case catch class continue default defer do else enum extension false for func guard if import in init let nil private protocol public return self static struct switch throw throws true try var where while")],
  ["py", syntaxOf("#.*", [doubleQuoted, singleQuoted],
    "and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield")],
  ["json jsonc", syntaxOf("", [doubleQuoted], "true false null")],
  ["css scss", syntaxOf(String.raw`\/\*.*?(?:\*\/|$)`, [doubleQuoted, singleQuoted])],
  ["html htm xml svg", syntaxOf("<!--.*?(?:-->|$)", [doubleQuoted])],
];

const syntaxByExtension = new Map(
  syntaxes.flatMap(([extensions, syntax]) => extensions.split(" ").map((extension) => [extension, syntax] as const)),
);

/** The colored parts of one line, in order. The file extension in `path` picks the language. */
export function syntaxTokens(text: string, path: string): SyntaxToken[] {
  const syntax = syntaxByExtension.get(path.slice(path.lastIndexOf(".") + 1).toLowerCase());
  if (!syntax) return [];
  return [...text.matchAll(syntax)].map((match) => {
    const [kind] = Object.entries(match.groups ?? {}).find(([, value]) => value != null)!;
    return { start: match.index, end: match.index + match[0].length, kind: kind as TokenKind };
  });
}
