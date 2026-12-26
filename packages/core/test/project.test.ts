import { resolve } from "node:path";
import { describe, expect, test } from "vitest";

import { createProject, getHints, renderHints } from "./utils";

describe("references", () => {
  test("are found in code, strings and heredocs, but not in comments", () => {
    const files = {
      "main.tf": `variable "env" { default = "dev" }
resource "x" "y" {
  a = var.env # var.env
  b = "\${var.env}-\${upper(var.env)} var.env $\${var.env}"
  // var.env
  /* var.env */
  c = <<-EOT
    host-\${var.env}.example
  EOT
  d = other.var.env
}`,
    };
    expect(renderHints(files, "main.tf")).toMatchInlineSnapshot(`
      "variable "env" { default = "dev" }
      resource "x" "y" {
        a = var.env → "dev" # var.env
        b = "\${var.env → "dev"}-\${upper(var.env → "dev")} var.env $\${var.env}"
        // var.env
        /* var.env */
        c = <<-EOT
          host-\${var.env → "dev"}.example
        EOT
        d = other.var.env
      }"
    `);
  });

  test("include keys, and fall back to the collection when the key differs per resource", () => {
    const files = {
      "main.tf": `locals {
  sizes = { dev = 1 }
  zones = ["a", "b"]
}
resource "x" "y" {
  a = local.sizes.dev
  b = local.sizes["dev"]
  c = local.zones[count.index]
  d = local.zones[*].id
  e = local.sizes.missing
}`,
    };
    expect(renderHints(files, "main.tf")).toMatchInlineSnapshot(`
      "locals {
        sizes = { dev = 1 }
        zones = ["a", "b"]
      }
      resource "x" "y" {
        a = local.sizes.dev → 1
        b = local.sizes["dev"] → 1
        c = local.zones → ["a", "b"][count.index]
        d = local.zones → ["a", "b"][*].id
        e = local.sizes.missing
      }"
    `);
  });

  test("are limited to the requested range", () => {
    const text = "locals {\n  a = 1\n  b = local.a\n  c = local.a\n}";
    const project = createProject({ "main.tf": text });
    const hints = project.getHints(
      resolve("/project/main.tf"),
      text.indexOf("c ="),
      text.length
    );
    expect(hints.map((hint) => hint.position.line)).toEqual([3]);
  });
});

describe("variables", () => {
  const variable = 'variable "region" {}\n';
  const reference = 'output "o" {\n  value = var.region\n}';

  test("use the default value", () => {
    const files = {
      "main.tf": reference,
      "variables.tf": 'variable "region" {\n  default = "eu"\n}',
    };
    expect(getLabels(files, "main.tf")).toEqual(['→ "eu"']);
  });

  test("follow the precedence of automatically loaded variable files", () => {
    const files = {
      "a.auto.tfvars": 'region = "auto-a"',
      "b.auto.tfvars": 'region = "auto-b"',
      "main.tf": variable + reference,
      "terraform.tfvars": 'region = "tfvars"',
      "terraform.tfvars.json": '{ "region": "json" }',
    };
    expect(getLabels(files, "main.tf")).toEqual(['→ "auto-b"']);
  });

  test("list one value for each optional variable file", () => {
    const files = {
      "dev.tfvars": 'region = "eu-dev"',
      "envs/prod/x.tfvars.json":
        '{"other": {"region": 1}, "region": "eu-prod"}',
      "main.tf": variable + reference,
    };
    expect(getLabels(files, "main.tf")).toEqual(['→ "eu-dev" | "eu-prod"']);
  });

  test("combine only values that belong to the same variable file", () => {
    const files = {
      "dev.tfvars": 'env = "dev"\nregion = "eu"',
      "main.tf":
        'variable "env" {}\nvariable "region" {}\nlocals { name = "${var.env}-${var.region}" }\noutput "o" { value = local.name }',
      "prod.tfvars": 'env = "prod"\nregion = "us"',
    };
    expect(getLabels(files, "main.tf").at(-1)).toBe('→ "dev-eu" | "prod-us"');
  });

  test("are found in variable files next to the root module", () => {
    const files = {
      "config/dev.tfvars": 'region = "eu"',
      "infra/main.tf": variable + reference,
      "other/main.tf": 'output "o" { value = var.region }',
    };
    expect(getLabels(files, "infra/main.tf")).toEqual(['→ "eu"']);
    expect(getLabels(files, "other/main.tf")).toEqual([]);
  });

  test("hide sensitive values everywhere", () => {
    const files = {
      "main.tf": `variable "password" {
  sensitive = true
  default   = "hunter2"
}
locals { url = "db:\${var.password}" }
output "o" { value = [var.password, local.url] }`,
    };
    const hints = getHints(files, "main.tf");
    expect(hints).toHaveLength(3);
    expect(JSON.stringify(hints)).not.toContain("hunter2");
  });

  test("have no hint without a value", () => {
    expect(getLabels({ "main.tf": variable + reference }, "main.tf")).toEqual(
      []
    );
  });
});

