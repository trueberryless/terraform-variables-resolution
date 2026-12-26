---
"terraform-variables-language-server": patch
"terraform-variables-resolution": patch
---

Fixes missing hints after an editor reports a change of a directory, which made the language server forget all files in it. Files that are open in the editor also keep their hints when their directory is deleted.
