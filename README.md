# 👀 Terraform Variables Resolution

See the value of every Terraform variable, local and module output right next to it, no matter which file it is written in.

```hcl
resource "aws_instance" "web" {
  instance_type = var.instance_type → "t3.micro" | "t3.large"
  subnet_id     = var.subnet_id → aws_subnet.main.id
  tags          = local.tags → { env = "dev", team = "core" }
}
```

A hint lists every value that a reference can have. Hover it to see where each value is written, or <kbd>Cmd</kbd>/<kbd>Ctrl</kbd> + click it to jump there.

## Editors

- **VS Code**: install [Terraform Variables Resolution](https://marketplace.visualstudio.com/items?itemName=trueberryless.terraform-variables-resolution) from the marketplace.
- **Zed**: see the [Zed extension](packages/zed).
- **Other editors**: use the [language server](packages/language-server) with any LSP client that supports inlay hints.

## Where values come from

All `.tf`, `.tofu`, `.tfvars` and `.tfvars.json` files in your workspace are read, except for those in hidden directories and `node_modules`.

- **Modules** get the values of every `module` block that calls them with a local `source`, through any number of levels.
- **Root modules** get the values of `terraform.tfvars` and `*.auto.tfvars`. Every other `.tfvars` file counts as one way to run the module, so `dev.tfvars` and `prod.tfvars` give you two values. Variable files belong to the closest directory above them that contains Terraform code. If there is none, they belong to the root modules next to them that declare one of their variables.
- **Default values** are used when nothing else sets a variable.

Whatever is only known when Terraform runs, such as resource attributes, stays in the hint as code. Outputs of modules have no hint in that case. Values of variables that are marked as `sensitive` are never shown.

`.tf.json` files and modules from a registry are not read. If a module is used more than 500 times, only 500 of its usages are evaluated.

## Try it out

The [`examples`](examples) directory has a small Terraform project, a small OpenTofu project and a generator for a project with thousands of files.

## Performance

A file's hints usually take a few milliseconds, even in projects with thousands of files. Indexing a project with 16,000 files takes about a second, and an edit in it takes about 10 milliseconds to reach all other files. Run `pnpm bench` to measure it on your machine.

## Development

| Package                                        | Description                                            |
| ---------------------------------------------- | ------------------------------------------------------ |
| [`packages/core`](packages/core)               | Parses, indexes and evaluates Terraform files          |
| [`packages/vscode`](packages/vscode)           | VS Code extension, which runs the core directly        |
| [`packages/language-server`](packages/language-server) | Language server around the core, published to npm |
| [`packages/zed`](packages/zed)                 | Zed extension, which installs the language server      |

```bash
pnpm install
pnpm test      # unit tests
pnpm test:e2e  # tests in a real VS Code
pnpm build
```

Press <kbd>F5</kbd> in VS Code to try the extension.

The story behind this project is on [my blog](https://blog.trueberryless.org/blog/terraform-variables-resolution/).

## License

Licensed under the [MIT License](LICENSE), Copyright © [trueberryless](https://felixs.dev).
