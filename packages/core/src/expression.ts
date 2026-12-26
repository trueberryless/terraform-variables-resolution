import {
  readHeredoc,
  readIdentifier,
  skipBalanced,
  skipTrivia,
} from "./scanner";

const ESCAPE_RE = /\\(?:u([\da-fA-F]{4})|U([\da-fA-F]{8})|(.))/gs;
const NUMBER_RE = /\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const OPERATOR_RE = /\|\||&&|==|!=|<=|>=|[<>+\-*/%]/y;

const CONSTANTS: ReadonlyMap<string, boolean | null> = new Map([
  ["false", false],
  ["null", null],
  ["true", true],
]);
const ESCAPES: ReadonlyMap<string, string> = new Map([
  ["n", "\n"],
  ["r", "\r"],
  ["t", "\t"],
]);
const PRECEDENCES = {
  "!=": 3,
  "%": 6,
  "&&": 2,
  "*": 6,
  "+": 5,
  "-": 5,
  "/": 6,
  "<": 4,
  "<=": 4,
  "==": 3,
  ">": 4,
  ">=": 4,
  "||": 1,
} as const;

/** Parses a whole expression. Syntax that can't be evaluated statically becomes an `opaque` node. */
export function parseExpression(
  text: string,
  start: number,
  end: number
): Expression {
  const cursor: Cursor = { end, position: start, text };
  try {
    const expression = parseConditional(cursor);
    if (peek(cursor) === undefined) return expression;
  } catch (error) {
    if (!(error instanceof UnsupportedSyntaxError)) throw error;
  }
  return { end, kind: "opaque", start };
}

/** Parses a reference such as `var.name.key[0]` that starts at `start`. */
export function parseReference(
  text: string,
  start: number
): Expression | undefined {
  try {
    return parsePostfix({ end: text.length, position: start, text });
  } catch (error) {
    if (!(error instanceof UnsupportedSyntaxError)) throw error;
    return;
  }
}

function parseConditional(cursor: Cursor): Expression {
  const condition = parseBinary(cursor, 1);
  if (!consume(cursor, "?")) return condition;

  const whenTrue = parseConditional(cursor);
  expect(cursor, ":");
  const whenFalse = parseConditional(cursor);
  return {
    condition,
    end: whenFalse.end,
    kind: "conditional",
    start: condition.start,
    whenFalse,
    whenTrue,
  };
}

function parseBinary(cursor: Cursor, minimumPrecedence: number): Expression {
  let left = parseUnary(cursor);
  for (;;) {
    const operator = peekOperator(cursor);
    if (!operator || PRECEDENCES[operator] < minimumPrecedence) return left;

    cursor.position += operator.length;
    const right = parseBinary(cursor, PRECEDENCES[operator] + 1);
    left = {
      end: right.end,
      kind: "binary",
      left,
      operator,
      right,
      start: left.start,
    };
  }
}

function parseUnary(cursor: Cursor): Expression {
  const operator = peek(cursor);
  if (operator !== "-" && operator !== "!") return parsePostfix(cursor);

  const start = cursor.position++;
  const operand = parseUnary(cursor);
  return { end: operand.end, kind: "unary", operand, operator, start };
}

function parsePostfix(cursor: Cursor): Expression {
  let target = parsePrimary(cursor);
  for (;;) {
    const character = cursor.text[cursor.position];
    if (cursor.position >= cursor.end) return target;

    if (character === ".") {
      const keyStart = cursor.position + 1;
      if (cursor.text[keyStart] === "*") return parseSplat(cursor, target);

      cursor.position = keyStart;
      const key = parseAttributeName(cursor);
      target = {
        end: cursor.position,
        isIndex: false,
        key,
        kind: "access",
        start: target.start,
        target,
      };
    } else if (character === "[") {
      if (cursor.text[cursor.position + 1] === "*") {
        return parseSplat(cursor, target);
      }
      cursor.position++;
      const key = parseConditional(cursor);
      expect(cursor, "]");
      target = {
        end: cursor.position,
        isIndex: true,
        key,
        kind: "access",
        start: target.start,
        target,
      };
    } else {
      return target;
    }
  }
}

function parseAttributeName(cursor: Cursor): Expression {
  const start = cursor.position;
  const value =
    readIdentifier(cursor.text, start) ?? readMatch(cursor, NUMBER_RE);
  if (value === undefined) throw new UnsupportedSyntaxError();

  cursor.position = start + value.length;
  return { end: cursor.position, kind: "literal", start, value };
}

function parseSplat(cursor: Cursor, target: Expression): Expression {
  cursor.position += cursor.text[cursor.position] === "[" ? 3 : 2;
  while (cursor.position < cursor.end) {
    if (cursor.text[cursor.position] === ".") {
      cursor.position++;
      parseAttributeName(cursor);
    } else if (cursor.text[cursor.position] === "[") {
      cursor.position = skipBalanced(cursor.text, cursor.position);
    } else {
      break;
    }
  }
  return { end: cursor.position, kind: "splat", start: target.start, target };
}

