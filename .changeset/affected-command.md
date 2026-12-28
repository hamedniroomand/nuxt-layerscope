---
'nuxt-layerscope': minor
---

Add `layerscope affected` and the MCP tool `affected`: they list the layers that a change touches, also through auto-imports, so CI can run only the tests of these layers. It takes `--changed`, `--since`, `--staged` or files.
