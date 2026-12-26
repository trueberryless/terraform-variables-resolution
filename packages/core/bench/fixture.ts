import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const ENVIRONMENTS = ["dev", "staging", "production"] as const;

/** Writes a Terraform repository with `serviceCount` services, each made of a root module and a local module. */
export function writeFixture(root: string, serviceCount: number): void {
  for (let index = 0; index < serviceCount; index++) {
    const service = `service-${index}`;
    writeModule(root, `modules/${service}`);
    writeRoot(root, service);
  }
}

function writeModule(root: string, directory: string) {
  write(root, `${directory}/variables.tf`, [
    ...["name", "region", "instance_type"].map(
      (name) => `variable "${name}" {\n  type = string\n}\n`
    ),
    'variable "tags" {\n  type    = map(string)\n  default = { managed_by = "terraform" }\n}\n',
  ]);
  write(root, `${directory}/main.tf`, [
    'locals {\n  prefix = "${var.name}-${var.region}"\n  tags   = merge(var.tags, { name = local.prefix })\n}\n',
    ...Array.from({ length: 20 }, (_, index) =>
      [
        `resource "aws_instance" "node_${index}" {`,
        "  instance_type = var.instance_type",
        "  availability_zone = var.region",
        `  name = "\${local.prefix}-${index}"`,
        "  tags = local.tags",
        "  lifecycle {",
        "    ignore_changes = [tags]",
        "  }",
        "}",
        "",
      ].join("\n")
    ),
  ]);
  write(root, `${directory}/outputs.tf`, [
    'output "prefix" {\n  value = local.prefix\n}\n',
  ]);
}

function writeRoot(root: string, service: string) {
  const directory = `services/${service}`;
  write(root, `${directory}/variables.tf`, [
    'variable "region" {\n  type = string\n}\n',
    'variable "instance_type" {\n  type    = string\n  default = "t3.micro"\n}\n',
  ]);
  write(root, `${directory}/main.tf`, [
    `module "app" {\n  source = "../../modules/${service}"\n  name = "${service}"\n  region = var.region\n  instance_type = var.instance_type\n}\n`,
    "locals {\n  app_prefix = module.app.prefix\n}\n",
  ]);
  for (const environment of ENVIRONMENTS) {
    write(root, `${directory}/environments/${environment}.tfvars`, [
      `region = "eu-${environment}-1"\n`,
    ]);
  }
}

function write(root: string, file: string, blocks: string[]) {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, blocks.join("\n"));
}
