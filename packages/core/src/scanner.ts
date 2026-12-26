const NEWLINE = 10;
const SPACE = 32;
const TAB = 9;
const CARRIAGE_RETURN = 13;
const QUOTE = 34;
const HASH = 35;
const DOLLAR = 36;
const PERCENT = 37;
const ASTERISK = 42;
const COMMA = 44;
const SLASH = 47;
const LESS_THAN = 60;
const BACKSLASH = 92;
const OPEN_BRACE = 123;

const HEREDOC_RE = /<<(-?)([\p{L}_][\p{L}\p{N}_-]*)\r?\n/uy;
const IDENTIFIER_RE = /[\p{L}_][\p{L}\p{N}_-]*/uy;
const TOP_LEVEL_BLOCK_RE =
  /(?:check|data|ephemeral|import|locals|module|moved|output|provider|removed|resource|terraform|variable)[ \t]*["{]/y;

/** Skips whitespace, newlines and comments. */
export function skipTrivia(text: string, position: number): number {
  while (position < text.length) {
    const code = text.charCodeAt(position);
    const next =
      code === NEWLINE || isInlineSpace(code)
        ? position + 1
        : skipComment(text, position);
    if (next === position) return position;
    position = next;
  }
  return position;
}

/** Skips spaces, tabs and block comments, but stays on the current line. */
export function skipInlineTrivia(text: string, position: number): number {
  while (position < text.length) {
    const next = isInlineSpace(text.charCodeAt(position))
      ? position + 1
      : isBlockComment(text, position)
        ? skipComment(text, position)
        : position;
    if (next === position) return position;
    position = next;
  }
  return position;
}

/** Skips one string, heredoc, comment or single character. */
export function skipToken(text: string, position: number): number {
  switch (text.charCodeAt(position)) {
    case QUOTE:
      return skipString(text, position);
    case LESS_THAN:
      return readHeredoc(text, position)?.end ?? position + 1;
    case HASH:
    case SLASH:
      return Math.max(skipComment(text, position), position + 1);
    default:
      return position + 1;
  }
}

/**
 * Skips from an opening bracket to behind its closing one. A top-level block at the start of a line ends the search,
 * so that a missing bracket never hides the rest of the file.
 */
export function skipBalanced(text: string, position: number): number {
  let depth = 0;
  while (position < text.length) {
    const code = text.charCodeAt(position);
    if (isOpeningBracket(code)) {
      depth++;
      position++;
    } else if (isClosingBracket(code)) {
      depth--;
      position++;
      if (depth === 0) return position;
    } else if (code === NEWLINE) {
      position++;
      if (isTopLevelBlock(text, position)) return position;
    } else {
      position = skipToken(text, position);
    }
  }
  return position;
}

/** Returns the end of the expression at `position`, without trailing whitespace. */
export function skipExpression(text: string, position: number): number {
  let end = position;
  while (position < text.length) {
    const code = text.charCodeAt(position);
    if (code === NEWLINE || code === COMMA || isClosingBracket(code)) break;
    if (isInlineSpace(code)) {
      position++;
      continue;
    }
    if (skipComment(text, position) !== position) {
      if (!isBlockComment(text, position)) break;
      position = skipComment(text, position);
      continue;
    }
    position = isOpeningBracket(code)
      ? skipBalanced(text, position)
      : skipToken(text, position);
    end = position;
  }
  return end;
}

export function readIdentifier(
  text: string,
  position: number
): string | undefined {
  IDENTIFIER_RE.lastIndex = position;
  return IDENTIFIER_RE.exec(text)?.[0];
}

export function readHeredoc(
  text: string,
  position: number
): Heredoc | undefined {
  HEREDOC_RE.lastIndex = position;
  const match = HEREDOC_RE.exec(text);
  if (!match) return;

  const contentStart = HEREDOC_RE.lastIndex;
  let lineStart = contentStart;
  while (lineStart < text.length) {
    const newline = text.indexOf("\n", lineStart);
    const lineEnd = newline === -1 ? text.length : newline;
    const line = text.slice(lineStart, lineEnd);
    if (line.trim() === match[2]) {
      return {
        contentEnd: lineStart,
        contentStart,
        end: lineStart + line.trimEnd().length,
        isIndented: match[1] === "-",
      };
    }
    lineStart = lineEnd + 1;
  }
  return;
}

/** Returns whether `position` starts a line with a block that only exists at the top level of a file. */
export function isTopLevelBlock(text: string, position: number): boolean {
  if (position > 0 && text.charCodeAt(position - 1) !== NEWLINE) return false;
  TOP_LEVEL_BLOCK_RE.lastIndex = position;
  return TOP_LEVEL_BLOCK_RE.test(text);
}

function skipString(text: string, position: number): number {
  position++;
  while (position < text.length) {
    switch (text.charCodeAt(position)) {
      case QUOTE:
        return position + 1;
      case NEWLINE:
        return position;
      case BACKSLASH:
        position += 2;
        break;
      case DOLLAR:
      case PERCENT:
        position = skipTemplateMarker(text, position);
        break;
      default:
        position++;
    }
  }
  return text.length;
}

function skipTemplateMarker(text: string, position: number): number {
  const marker = text.charCodeAt(position);
  if (text.charCodeAt(position + 1) === OPEN_BRACE) {
    return skipBalanced(text, position + 1);
  }
  const isEscaped =
    text.charCodeAt(position + 1) === marker &&
    text.charCodeAt(position + 2) === OPEN_BRACE;
  return position + (isEscaped ? 3 : 1);
}

function skipComment(text: string, position: number): number {
  if (isBlockComment(text, position)) {
    const end = text.indexOf("*/", position + 2);
    return end === -1 ? text.length : end + 2;
  }
  const code = text.charCodeAt(position);
  const isLineComment =
    code === HASH ||
    (code === SLASH && text.charCodeAt(position + 1) === SLASH);
  if (!isLineComment) return position;

  const newline = text.indexOf("\n", position);
  return newline === -1 ? text.length : newline;
}

function isBlockComment(text: string, position: number) {
  return (
    text.charCodeAt(position) === SLASH &&
    text.charCodeAt(position + 1) === ASTERISK
  );
}

function isInlineSpace(code: number) {
  return code === SPACE || code === TAB || code === CARRIAGE_RETURN;
}

function isOpeningBracket(code: number) {
  return code === 40 || code === 91 || code === OPEN_BRACE;
}

function isClosingBracket(code: number) {
  return code === 41 || code === 93 || code === 125;
}

interface Heredoc {
  contentEnd: number;
  contentStart: number;
  end: number;
  isIndented: boolean;
}
