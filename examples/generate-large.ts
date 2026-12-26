import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";

const DEFAULT_SERVICE_COUNT = 2000;
const ENVIRONMENTS = ["dev", "staging", "production"] as const;
const MONOLITH_RESOURCE_COUNT = 2000;
const RESOURCES_PER_SERVICE = 20;
const SERVICES_PER_TEAM = 20;

if (import.meta.main) {
  const { positionals } = parseArgs({ allowPositionals: true });
  const serviceCount = Number(positionals[0] ?? DEFAULT_SERVICE_COUNT);
  if (!Number.isInteger(serviceCount) || serviceCount < 1) {
    throw new Error("The number of services must be a positive integer.");
  }

  const root = join(import.meta.dirname, "large");
  rmSync(root, { force: true, recursive: true });
  const fileCount = writeLargeProject(root, serviceCount);
  // Zed shows no hints in files that the surrounding repository ignores.
  execFileSync("git", ["init", "--quiet", "--template=", root]);
  console.info(`Wrote ${fileCount} files to ${root}`);
}

/** Writes a project in which every service passes its values through its own module and two shared ones. */
export function writeLargeProject(root: string, serviceCount: number): number {
  const files: File[] = [
    ...createSharedModules(),
    { path: "monolith/main.tf", text: createMonolith() },
  ];
  for (let index = 0; index < serviceCount; index++) {
    files.push(...createService(index));
  }

  for (const { path, text } of files) {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  return files.length;
}

function createSharedModules(): File[] {
  return [
    {
      path: "modules/label/main.tf",
      text: `variable "name" {
  type = string
}

variable "team" {
  type = string
}

output "text" {
  value = "\${var.team}/\${var.name}"
}
`,
    },
    {
      path: "modules/service/main.tf",
      text: `variable "name" {
  type = string
}

variable "size" {
  type    = string
  default = "t3.micro"
}

variable "team" {
  type = string
}

module "label" {
  source = "../label"

  name = var.name
  team = var.team
}

resource "terraform_data" "service" {
  input = {
    label = module.label.text
    size  = var.size
  }
}

output "label" {
  value = module.label.text
}
`,
    },
  ];
}

function createService(index: number): File[] {
  const team = `team-${pad(Math.floor(index / SERVICES_PER_TEAM), 3)}`;
  const service = `service-${pad(index, 5)}`;
  const directory = `teams/${team}/${service}`;

  return [
    {
      path: `${directory}/main.tf`,
      text: `module "app" {
  source = "./modules/app"

  environment = var.environment
  name        = "${service}"
  region      = var.region
  size        = var.size
}

output "label" {
  value = module.app.label
}
`,
    },
    {
      path: `${directory}/variables.tf`,
      text: `variable "environment" {
  type = string
}

variable "region" {
  type    = string
  default = "eu-central-1"
}

variable "size" {
  type    = string
  default = "t3.micro"
}
`,
    },
    ...ENVIRONMENTS.map((environment) => ({
      path: `${directory}/environments/${environment}.tfvars`,
      text: createVariableFile(environment),
    })),
    {
      path: `${directory}/modules/app/main.tf`,
      text: createApp(team),
    },
    {
      path: `${directory}/modules/app/variables.tf`,
      text: ["environment", "name", "region", "size"]
        .map((name) => `variable "${name}" {\n  type = string\n}\n`)
        .join("\n"),
    },
    {
      path: `${directory}/modules/app/outputs.tf`,
      text: 'output "label" {\n  value = module.service.label\n}\n',
    },
  ];
}

function createVariableFile(environment: string) {
  const size =
    environment === "production" ? 'size        = "m7i.large"\n' : "";
  return `environment = "${environment}"\n${size}`;
}

function createApp(team: string) {
  const resources = Array.from(
    { length: RESOURCES_PER_SERVICE },
    (_, index) => `
resource "terraform_data" "part_${index}" {
  input = {
    name   = "\${local.name}-${index}"
    region = var.region
    size   = var.size
    tags   = local.tags
  }
}
`
  );
  return `locals {
  name = "\${var.name}-\${var.environment}"
  tags = merge({ team = "${team}" }, { name = local.name })
}

module "service" {
  source = "../../../../../modules/service"

  name = local.name
  size = var.size
  team = local.tags.team
}
${resources.join("")}`;
}

function createMonolith() {
  const blocks = Array.from(
    { length: MONOLITH_RESOURCE_COUNT },
    (_, index) => `
locals {
  name_${index} = "\${${index === 0 ? "var.prefix" : `local.prefix_${index - 1}`}}-${index}"
  prefix_${index} = var.prefix
}

resource "terraform_data" "part_${index}" {
  input = local.name_${index}
}
`
  );
  return `variable "prefix" {
  type    = string
  default = "monolith"
}
${blocks.join("")}`;
}

function pad(value: number, length: number) {
  return String(value).padStart(length, "0");
}

interface File {
  path: string;
  text: string;
}