function parsePrimary(cursor: Cursor): Expression {
  const character = peek(cursor);
  const start = cursor.position;

  switch (character) {
    case '"':
      return parseString(cursor);
    case "<":
      return parseHeredoc(cursor);
    case "(": {
      cursor.position++;
      const expression = parseConditional(cursor);
      expect(cursor, ")");
      return expression;
    }
    case "[":
      return isForExpression(cursor) ? skipOpaque(cursor) : parseList(cursor);
    case "{":
      return isForExpression(cursor) ? skipOpaque(cursor) : parseObject(cursor);
  }

  const number = readMatch(cursor, NUMBER_RE);
  if (number !== undefined) {
    cursor.position += number.length;
    return literal(start, cursor.position, Number(number));
  }

  const name = readIdentifier(cursor.text, start);
  if (name === undefined) throw new UnsupportedSyntaxError();
  cursor.position += name.length;

  const constant = CONSTANTS.get(name);
  if (constant !== undefined) return literal(start, cursor.position, constant);
  if (cursor.text[cursor.position] === "(") return parseCall(cursor, name);
  return { end: cursor.position, kind: "name", name, start };
}

function parseCall(cursor: Cursor, name: string): Expression {
  const start = cursor.position - name.length;
  cursor.position++;
  const items = parseItems(cursor, ")");
  return { arguments: items, end: cursor.position, kind: "call", name, start };
}

function parseList(cursor: Cursor): Expression {
  const start = cursor.position++;
  const items = parseItems(cursor, "]");
  return { end: cursor.position, items, kind: "list", start };
}

function parseItems(cursor: Cursor, close: string) {
  const items: Expression[] = [];
  while (!consume(cursor, close)) {
    items.push(parseConditional(cursor));
    if (!consume(cursor, ",")) {
      expect(cursor, close);
      break;
    }
  }
  return items;
}

function parseObject(cursor: Cursor): Expression {
  const start = cursor.position++;
  const entries: ObjectEntry[] = [];
  while (!consume(cursor, "}")) {
    const key = parseObjectKey(cursor);
    if (!consume(cursor, "=")) expect(cursor, ":");
    entries.push({ key, value: parseConditional(cursor) });
    consume(cursor, ",");
  }
  return { end: cursor.position, entries, kind: "object", start };
}

function parseObjectKey(cursor: Cursor): Expression {
  const key = parseConditional(cursor);
  return key.kind === "name" ? literal(key.start, key.end, key.name) : key;
}

function parseString(cursor: Cursor): Expression {
  const start = cursor.position++;
  const parts: TemplatePart[] = [];
  let chunkStart = cursor.position;

  for (;;) {
    const character = cursor.text[cursor.position];
    if (cursor.position >= cursor.end || character === "\n") {
      throw new UnsupportedSyntaxError();
    }
    if (character === '"') break;
    if (character === "\\") {
      cursor.position += 2;
    } else if (isEscapedMarker(cursor)) {
      cursor.position += 3;
    } else if (isMarker(cursor)) {
      parts.push(unescapeString(cursor.text, chunkStart, cursor.position));
      parts.push(parseInterpolation(cursor));
      chunkStart = cursor.position;
    } else {
      cursor.position++;
    }
  }

  parts.push(unescapeString(cursor.text, chunkStart, cursor.position++));
  return createTemplate(start, cursor.position, parts);
}

function parseHeredoc(cursor: Cursor): Expression {
  const start = cursor.position;
  const heredoc = readHeredoc(cursor.text, start);
  if (!heredoc) throw new UnsupportedSyntaxError();

  const { contentEnd, contentStart, end, isIndented } = heredoc;
  const content: Cursor = {
    end: contentEnd,
    position: contentStart,
    text: cursor.text,
  };
  const parts: TemplatePart[] = [];
  let chunkStart = contentStart;
  while (content.position < contentEnd) {
    if (isEscapedMarker(content)) {
      content.position += 3;
    } else if (isMarker(content)) {
      parts.push(unescapeMarkers(content.text, chunkStart, content.position));
      parts.push(parseInterpolation(content));
      chunkStart = content.position;
    } else {
      content.position++;
    }
  }
  parts.push(unescapeMarkers(content.text, chunkStart, contentEnd));

  cursor.position = end;
  return createTemplate(
    start,
    end,
    isIndented
      ? stripIndentation(parts, cursor.text.slice(contentStart, contentEnd))
      : parts
  );
}

