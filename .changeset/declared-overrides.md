---
'nuxt-layerscope': minor
---

Add the `overrides` and `overridable` keys for a layer, to declare the overrides that are intended. The `shadowed-*` rules do not report them, and a use of an overridden name counts for the replaced layer, so it gives no false `layer-boundary` or `layer-cycle` finding. `drift` lists a new entry of either key as a looser config.
