# Registry file

The [Nuxt module](../guide/nuxt-module) writes `.nuxt/layerscope/registry.json`. It is
regenerated on every `nuxi prepare`, `dev` and `build` and should not be committed (`.nuxt` is
usually ignored already). The file is documented so other tools can read it; the `Registry`
type is exported from `nuxt-layerscope/api`.

```json
{
  "version": 1,
  "generator": { "name": "nuxt-layerscope", "version": "0.1.0", "nuxt": "4.5.2" },
  "layers": [
    {
      "name": "root",
      "root": "/repo",
      "srcDir": "/repo/app",
      "serverDir": "/repo/server",
      "sharedDir": "/repo/shared",
      "modulesDir": "/repo/modules",
      "publicDir": "/repo/public",
      "defaultComponents": true
    }
  ],
  "components": [
    {
      "name": "BaseCard",
      "file": "/repo/layers/theme/app/components/BaseCard.vue",
      "mode": "all",
      "island": false,
      "global": false,
      "priority": 3
    }
  ],
  "shadowedComponents": [
    {
      "name": "BaseCard",
      "file": "/repo/node_modules/@acme/ui-layer/app/components/BaseCard.vue",
      "mode": "all",
      "island": false,
      "global": false,
      "priority": 1,
      "shadowedBy": "/repo/layers/theme/app/components/BaseCard.vue"
    }
  ],
  "shadowedLayouts": [
    {
      "name": "default",
      "file": "/repo/layers/base/app/layouts/default.vue",
      "shadowedBy": "/repo/app/layouts/default.vue"
    }
  ],
  "shadowedMiddleware": [],
  "shadowedPages": [
    {
      "name": "shop/[id]",
      "file": "/repo/layers/base/app/pages/shop/[id].vue",
      "shadowedBy": "/repo/app/pages/shop/[id].vue",
      "routes": ["/shop/:id()"]
    }
  ],
  "shadowedImports": [
    {
      "name": "useTheme",
      "file": "/repo/layers/base/app/composables/useTheme.ts",
      "shadowedBy": "/repo/app/composables/useTheme.ts"
    }
  ],
  "shadowedServerRoutes": [
    {
      "name": "GET /api/hello",
      "file": "/repo/layers/base/server/api/hello.get.ts",
      "shadowedBy": "/repo/server/api/hello.get.ts"
    }
  ],
  "shadowedServerImports": [],
  "serverRoutes": [
    {
      "route": "/api/orders/:id",
      "method": "GET",
      "file": "/repo/layers/admin/server/api/orders/[id].get.ts"
    },
    { "route": "/__nuxt_island/**" }
  ],
  "pages": [{ "path": "/admin", "file": "/repo/layers/admin/app/pages/admin.vue" }],
  "componentDirs": [
    {
      "path": "/repo/layers/theme/app/components",
      "pattern": "**/*.{vue,ts}",
      "ignore": [
        "**/*{M,.m,-m}ixin.{js,ts,jsx,tsx}",
        "**/*.{d.ts,d.mts,d.cts,d.vue.ts,d.vue.mts,d.vue.cts}"
      ],
      "files": ["/repo/layers/theme/app/components/BaseCard.vue"]
    }
  ],
  "importDirs": [
    {
      "dir": "/repo/layers/web/app/composables",
      "globs": [
        "/repo/layers/web/app/composables",
        "/repo/layers/web/app/composables/*.{mts,cts,ts,tsx,mjs,cjs,js,jsx}"
      ],
      "scanner": "nuxt",
      "files": ["/repo/layers/web/app/composables/useCart.ts"]
    }
  ],
  "nuxtIgnore": {
    "rootDir": "/repo",
    "roots": ["/repo/", "/repo/layers/web/"],
    "patterns": ["**/*.spec.ts", "**/*.test.ts", "**/-*.*", ".nuxt"],
    "options": null
  },
  "nuxtContent": false,
  "imports": {
    "app": [
      { "name": "useCart", "from": "/repo/layers/web/app/composables/useCart.ts" },
      { "name": "useMouse", "from": "@vueuse/core" }
    ],
    "server": [{ "name": "defineEventHandler", "from": "/repo/node_modules/h3/dist/index.mjs" }],
    "shared": [{ "name": "useRuntimeConfig", "from": "nuxt" }]
  },
  "layouts": [{ "name": "default", "file": "/repo/app/layouts/default.vue" }],
  "middleware": [{ "name": "auth", "file": "/repo/layers/web/app/middleware/auth.ts" }]
}
```

