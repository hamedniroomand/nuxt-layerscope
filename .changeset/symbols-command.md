---
'nuxt-layerscope': minor
---

Add `layerscope symbols` and the MCP tool `symbols`: they find the components and auto-imports of your layers, and with `--from` say which ones a layer or a file may use. The MCP tool `can_use` now also answers for layouts and named middleware, gives up to 3 similar names for an unknown name, and refuses a `from` that is no layer and no file.
