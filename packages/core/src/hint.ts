import { basename } from "node:path";
import { pathToFileURL } from "node:url";

import type { Source } from "./config";
import type { Expression } from "./expression";
import { formatValue, type Origin, type Value } from "./value";

const MAX_LABEL_LENGTH = 48;
const MAX_TOOLTIP_ORIGINS = 5;
const MAX_TOOLTIP_VALUE_LENGTH = 2000;
const MAX_TOOLTIP_VALUES = 10;
const BACKTICKS_RE = /`{3,}/g;

const LINE_OFFSETS = new WeakMap<Source, number[]>();

export function createHint(
  source: Source,
  reference: Expression,
  values: ResolvedValue[]
): Hint {
  return {
    label: `→ ${formatLabel(values)}`,
    position: getPosition(source, reference.end),
    target: getLocation(values[0]?.origins[0] ?? { offset: 0, source }),
    tooltip: formatTooltip(values),
  };
}

function formatLabel(values: ResolvedValue[]) {
  const [first, ...rest] = values.map(({ text }) =>
    truncate(text.replaceAll("\n", " "), MAX_LABEL_LENGTH)
  );
  let label = first ?? "";
  let hiddenCount = rest.length;
  for (const text of rest) {
    if (label.length + text.length > MAX_LABEL_LENGTH) break;
    label += ` | ${text}`;
    hiddenCount--;
  }
  return hiddenCount > 0 ? `${label} | +${hiddenCount}` : label;
}

function formatTooltip(values: ResolvedValue[]) {
  const sections = values.slice(0, MAX_TOOLTIP_VALUES).map((resolved) => {
    const value = truncate(
      formatValue(resolved.value, { isMultiline: true }),
      MAX_TOOLTIP_VALUE_LENGTH
    ).replace(BACKTICKS_RE, "``");
    return `\`\`\`terraform\n${value}\n\`\`\`\n${formatOrigins(resolved.origins)}`;
  });
  const hiddenCount = values.length - sections.length;
  if (hiddenCount > 0) sections.push(`+${hiddenCount} more`);
  return sections.join("\n\n");
}

function formatOrigins(origins: Origin[]) {
  const links = new Set(
    origins.map((origin) => {
      const { path, position } = getLocation(origin);
      const line = position.line + 1;
      return `[${basename(path)}:${line}](${pathToFileURL(path).href}#L${line})`;
    })
  );
  const visibleLinks = Array.from(links).slice(0, MAX_TOOLTIP_ORIGINS);
  const hiddenCount = links.size - visibleLinks.length;
  return [
    ...visibleLinks,
    ...(hiddenCount > 0 ? [`+${hiddenCount}`] : []),
  ].join(" · ");
}

function getLocation({ offset, source }: Origin): Location {
  return { path: source.path, position: getPosition(source, offset) };
}

function getPosition(source: Source, offset: number): Position {
  const lineOffsets = getLineOffsets(source);
  let low = 0;
  let high = lineOffsets.length;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if ((lineOffsets[middle] ?? 0) <= offset) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return { character: offset - (lineOffsets[low] ?? 0), line: low };
}

function getLineOffsets(source: Source) {
  let offsets = LINE_OFFSETS.get(source);
  if (!offsets) {
    offsets = [0];
    let newline = source.text.indexOf("\n");
    while (newline !== -1) {
      offsets.push(newline + 1);
      newline = source.text.indexOf("\n", newline + 1);
    }
    LINE_OFFSETS.set(source, offsets);
  }
  return offsets;
}

function truncate(text: string, maxLength: number) {
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

export interface Hint {
  label: string;
  position: Position;
  /** The place where the first value is written. */
  target: Location;
  /** Markdown that lists each value with links to the places it comes from. */
  tooltip: string;
}

export interface Location {
  path: string;
  position: Position;
}

/** A zero-based position, as used by editors. */
export interface Position {
  character: number;
  line: number;
}

export interface ResolvedValue {
  origins: Origin[];
  text: string;
  value: Value;
}
