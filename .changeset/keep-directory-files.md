---
"terraform-variables-language-server": patch
"terraform-variables-resolution": patch
---

Fixes missing hints after a directory changes, which happened in Zed when opening files of a git-ignored directory. Files that are open in the editor also keep their hints when their directory is deleted.
