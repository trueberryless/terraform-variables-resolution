import type { Scalar } from "./expression";
import { formatValue, type Value, type ValueContent } from "./value";

const FORMAT_VERB_RE = /%(.)/g;

/** Terraform functions that are commonly used to build names, tags and lookups. */
const FUNCTIONS: ReadonlyMap<string, TerraformFunction> = new Map(
  Object.entries({
    coalesce: (...values) =>
      values.find(
        (value) =>
          value.kind !== "scalar" ||
          (value.value !== null && value.value !== "")
      ),
    concat: (...lists) => {
      const items = lists.map(getItems);
      return items.every((item) => item !== undefined)
        ? { items: items.flat(), kind: "list" }
        : undefined;
    },
    format: (template, ...values) => formatText(template, values),
    join: (separator, list) => {
      const separatorText = getText(separator);
      const texts = getItems(list)?.map(getText);
      return separatorText !== undefined &&
        texts?.every((text) => text !== undefined)
        ? scalar(texts.join(separatorText))
        : undefined;
    },
    length: (value) => {
      if (value?.kind === "list") return scalar(value.items.length);
      if (value?.kind === "object") return scalar(value.entries.size);
      const text = getString(value);
      return text === undefined ? undefined : scalar(Array.from(text).length);
    },
    lookup: (object, key, fallback) => {
      const name = getText(key);
      return object?.kind === "object" && name !== undefined
        ? (object.entries.get(name) ?? fallback)
        : undefined;
    },
    lower: (value) => mapText(value, (text) => text.toLowerCase()),
    merge: (...objects) => {
      const entries = new Map<string, Value>();
      for (const object of objects) {
        if (isNull(object)) continue;
        if (object.kind !== "object") return;
        for (const [key, value] of object.entries) entries.set(key, value);
      }
      return { entries, kind: "object" };
    },
    tolist: (value) => (value?.kind === "list" ? value : undefined),
    tomap: (value) => (value?.kind === "object" ? value : undefined),
    tonumber: (value) => {
      const number =
        value?.kind === "scalar" ? toNumber(value.value) : undefined;
      return number === undefined ? undefined : scalar(number);
    },
    toset: (value) => {
      const items = getItems(value);
      if (!items) return;
      const uniqueItems = new Map(
        items.map((item) => [formatValue(item), item])
      );
      return { items: Array.from(uniqueItems.values()), kind: "list" };
    },
    tostring: (value) => mapText(value, (text) => text),
    trimspace: (value) => mapText(value, (text) => text.trim()),
    upper: (value) => mapText(value, (text) => text.toUpperCase()),
  } satisfies Record<string, TerraformFunction>)
);

/** Calls a Terraform function, or returns `undefined` when it isn't supported for these arguments. */
export function callFunction(
  name: string,
  values: Value[]
): ValueContent | undefined {
  return FUNCTIONS.get(name)?.(...values);
}

/** Converts a scalar to a string the way Terraform does in templates. */
export function getText(value?: Value): string | undefined {
  return value?.kind === "scalar" && value.value !== null
    ? String(value.value)
    : undefined;
}

export function toNumber(value: Scalar): number | undefined {
  if (typeof value === "number") return value;
  if (typeof value !== "string" || value.trim() === "") return;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function formatText(
  template: Value | undefined,
  values: Value[]
): ValueContent | undefined {
  const text = getString(template);
  if (text === undefined) return;

  let isSupported = true;
  let index = 0;
  const result = text.replace(FORMAT_VERB_RE, (_, verb: string) => {
    if (verb === "%") return "%";
    const value = getText(values[index++]);
    if (value === undefined || !"dsv".includes(verb)) isSupported = false;
    return value ?? "";
  });

  return isSupported && index === values.length ? scalar(result) : undefined;
}

function getItems(value?: Value) {
  return value?.kind === "list" ? value.items : undefined;
}

function getString(value?: Value) {
  return value?.kind === "scalar" && typeof value.value === "string"
    ? value.value
    : undefined;
}

function isNull(value: Value) {
  return value.kind === "scalar" && value.value === null;
}

function mapText(value: Value | undefined, map: (text: string) => string) {
  const text = getText(value);
  return text === undefined ? undefined : scalar(map(text));
}

function scalar(value: Scalar): ValueContent {
  return { kind: "scalar", value };
}

type TerraformFunction = (...values: Value[]) => ValueContent | undefined;