function stripIndentation(
  parts: TemplatePart[],
  content: string
): TemplatePart[] {
  const indentations = content
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => line.length - line.trimStart().length);
  const indentation = Math.min(...indentations);
  if (!Number.isFinite(indentation)) return parts;

  const followingLines = new RegExp(`\\n[ \\t]{1,${indentation}}`, "g");
  return parts.map((part, index) => {
    if (indentation === 0 || typeof part !== "string") return part;
    const stripped = part.replace(followingLines, "\n");
    return index === 0 ? stripped.slice(indentation) : stripped;
  });
}

function parseInterpolation(cursor: Cursor): Expression {
  const isDirective = cursor.text[cursor.position] === "%";
  cursor.position += 2;
  if (isDirective || cursor.text[cursor.position] === "~") {
    throw new UnsupportedSyntaxError();
  }
  const expression = parseConditional(cursor);
  expect(cursor, "}");
  return expression;
}

function createTemplate(
  start: number,
  end: number,
  parts: TemplatePart[]
): Expression {
  const filledParts = parts.filter((part) => part !== "");
  const [first = "", second] = filledParts;
  if (second !== undefined) {
    return { end, kind: "template", parts: filledParts, start };
  }
  return typeof first === "string" ? literal(start, end, first) : first;
}

function isMarker({ position, text }: Cursor) {
  const character = text[position];
  return (character === "$" || character === "%") && text[position + 1] === "{";
}

function isEscapedMarker({ position, text }: Cursor) {
  const character = text[position];
  return (
    (character === "$" || character === "%") &&
    text[position + 1] === character &&
    text[position + 2] === "{"
  );
}

function unescapeString(text: string, start: number, end: number) {
  return unescapeMarkers(text, start, end).replace(
    ESCAPE_RE,
    (_, short?: string, long?: string, character = "") => {
      const codePoint = short ?? long;
      return codePoint === undefined
        ? (ESCAPES.get(character) ?? character)
        : decodeCodePoint(codePoint);
    }
  );
}

function decodeCodePoint(digits: string) {
  const codePoint = Number.parseInt(digits, 16);
  if (codePoint > 0x10ffff) throw new UnsupportedSyntaxError();
  return String.fromCodePoint(codePoint);
}

function unescapeMarkers(text: string, start: number, end: number) {
  return text.slice(start, end).replaceAll("$${", "${").replaceAll("%%{", "%{");
}

function isForExpression({ position, text }: Cursor) {
  const next = skipTrivia(text, position + 1);
  return (
    readIdentifier(text, next) === "for" && /\s/.test(text[next + 3] ?? "")
  );
}

function skipOpaque(cursor: Cursor): Expression {
  const start = cursor.position;
  cursor.position = skipBalanced(cursor.text, start);
  return { end: cursor.position, kind: "opaque", start };
}

function literal(start: number, end: number, value: Scalar): Expression {
  return { end, kind: "literal", start, value };
}

function peek(cursor: Cursor) {
  cursor.position = Math.min(
    skipTrivia(cursor.text, cursor.position),
    cursor.end
  );
  return cursor.position < cursor.end
    ? cursor.text[cursor.position]
    : undefined;
}

function peekOperator(cursor: Cursor) {
  if (peek(cursor) === undefined) return;
  return readMatch(cursor, OPERATOR_RE) as BinaryOperator | undefined;
}

function readMatch({ position, text }: Cursor, pattern: RegExp) {
  pattern.lastIndex = position;
  return pattern.exec(text)?.[0];
}

function consume(cursor: Cursor, character: string) {
  if (peek(cursor) !== character) return false;
  cursor.position++;
  return true;
}

function expect(cursor: Cursor, character: string) {
  if (!consume(cursor, character)) throw new UnsupportedSyntaxError();
}

class UnsupportedSyntaxError extends Error {}

export type BinaryOperator = keyof typeof PRECEDENCES;

export type Expression = { end: number; start: number } & (
  | { arguments: Expression[]; kind: "call"; name: string }
  | {
      condition: Expression;
      kind: "conditional";
      whenFalse: Expression;
      whenTrue: Expression;
    }
  | { entries: ObjectEntry[]; kind: "object" }
  | {
      /** Whether the key is written in brackets, like `[0]`. */
      isIndex: boolean;
      key: Expression;
      kind: "access";
      target: Expression;
    }
  | { items: Expression[]; kind: "list" }
  | {
      kind: "binary";
      left: Expression;
      operator: BinaryOperator;
      right: Expression;
    }
  | { kind: "literal"; value: Scalar }
  | { kind: "name"; name: string }
  | { kind: "opaque" }
  | { kind: "splat"; target: Expression }
  | { kind: "template"; parts: TemplatePart[] }
  | { kind: "unary"; operand: Expression; operator: "!" | "-" }
);

export type Scalar = boolean | null | number | string;

interface Cursor {
  end: number;
  position: number;
  text: string;
}

interface ObjectEntry {
  key: Expression;
  value: Expression;
}

type TemplatePart = Expression | string;
