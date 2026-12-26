---
"terraform-variables-resolution": minor
---

Rewrites how values are resolved, so that hints appear instantly and are correct in large projects.

The whole workspace is indexed once and kept in memory. Files nested at any depth are found, and hints update while you type, even in other files that use the edited value.

Values now follow the way Terraform works:

- Values are passed through nested modules, from every place that calls a module. Values that belong to different callers or variable files are never mixed.
- Strings with `${...}`, conditions, operators, object keys, list indexes and common functions like `merge` are evaluated.
- Every `.tfvars` file is matched to its root module, in the order that Terraform loads them.
- Values marked as `sensitive` are never shown.
- Module outputs only have a hint when their value is written in the code.

The hint shows the values themselves instead of `multiple values` or `complex object`. The popover links to the line where each value is written, and <kbd>Cmd</kbd>/<kbd>Ctrl</kbd> + click on a hint jumps there.
