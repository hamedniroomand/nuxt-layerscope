---
'nuxt-layerscope': minor
---

Add the `layer-server-route` rule (default `warn`), which reports `$fetch` and `useFetch` calls to a server route of a layer that the file may not use. Add the `layer-page` rule (default `off`), which does the same for `navigateTo` and `<NuxtLink>`. Both need the Nuxt module.