describe("modules", () => {
  const network = {
    "modules/network/main.tf": `variable "name" {}
variable "size" { default = 1 }
module "subnet" {
  source = "../subnet"
  name   = "\${var.name}-subnet"
}
resource "x" "y" {
  name = var.name
  size = var.size
}`,
    "modules/subnet/main.tf":
      'variable "name" {}\noutput "id" { value = var.name }\noutput "arn" { value = aws_subnet.x.arn }',
  };

  test("pass values through nested calls from every caller", () => {
    const files = {
      ...network,
      "envs/dev/main.tf":
        'module "network" {\n  source = "../../modules/network"\n  name = "dev"\n}',
      "envs/prod/main.tf":
        'module "network" {\n  source = "../../modules/network"\n  name = "prod"\n  size = 3\n}',
    };
    expect(renderHints(files, "modules/network/main.tf"))
      .toMatchInlineSnapshot(`
      "variable "name" {}
      variable "size" { default = 1 }
      module "subnet" {
        source = "../subnet"
        name   = "\${var.name → "dev" | "prod"}-subnet"
      }
      resource "x" "y" {
        name = var.name → "dev" | "prod"
        size = var.size → 1 | 3
      }"
    `);
    expect(getLabels(files, "modules/subnet/main.tf")).toEqual([
      '→ "dev-subnet" | "prod-subnet"',
    ]);
  });

  test("resolve known outputs and leave out unknown ones", () => {
    const files = {
      ...network,
      "main.tf": `module "a" {
  source   = "./modules/subnet"
  for_each = toset(["x"])
  name     = "a"
}
output "id" { value = module.a["x"].id }
output "each" { value = module.a[each.key].id }
output "arn" { value = module.a["x"].arn }
output "missing" { value = module.b.id }`,
    };
    expect(getLabels(files, "main.tf")).toEqual(['→ "a"', '→ "a"']);
  });

  test("survive circular references", () => {
    const files = {
      "a/main.tf":
        'module "b" {\n source = "../b"\n x = module.b.x\n}\nlocals {\n  a = local.b\n  b = local.a\n}',
      "b/main.tf":
        'variable "x" {}\nmodule "a" { source = "../a" }\nmodule "self" {\n source = "./"\n x = module.self.x\n}\noutput "x" { value = var.x }',
    };
    expect(() => getHints(files, "a/main.tf")).not.toThrow();
    expect(() => getHints(files, "b/main.tf")).not.toThrow();
  });

  test("apply override files last", () => {
    const files = {
      "main.tf": 'locals { a = 1 }\noutput "o" { value = local.a }',
      "override.tf": "locals { a = 2 }",
      "z.tf": "locals { b = 1 }",
    };
    expect(getLabels(files, "main.tf")).toEqual(["→ 2"]);
  });
});

describe("incomplete files", () => {
  test.each([
    ["an empty value", "locals {\n  x =\n  a = 1\n}"],
    ["an open string", 'locals {\n  x = "abc\n  a = 1\n}'],
    ["an open interpolation", 'locals {\n  a = 1\n  x = "${var.\n}'],
    ["an open block", 'resource "x" "y" {\n  tags = {\n\nlocals {\n  a = 1\n}'],
    ["an open locals block", "locals {\n  a = 1\n  x = [\n"],
    ["an open heredoc", "locals {\n  a = 1\n  x = <<EOT\n}"],
    ["a stray bracket", ")\nlocals {\n  a = 1\n}"],
  ])("keep the other values with %s", (_, text) => {
    const files = {
      "broken.tf": text,
      "main.tf": 'output "o" {\n  value = local.a\n}',
    };
    expect(getLabels(files, "main.tf")).toEqual(["→ 1"]);
  });
});

describe("hints", () => {
  const files = {
    "a.tfvars": 'tags = {\n  team = "core"\n}',
    "b.tfvars": 'tags = {\n  team = "core"\n}',
    "main.tf":
      'variable "tags" {}\nlocals { team = var.tags.team }\noutput "o" { value = local.team }',
  };

  test("point to the place where the value is written", () => {
    const hint = getHints(files, "main.tf").at(-1);
    expect(hint?.target).toEqual({
      path: resolve("/project/a.tfvars"),
      position: { character: 9, line: 1 },
    });
  });

  test("merge equal values and link all of their origins", () => {
    const [hint] = getHints(files, "main.tf");
    expect(hint?.label).toBe('→ "core"');
    expect(hint?.tooltip).toMatchInlineSnapshot(`
      "\`\`\`terraform
      "core"
      \`\`\`
      [a.tfvars:2](file:///project/a.tfvars#L2) · [b.tfvars:2](file:///project/b.tfvars#L2)"
    `);
  });

  test("count the values that don't fit", () => {
    const manyFiles: Record<string, string> = {
      "main.tf": 'variable "x" {}\noutput "o" { value = var.x }',
    };
    for (let index = 0; index < 20; index++) {
      manyFiles[`${index}.tfvars`] = `x = "value-number-${index}"`;
    }
    expect(getLabels(manyFiles, "main.tf")).toEqual([
      '→ "value-number-0" | "value-number-1" | +18',
    ]);
  });
});

function getLabels(files: Record<string, string>, path: string) {
  return getHints(files, path).map((hint) => hint.label);
}
