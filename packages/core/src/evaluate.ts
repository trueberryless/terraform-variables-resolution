import type { Source } from "./config";
import type { BinaryOperator, Expression, Scalar } from "./expression";
import { callFunction, getText, toNumber } from "./functions";
import { formatValue, isKnown, type Value, type ValueContent } from "./value";

const REFERENCE_RE = /^[\p{L}_][\p{L}\p{N}_.[\]"-]*$/u;
const WHITESPACE_RE = /\s+/g;

/** Evaluates an expression. Parts that are only known when Terraform runs stay as source code. */
export function evaluate(expression: Expression, scope: Scope): Value {
  switch (expression.kind) {
    case "access":
      return evaluateAccess(expression, scope);
    case "conditional":
      return evaluateConditional(expression, scope);
    default:
      return createValue(
        evaluateContent(expression, scope) ?? getSourceCode(expression, scope),
        expression,
        scope
      );
  }
}

function evaluateContent(
  expression: Exclude<Expression, AccessExpression | ConditionalExpression>,
  scope: Scope
): ValueContent | undefined {
  switch (expression.kind) {
    case "binary":
      return evaluateBinary(expression, scope);
    case "call": {
      const values = expression.arguments.map((argument) =>
        evaluate(argument, scope)
      );
      return values.every(isKnown)
        ? callFunction(expression.name, values)
        : undefined;
    }
    case "list":
      return {
        items: expression.items.map((item) => evaluate(item, scope)),
        kind: "list",
      };
    case "literal":
      return { kind: "scalar", value: expression.value };
    case "name":
    case "opaque":
    case "splat":
      return;
    case "object":
      return evaluateObject(expression, scope);
    case "template":
      return evaluateTemplate(expression, scope);
    case "unary":
      return evaluateUnary(expression, scope);
  }
}

function evaluateAccess(expression: AccessExpression, scope: Scope): Value {
  const accesses: AccessExpression[] = [];
  let root: Expression = expression;
  while (root.kind === "access") {
    accesses.unshift(root);
    root = root.target;
  }

  let value: Value;
  if (root.kind === "name") {
    const resolved = scope.resolve(root.name, accesses);
    if (!resolved) {
      return createValue(getSourceCode(expression, scope), expression, scope);
    }
    value = resolved.value;
    accesses.splice(0, resolved.accessCount);
  } else {
    value = evaluate(root, scope);
  }

  for (const access of accesses) {
    if (value.kind === "unknown" && REFERENCE_RE.test(value.text)) {
      const path = scope.source.text.slice(access.target.end, access.end);
      value = { ...value, text: `${value.text}${path}` };
      continue;
    }
    const member = getMember(value, evaluate(access.key, scope));
    if (!member) {
      return createValue(getSourceCode(expression, scope), expression, scope);
    }
    value = member;
  }
  return value;
}

function getMember(value: Value, key: Value) {
  const name = getText(key);
  if (name === undefined) return;
  if (value.kind === "object") return value.entries.get(name);
  return value.kind === "list" ? value.items[Number(name)] : undefined;
}

function evaluateConditional(
  expression: ConditionalExpression,
  scope: Scope
): Value {
  const condition = getText(evaluate(expression.condition, scope));
  if (condition === "true") return evaluate(expression.whenTrue, scope);
  if (condition === "false") return evaluate(expression.whenFalse, scope);
  return createValue(getSourceCode(expression, scope), expression, scope);
}

function evaluateObject(
  expression: Extract<Expression, { kind: "object" }>,
  scope: Scope
): ValueContent | undefined {
  const entries = new Map<string, Value>();
  for (const { key, value } of expression.entries) {
    const name = getText(evaluate(key, scope));
    if (name === undefined) return;
    entries.set(name, evaluate(value, scope));
  }
  return { entries, kind: "object" };
}

function evaluateTemplate(
  expression: Extract<Expression, { kind: "template" }>,
  scope: Scope
): ValueContent | undefined {
  const values = expression.parts.map((part) =>
    typeof part === "string" ? part : evaluate(part, scope)
  );
  const hasCollection = values.some(
    (value) =>
      typeof value !== "string" &&
      value.kind !== "unknown" &&
      getText(value) === undefined
  );
  if (hasCollection) return;

  const texts = values.map((value) => {
    if (typeof value === "string") return value;
    return value.kind === "unknown"
      ? `\${${value.text}}`
      : (getText(value) ?? "");
  });
  const text = texts.join("");
  const hasUnknown = values.some(
    (value) => typeof value !== "string" && value.kind === "unknown"
  );
  return hasUnknown
    ? { kind: "unknown", text: `"${text}"` }
    : { kind: "scalar", value: text };
}

function evaluateUnary(
  expression: Extract<Expression, { kind: "unary" }>,
  scope: Scope
): ValueContent | undefined {
  const operand = evaluate(expression.operand, scope);
  if (operand.kind !== "scalar") return;

  if (expression.operator === "!") {
    const text = getText(operand);
    return text === "true" || text === "false"
      ? { kind: "scalar", value: text === "false" }
      : undefined;
  }
  const number = toNumber(operand.value);
  return number === undefined ? undefined : { kind: "scalar", value: -number };
}

function evaluateBinary(
  expression: Extract<Expression, { kind: "binary" }>,
  scope: Scope
): ValueContent | undefined {
  const left = evaluate(expression.left, scope);
  const right = evaluate(expression.right, scope);
  const { operator } = expression;
  if (operator === "&&" || operator === "||") {
    // Like Terraform, one operand can decide the result while the other is unknown.
    const decidingValue = operator === "||";
    const operands = [left, right];
    const isDecided =
      operands.some((operand) => operand.kind === "unknown") &&
      operands.some(
        (operand) =>
          operand.kind === "scalar" && operand.value === decidingValue
      );
    if (isDecided) return { kind: "scalar", value: decidingValue };
  }
  if (!isKnown(left) || !isKnown(right)) return;

  if (operator === "==" || operator === "!=") {
    const isEqual = formatValue(left) === formatValue(right);
    return { kind: "scalar", value: isEqual === (operator === "==") };
  }
  if (left.kind !== "scalar" || right.kind !== "scalar") return;

  const value =
    operator === "&&" || operator === "||"
      ? combineBooleans(operator, left.value, right.value)
      : calculate(operator, toNumber(left.value), toNumber(right.value));
  return value === undefined ? undefined : { kind: "scalar", value };
}

function combineBooleans(operator: "&&" | "||", left: Scalar, right: Scalar) {
  if (typeof left !== "boolean" || typeof right !== "boolean") return;
  return operator === "&&" ? left && right : left || right;
}

function calculate(
  operator: Exclude<BinaryOperator, "!=" | "&&" | "==" | "||">,
  left?: number,
  right?: number
) {
  if (left === undefined || right === undefined) return;
  switch (operator) {
    case "%":
      return right === 0 ? undefined : left % right;
    case "*":
      return left * right;
    case "+":
      return left + right;
    case "-":
      return left - right;
    case "/":
      return right === 0 ? undefined : left / right;
    case "<":
      return left < right;
    case "<=":
      return left <= right;
    case ">":
      return left > right;
    case ">=":
      return left >= right;
  }
}

function getSourceCode(expression: Expression, scope: Scope): ValueContent {
  const code = scope.source.text.slice(expression.start, expression.end);
  return { kind: "unknown", text: code.replace(WHITESPACE_RE, " ") };
}

function createValue(
  content: ValueContent,
  expression: Expression,
  scope: Scope
): Value {
  return {
    ...content,
    origin: { offset: expression.start, source: scope.source },
  };
}

export type AccessExpression = Extract<Expression, { kind: "access" }>;

/** Resolves names like `var` for the file and module that an expression belongs to. */
export interface Scope {
  resolve: (
    root: string,
    accesses: AccessExpression[]
  ) => ResolvedName | undefined;
  source: Source;
}

export interface ResolvedName {
  /** The number of accesses that are part of the name, such as 2 for `module.name.output`. */
  accessCount: number;
  value: Value;
}

type ConditionalExpression = Extract<Expression, { kind: "conditional" }>;
