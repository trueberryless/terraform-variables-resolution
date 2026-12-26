import { basename } from "node:path";

const AUTOMATIC_VARIABLE_FILE_RE =
  /^terraform\.tfvars(?:\.json)?$|\.auto\.tfvars(?:\.json)?$/;
const CONFIG_FILE_RE = /\.(?:tf|tofu)$/;
const OVERRIDE_FILE_RE = /(?:^|_)override\.(?:tf|tofu)$/;
const VARIABLE_FILE_RE = /\.tfvars(?:\.json)?$/;

export function isConfigFile(path: string): boolean {
  return CONFIG_FILE_RE.test(path);
}

export function isTerraformFile(path: string): boolean {
  return isConfigFile(path) || VARIABLE_FILE_RE.test(path);
}

/** Returns whether Terraform loads a variable file without a `-var-file` option. */
export function isAutomaticVariableFile(path: string): boolean {
  return AUTOMATIC_VARIABLE_FILE_RE.test(basename(path));
}

/** Compares paths in the order that Terraform loads them, so that later files win. */
export function compareLoadOrder(left: string, right: string): number {
  return (
    getLoadPriority(left) - getLoadPriority(right) ||
    (left < right ? -1 : Number(left > right))
  );
}

function getLoadPriority(path: string) {
  const name = basename(path);
  if (name === "terraform.tfvars") return -2;
  if (name === "terraform.tfvars.json") return -1;
  return Number(OVERRIDE_FILE_RE.test(name));
}
