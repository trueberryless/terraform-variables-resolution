import { type Expression, parseReference } from "./expression";
import {
  readHeredoc,
  readIdentifier,
  skipBalanced,
  skipToken,
} from "./scanner";

const IDENTIFIER_START_RE = /[\p{L}_]/u;
const TEMPLATE_MARKER_RE = /([$%]*)[$%]\{/g;

/** Finds every reference to a variable, local or module output, including those inside of strings. */
export function findReferences(text: string): Expression[] {
  const references: Expression[] = [];
  scanCode(text, 0, text.length, references);
  return references;
}

function scanCode(
  text: string,
  position: number,
  end: number,
  references: Expression[]
) {
  while (position < end) {
    const character = text.charAt(position);

    if (character === '"' || character === "<") {
      const heredoc =
        character === "<" ? readHeredoc(text, position) : undefined;
      const tokenEnd = heredoc?.end ?? skipToken(text, position);
      scanTemplate(
        text,
        heredoc?.contentStart ?? position + 1,
        heredoc?.contentEnd ?? tokenEnd,
        references
      );
      position = tokenEnd;
    } else if (IDENTIFIER_START_RE.test(character)) {
      const name = readIdentifier(text, position) ?? character;
      if (isReferenceRoot(text, position, name)) {
        const reference = parseReference(text, position);
        if (reference) references.push(reference);
      }
      position += name.length;
    } else {
      position = skipToken(text, position);
    }
  }
}

function scanTemplate(
  text: string,
  start: number,
  end: number,
  references: Expression[]
) {
  const content = text.slice(start, end);
  if (!content.includes("{")) return;

  let scannedUntil = 0;
  for (const match of content.matchAll(TEMPLATE_MARKER_RE)) {
    const isEscaped = (match[1]?.length ?? 0) % 2 === 1;
    if (isEscaped || match.index < scannedUntil) continue;

    const brace = start + match.index + match[0].length - 1;
    const templateEnd = Math.min(skipBalanced(text, brace), end);
    scanCode(text, brace + 1, templateEnd, references);
    scannedUntil = templateEnd - start;
  }
}

function isReferenceRoot(text: string, position: number, name: string) {
  return (
    (name === "var" || name === "local" || name === "module") &&
    text[position + name.length] === "." &&
    text[position - 1] !== "."
  );
}
