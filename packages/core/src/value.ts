import type { Definition } from "./config";
import type { Scalar } from "./expression";

const IDENTIFIER_RE = /^[\p{L}_][\p{L}\p{N}_-]*$/u;

/** Formats a value as HCL, on a single line or with one entry per line. */
export function formatValue(value: Value, options?: FormatOptions): string {
  const isMultiline = options?.isMultiline ?? false;
  const depth = options?.depth ?? 0;
  const nested = { depth: depth + 1, isMultiline };

  switch (value.kind) {
    case "scalar":
      return typeof value.value === "string"
        ? quote(value.value)
        : String(value.value);
    case "unknown":
      return value.text;
    case "list":
      return formatCollection(
        value.items.map((item) => formatValue(item, nested)),
        { close: "]", depth, isMultiline, open: "[", separator: "," }
      );
    case "object":
      return formatCollection(
        Array.from(
          value.entries,
          ([key, entry]) =>
            `${IDENTIFIER_RE.test(key) ? key : quote(key)} = ${formatValue(entry, nested)}`
        ),
        { close: "}", depth, isMultiline, open: "{", separator: "" }
      );
  }
}

/** Returns whether a value contains no part that is only known when Terraform runs. */
export function isKnown(value: Value): boolean {
  switch (value.kind) {
    case "scalar":
      return true;
    case "unknown":
      return false;
    case "list":
      return value.items.every(isKnown);
    case "object":
      return Array.from(value.entries.values()).every(isKnown);
  }
}

function formatCollection(items: string[], options: CollectionOptions) {
  const { close, depth, isMultiline, open, separator } = options;
  if (items.length === 0) return `${open}${close}`;
  if (!isMultiline) {
    const padding = open === "{" ? " " : "";
    return `${open}${padding}${items.join(", ")}${padding}${close}`;
  }

  const indentation = "  ".repeat(depth);
  const lines = items.map((item) => `${indentation}  ${item}${separator}`);
  return [open, ...lines, `${indentation}${close}`].join("\n");
}

function quote(text: string) {
  return JSON.stringify(text);
}

/** The position that a value was written at. */
export interface Origin {
  offset: number;
  source: Definition["source"];
}

export type Value = { origin: Origin } & ValueContent;

export type ValueContent =
  | { entries: Map<string, Value>; kind: "object" }
  | { items: Value[]; kind: "list" }
  | { kind: "scalar"; value: Scalar }
  /** `text` is the source code that is left after filling in everything that is known. */
  | { kind: "unknown"; text: string };

interface CollectionOptions {
  close: string;
  depth: number;
  isMultiline: boolean;
  open: string;
  separator: string;
}

interface FormatOptions {
  depth?: number;
  isMultiline?: boolean;
}
