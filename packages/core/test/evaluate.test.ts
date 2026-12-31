import { describe, expect, test } from "vitest";

import { getLabel } from "./utils";

const VARIABLES = `
variable "env" { default = "dev" }
variable "sizes" { default = { dev = "t3.micro", prod = "t3.large" } }
variable "zones" { default = ["a", "b"] }
`;

describe("evaluate", () => {
  test.each([
    ['"eu-west-1"', '"eu-west-1"'],
    ["42", "42"],
    ["1.5", "1.5"],
    ["-3", "-3"],
    ["true", "true"],
    ["null", "null"],
    ["[]", "[]"],
    ['["a", 1, true,]', '["a", 1, true]'],
    ['{ a = 1, "b-c" = 2, "d e": 3 }', '{ a = 1, b-c = 2, "d e" = 3 }'],
    ["{\n  a = 1 # first\n  b = [\n    2,\n  ]\n}", "{ a = 1, b = [2] }"],
    ['"tab\\t \\"quoted\\" \\u00e9"', '"tab\\t \\"quoted\\" é"'],
    ['"a # b // c /* d"', '"a # b // c /* d"'],
    ['"$${literal} %%{literal}"', '"${literal} %{literal}"'],
    ["1 /* comment */ + 1 # comment", "2"],
  ])("evaluates the literal %s", (expression, label) => {
    expect(getLabel(expression)).toBe(`→ ${label}`);
  });

  test.each([
    ['"app-${var.env}"', '"app-dev"'],
    ['"${var.zones}"', '["a", "b"]'],
    ['"${"${var.env}"}-x"', '"dev-x"'],
    ["<<EOT\nline ${var.env}\nEOT", '"line dev\\n"'],
    ["<<-EOT\n    a\n      b\n    EOT", '"a\\n  b\\n"'],
  ])("evaluates the template %s", (expression, label) => {
    expect(getLabel(expression, VARIABLES)).toBe(`→ ${label}`);
  });

  test.each([
    ["1 + 2 * 3", "7"],
    ["(1 + 2) * 3", "9"],
    ["10 - 2 - 3", "5"],
    ["7 % 4 == 3 && !false", "true"],
    ['var.env == "prod" ? 3 : 1', "1"],
    ['var.env != "prod" ? "x" : null', '"x"'],
    ["var.sizes[var.env]", '"t3.micro"'],
    ['var.sizes["prod"]', '"t3.large"'],
    ["var.zones[1]", '"b"'],
    ["{ a = { b = [1, 2] } }.a.b[1]", "2"],
    ["false && aws_vpc.main.enable_dns_support", "false"],
    ["aws_vpc.main.enable_dns_support && false", "false"],
    ["true || aws_vpc.main.enable_dns_support", "true"],
    ["aws_vpc.main.enable_dns_support || true", "true"],
  ])("evaluates the operation %s", (expression, label) => {
    expect(getLabel(expression, VARIABLES)).toBe(`→ ${label}`);
  });

  test.each([
    ["merge({ a = 1, b = 1 }, { b = 2 })", "{ a = 1, b = 2 }"],
    ['join("-", ["a", "b"])', '"a-b"'],
    ['lookup(var.sizes, "stage", "none")', '"none"'],
    ['format("%s-%d%%", "a", 5)', '"a-5%"'],
    ["concat([1], [2, 3])", "[1, 2, 3]"],
    ['coalesce(null, "", "x")', '"x"'],
    ['upper("a")', '"A"'],
    ["length(var.zones)", "2"],
    ['toset(["a", "a"])', '["a"]'],
  ])("calls the function %s", (expression, label) => {
    expect(getLabel(expression, VARIABLES)).toBe(`→ ${label}`);
  });

  test.each([
    ["aws_vpc.main.id", "aws_vpc.main.id"],
    ['"${var.env}-${random_id.x.hex}"', '"dev-${random_id.x.hex}"'],
    ["[var.env, aws_vpc.main.id]", '["dev", aws_vpc.main.id]'],
    ["uuid()", "uuid()"],
    ["true && aws_vpc.main.id", "true && aws_vpc.main.id"],
    ["aws_vpc.main.id || false", "aws_vpc.main.id || false"],
    ["false && [aws_vpc.main.id]", "false && [aws_vpc.main.id]"],
    [
      "[for zone in var.zones : upper(zone)]",
      "[for zone in var.zones : upper(zone)]",
    ],
    ["1 / 0", "1 / 0"],
    ['format("%05d", 1)', 'format("%05d", 1)'],
  ])("keeps the unknown parts of %s", (expression, label) => {
    expect(getLabel(expression, VARIABLES)).toBe(`→ ${label}`);
  });

  test("shortens long values", () => {
    expect(getLabel(`"${"x".repeat(100)}"`)).toBe(`→ "${"x".repeat(46)}…`);
  });
});
