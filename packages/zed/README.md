# Terraform Variables for Zed

See the value of every Terraform variable, local and module output right next to it. [How values are found](https://github.com/trueberryless/terraform-variables-resolution#where-values-come-from) is explained in the repository.

The extension needs the [Terraform](https://zed.dev/extensions/terraform) or [OpenTofu](https://zed.dev/extensions/opentofu) extension, which adds the languages. Zed hides inlay hints by default, so turn them on in your settings:

```json
{
  "inlay_hints": {
    "enabled": true
  }
}
```

Zed never asks for hints in files that are ignored by Git.

The [language server](../language-server) is installed from npm. If `terraform-variables-language-server` is on your `PATH`, that one is used instead.

## Development

Run `zed: install dev extension` and select this directory. To use the language server from this repository, run `pnpm build` and add it to your settings:

```json
{
  "lsp": {
    "terraform-variables": {
      "binary": {
        "path": "node",
        "arguments": ["/path/to/packages/language-server/dist/cli.mjs"]
      }
    }
  }
}
```

## Release

The version is set in `extension.toml` and `Cargo.toml`. Update both, then update the entry in [`zed-industries/extensions`](https://github.com/zed-industries/extensions). The language server is released separately, and Zed always installs its latest version.