| Field                   | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`               | Schema version. A CLI that does not know it falls back to the `.d.ts` files with a note.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `generator`             | The `nuxt-layerscope` and Nuxt versions that wrote the file.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `layers`                | Nuxt's layers, highest priority first, with real paths. Each layer also has `modulesDir` and `publicDir`. A file without them, without `importDirs`, without `nuxtIgnore`, without `nuxtContent`, without `shadowedLayouts`, without `shadowedMiddleware`, without `shadowedPages`, without `shadowedImports`, without `shadowedServerRoutes`, without `shadowedServerImports`, without `layouts`, without `middleware` or without `global` on a component, is stale: layerscope does not use it, except its `config`. A file is also stale when `shadowedLayouts`, `shadowedMiddleware`, `shadowedPages`, `shadowedImports`, `shadowedServerRoutes`, `shadowedServerImports`, `layouts`, `middleware` or one of their entries has the wrong type. Run `nuxi prepare` to write it again.                                                                       |
| `components`            | Components Nuxt registered, without the `Lazy` prefix. `file` is absolute, or a module specifier. `global` is `true` when Nuxt registers the component with `app.component()`, so Vue can render it by a name chosen at runtime. `unused` marks it "possibly used at runtime".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `shadowedComponents`    | Components that lost to a higher-priority one of the same name and a compatible mode (`all`, `client`, `server`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `shadowedLayouts`       | Layouts that lost to a layout with the same name and the same path in the layouts dir of another layer. `name` is the name that Nuxt gives the layout, and `shadowedBy` is the file that Nuxt uses.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `shadowedMiddleware`    | Route middleware that lost to a middleware with the same name and the same path in the middleware dir of another layer, in the same form.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `shadowedPages`         | Pages that lost to a page with the same path in the pages dir of another layer. `name` is the path of the file in the pages dir, without the extension. `routes` are the full paths of the routes that Nuxt makes from the file in `shadowedBy`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `shadowedImports`       | Auto-imports of the app that lost to an auto-import with the same name. `name` is the name of the auto-import, `file` is the file that Nuxt does not use, and `shadowedBy` is the file, the package or the import path that Nuxt uses.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `shadowedServerRoutes`  | Server route files that lost to a file with the same path in the server dir of another layer. `name` is the route, with the method and the env when the name of the file has them (`GET /api/hello`). `file` is the file that Nitro does not use, and `shadowedBy` is the file that Nitro uses.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `shadowedServerImports` | Auto-imports of Nitro from a file in a server dir that lost to an auto-import with the same name, in the form of `shadowedImports`. `shadowedBy` is the file, the package or the import path that Nitro uses.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `serverRoutes`          | The server routes that Nitro uses, for [`layer-server-route`](./rules#layer-server-route). `route` is the route as Nitro has it, and `method` is missing when the route answers each method. `file` is the route file that the scan of Nitro found. It is missing for a route of the `handlers` option or of a module. Optional: older releases wrote none.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `pages`                 | The full paths of the pages of the app, with nested routes and aliases, for [`layer-page`](./rules#layer-page). `file` is the page file, and is missing for a route with no file. Optional: older releases wrote none.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `componentDirs`         | Every dir Nuxt scanned for components, with the glob it used and the files it matched.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `importDirs`            | Every dir that Nuxt or Nitro scans for auto-imports (`composables/`, `utils/`, `shared/utils`, `shared/types`, `server/utils`, `types/` in `srcDir` on Nuxt 4.6 and later, and the `imports.dirs` of each layer), with the globs of the scan and the files that they matched. Each entry has `scanner`: `nuxt` for the scan of the app, `nitro` for the scan of Nitro. On Nuxt 5, Nuxt makes the server scan, so its dirs have `nuxt`. The files are listed before the ignore rules of Nuxt apply. In a dir of the `nuxt` scanner, the stale check skips a new file that the `nuxtIgnore` rules match. The auto-import scan of Nitro does not use these rules, so the check reports such a file in a dir of the `nitro` scanner. It is `null` when the module could not read the dirs (it prints the reason): the check is off, and `layerscope` shows a note. |
| `nuxtIgnore`            | The ignore rules of Nuxt when the module wrote the file: the patterns of `ignore`, `ignorePrefix` and the `.nuxtignore` file of the root project, the `ignoreOptions`, and the layer roots that Nuxt matches the paths from. The stale check uses them to skip the files that Nuxt does not scan.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `nuxtContent`           | `true` when the project installs Nuxt Content, also from a layer. `unused` then marks every component "possibly used at runtime".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `imports`               | Auto-imports per context: `name` as used in code, `from` as an absolute path once aliases are resolved, or a package.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `layouts`               | The layouts that Nuxt uses: `name` is the name of the layout, and `file` is the file that Nuxt uses for it. A use of a layout name in `definePageMeta()` or `setPageLayout()` is a dependency on this file.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `middleware`            | The named route middleware that Nuxt uses, in the same form. Global middleware is not in the list, because a page cannot use it by its name.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `config`                | Optional. The `layers`, `rules`, `ignore`, `globals` and `typeImports` set under `layerscope` in `nuxt.config`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

Paths are absolute to the machine that wrote the file, which is why it lives in the build dir.
