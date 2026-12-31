# terraform-variables-resolution

## 0.2.2

### Patch Changes

- [#21](https://github.com/trueberryless/terraform-variables-resolution/pull/21) [`1f2886a`](https://github.com/trueberryless/terraform-variables-resolution/commit/1f2886a07b4607e6c60ad6ed1e73611a9a9c6680) Thanks [@trueberryless](https://github.com/trueberryless)! - Fixes hints for `false && …` and `true || …` expressions, which show their result even if the other side is only known when Terraform runs.

## 0.2.1

### Patch Changes

- [#16](https://github.com/trueberryless/terraform-variables-resolution/pull/16) [`3c510e6`](https://github.com/trueberryless/terraform-variables-resolution/commit/3c510e69596208708e205e42390dcb3960bd04d6) Thanks [@trueberryless](https://github.com/trueberryless)! - Shows in the status bar how many files are indexed while the workspace loads.

- [#16](https://github.com/trueberryless/terraform-variables-resolution/pull/16) [`3c510e6`](https://github.com/trueberryless/terraform-variables-resolution/commit/3c510e69596208708e205e42390dcb3960bd04d6) Thanks [@trueberryless](https://github.com/trueberryless)! - Fixes missing hints after an editor reports a change of a directory, which made the language server forget all files in it. Files that are open in the editor also keep their hints when their directory is deleted.

## 0.2.0

### Minor Changes

- [#15](https://github.com/trueberryless/terraform-variables-resolution/pull/15) [`5a54d7e`](https://github.com/trueberryless/terraform-variables-resolution/commit/5a54d7e42a1f25ae64e9f92bb2c4ad5a2e67695e) Thanks [@trueberryless](https://github.com/trueberryless)! - Adds support for OpenTofu's `.tofu` files, and gives `.tfvars` files the `terraform-vars` language, like the official Terraform extension does.

- [#15](https://github.com/trueberryless/terraform-variables-resolution/pull/15) [`5a54d7e`](https://github.com/trueberryless/terraform-variables-resolution/commit/5a54d7e42a1f25ae64e9f92bb2c4ad5a2e67695e) Thanks [@trueberryless](https://github.com/trueberryless)! - Rewrites how values are resolved, so that hints appear instantly and are correct in large projects.
  
  The whole workspace is indexed once and kept in memory. Files nested at any depth are found, and hints update while you type, even in other files that use the edited value.
  
  Values now follow the way Terraform works:
  
  - Values are passed through nested modules, from every place that calls a module. Values that belong to different callers or variable files are never mixed.
  - Strings with `${...}`, conditions, operators, object keys, list indexes and common functions like `merge` are evaluated.
  - Every `.tfvars` file is matched to its root module, in the order that Terraform loads them.
  - Values marked as `sensitive` are never shown.
  - Module outputs only have a hint when their value is written in the code.
  
  The hint shows the values themselves instead of `multiple values` or `complex object`. The popover links to the line where each value is written, and <kbd>Cmd</kbd>/<kbd>Ctrl</kbd> + click on a hint jumps there.

### Patch Changes

- [#13](https://github.com/trueberryless/terraform-variables-resolution/pull/13) [`ed906c5`](https://github.com/trueberryless/terraform-variables-resolution/commit/ed906c55cb323740d56526118af8b1e493c27835) Thanks [@trueberryless-bot](https://github.com/trueberryless-bot)! - Removes the confusing `Context` line from the inlay hint popover of single values and complex objects.

## 0.1.3

### Patch Changes

- [`0034810`](https://github.com/trueberryless/terraform-variables-resolution/commit/0034810078685e274ca321e5166034ee8e59c79a) Thanks [@trueberryless](https://github.com/trueberryless)! - Add link to blog post

## 0.1.2

### Patch Changes

- [`a513d8b`](https://github.com/trueberryless/terraform-variables-resolution/commit/a513d8b8c9367b0a07186c5e990bda46178bde07) - Remove copy to clipboard message because this does not work for inlays

## 0.1.1

### Patch Changes

- [`ae418f3`](https://github.com/trueberryless/terraform-variables-resolution/commit/ae418f3e08286c93410e08927756802260bba99d) - Add more meta-information to the extension

## 0.1.0

### Minor Changes

- [`8b6d0eb`](https://github.com/trueberryless/terraform-variables-resolution/commit/8b6d0eb51b21891deb01824f7b7625d953bfb6cd) - Initial release
