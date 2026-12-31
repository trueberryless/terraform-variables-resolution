# terraform-variables-language-server

## 0.1.2

### Patch Changes

- [#21](https://github.com/trueberryless/terraform-variables-resolution/pull/21) [`1f2886a`](https://github.com/trueberryless/terraform-variables-resolution/commit/1f2886a07b4607e6c60ad6ed1e73611a9a9c6680) Thanks [@trueberryless](https://github.com/trueberryless)! - Fixes hints for `false && …` and `true || …` expressions, which show their result even if the other side is only known when Terraform runs.

## 0.1.1

### Patch Changes

- [#16](https://github.com/trueberryless/terraform-variables-resolution/pull/16) [`3c510e6`](https://github.com/trueberryless/terraform-variables-resolution/commit/3c510e69596208708e205e42390dcb3960bd04d6) Thanks [@trueberryless](https://github.com/trueberryless)! - Fixes the path of the `terraform-variables-language-server` command, which npm had to correct when publishing.

- [#16](https://github.com/trueberryless/terraform-variables-resolution/pull/16) [`3c510e6`](https://github.com/trueberryless/terraform-variables-resolution/commit/3c510e69596208708e205e42390dcb3960bd04d6) Thanks [@trueberryless](https://github.com/trueberryless)! - Shows in the status bar how many files are indexed while the workspace loads.

- [#16](https://github.com/trueberryless/terraform-variables-resolution/pull/16) [`3c510e6`](https://github.com/trueberryless/terraform-variables-resolution/commit/3c510e69596208708e205e42390dcb3960bd04d6) Thanks [@trueberryless](https://github.com/trueberryless)! - Fixes missing hints after an editor reports a change of a directory, which made the language server forget all files in it. Files that are open in the editor also keep their hints when their directory is deleted.

## 0.1.0

### Minor Changes

- [#15](https://github.com/trueberryless/terraform-variables-resolution/pull/15) [`5a54d7e`](https://github.com/trueberryless/terraform-variables-resolution/commit/5a54d7e42a1f25ae64e9f92bb2c4ad5a2e67695e) Thanks [@trueberryless](https://github.com/trueberryless)! - Adds a language server that shows the values of Terraform variables, locals and module outputs as inlay hints. It is used by the Zed extension and works with every editor that supports the Language Server Protocol.
