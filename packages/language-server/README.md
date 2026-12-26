# terraform-variables-language-server

A language server that shows the values of Terraform variables, locals and module outputs as inlay hints. It is made to run next to [`terraform-ls`](https://github.com/hashicorp/terraform-ls) or [`tofu-ls`](https://github.com/opentofu/tofu-ls) and does nothing else.

```bash
npm install --global terraform-variables-language-server
```

Let your editor start `terraform-variables-language-server` for Terraform files and variable files. It talks over standard input and output, and has no options.

[How values are found](https://github.com/trueberryless/terraform-variables-resolution#where-values-come-from) is explained in the repository.
