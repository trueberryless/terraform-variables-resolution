---
"terraform-variables-language-server": patch
"terraform-variables-resolution": patch
---

Fixes hints for `false && …` and `true || …` expressions, which show their result even if the other side is only known when Terraform runs.
