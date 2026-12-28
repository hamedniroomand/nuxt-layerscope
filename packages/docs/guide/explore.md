---
description: Trace one symbol with why, draw the Nuxt layer graph, and find unused code with the layerscope CLI.
---

# Explore dependencies

`layerscope check` tells you what is wrong. Four more commands help you understand the codebase
before you change it: `symbols` finds what exists, `why` traces one symbol, `graph` draws the whole
picture, and `unused` finds what nothing depends on.

## Find what exists with `symbols`

Before you write a composable or a component, look for one. With layers, it can be in another
folder, and no import statement leads you to it:

```bash
npx layerscope symbols --search cart --from admin
```

```text
  useCart      auto-import  shop  not-allowed  2 uses  layers/shop/app/composables/useCart.ts
  CartSummary  component    shop  not-allowed  1 use   layers/shop/app/components/CartSummary.vue

2 symbols match. "admin" may use none of them.
```

`--from` takes a layer or a file, and says for each symbol whether it may use it. A symbol that it
may not use is still listed: it exists, so move it to a shared layer or ask before you change
`allow`. Do not write a copy. `--allowed` leaves these out. Without `--search`, every symbol of the
layers is listed. See [`layerscope symbols`](../reference/cli#layerscope-symbols).

## Trace a symbol with `why`

When a finding surprises you, or before you move a composable to another layer, ask where it is
used:

```bash
npx layerscope why useCart
```

```text
useCart → layers/web/app/composables/useCart.ts (web)
  layers/admin/app/components/AdminPanel.vue:2:14   admin → web   ✖ not allowed
  layers/web/app/components/CartSummary.vue:3:14    web → web     ✔ same layer
```

`why` accepts:

- **auto-imports**, such as `useCart`, `formatPrice` or `defineEventHandler`,
- **components**, where `BaseButton`, `base-button` and `LazyBaseButton` name the same one,
- **import specifiers**, exactly as written: `#layers/web/app/composables/useCart`,
  `~/utils/format`, a relative path or `@acme/ui-layer/app/composables/useAcme`.

Each use gets a status:

| Status           | Meaning                                                  |
| ---------------- | -------------------------------------------------------- |
| `✔ same layer`   | Used inside the layer that owns it.                      |
| `✔ external`     | Resolves to a package or virtual module, not to a layer. |
| `✔ unrestricted` | The using layer has no `allow` list.                     |
| `✔ allowed`      | The using layer lists the target layer in `allow`.       |
| `✖ not allowed`  | A boundary violation. `layerscope check` reports it.     |

If a name resolves to more than one file, each target is listed on its own. The cause can be
different contexts, for example a `useDb` server util and an app composable with the same name, or a
component with a `.client` file and a `.server` file.

## Draw the graph

```bash
npx layerscope graph > layers.mmd
```

The default output is a [Mermaid](https://mermaid.js.org) flowchart of your layers. Paste it into
a pull request description or a Markdown doc and GitHub renders it:

```mermaid
flowchart LR
  n0["root"]
  n1["web"]
  n2["shared"]
  n3["auth"]
  n4["admin"]
  n4 --> n3
  n4 -- 3 --> n2
  n4 -- 4 --> n1
  n3 -- 2 --> n2
  n1 -- 3 --> n2
  n0 --> n4
  n0 --> n1
  linkStyle 2 stroke:#d73a49,stroke-width:2px
```

An arrow means "depends on", a number is how many references it carries, and red arrows break
your rules. Packages are left out.

For a file-level view, grouped by layer, and for Graphviz:

```bash
npx layerscope graph --by file --format dot | dot -Tsvg > files.svg
npx layerscope graph --format json > graph.json
```

## Find unused code

```bash
npx layerscope unused
```

```text
web
  CartBadge      layers/web/app/components/CartBadge.vue        component
admin
  useAdminStats  layers/admin/app/composables/useAdminStats.ts  auto-import (app)
  exportCsv      layers/admin/app/utils/exportCsv.ts            auto-import (app)

3 unused symbols in 2 layers

Not counted as uses: test files.
```

`unused` lists components, composables, utils and server utils that are registered by one of your
layers and referenced nowhere. A few rules keep it honest:

- An explicit import of a file counts as using everything the file exports.
- Uses in `nuxt.config.*`, in the Nuxt `modules/` dir, in files of extra auto-import and component
  dirs (`imports.dirs`), and in the project files that counted files import, count too.
- A `typeof x` in a type, such as `ReturnType<typeof useCart>`, counts too. With
  `typeImports: 'ignore'`, `unused` also counts `import type`.
- `unused` does not list the symbols of a layer outside the project root that is not installed as a
  package, for example a workspace package, or a layer that Nuxt downloads from git into a cache dir
  outside `node_modules` (`~/.cache/c12`), because another app can use them. Uses in these layers
  still count. A second line of the report names these layers. When any layer is not listed, an
  empty list says "No unused symbol found in the listed layers."
- If any file renders a component chosen at runtime (`<component :is>` bound to a value,
  `<NuxtIsland :name>`, and `resolveComponent(x)` or `resolveDynamicComponent(x)` with a value that
  is not a fixed string), unused components are marked **possibly used at runtime**, because
  layerscope cannot see which one is picked.
- `<NuxtIsland name="X">` counts as a use of the island component `X`.
- A global component (in `components/global/`, with a `.global` suffix, or in a dir registered as
  global) is marked "possibly used at runtime" when it is listed as unused: Vue can render it by a
  name that is chosen at runtime. When the project uses Nuxt Content, every component is marked,
  because a content file can use any component by its name.
- With `--source types`, `unused` does not list island components (in `components/islands/` or with
  an `.island.vue` suffix), because the .d.ts files do not have them. With `--source types`, a
  component in a dir that a module or config registers as global is not marked, because the .d.ts
  files do not have the global setting. Nuxt Content is found only when a `modules` list names it as
  the string `'@nuxt/content'`.

`unused` cannot see all uses. It can miss uses in these places:

- test files (`*.test.*`, `*.spec.*`, `__tests__/`), files outside the layer source dirs that are
  not in an extra auto-import or component dir and that no counted file imports, and files that
  match [`ignore`](../reference/config#ignore);
- files in layers installed under `node_modules`, also a layer that Nuxt downloads from git into
  `node_modules/.c12`. These layers are dependencies, and their unused code is not yours to delete.
  They can use a component or auto-import that your project defines, and `unused` does not read
  them;
- files that layerscope could not read in full: a parse error, a template that layerscope does not
  read (a `lang` other than HTML, a `src` attribute, or an expression that does not parse), an
  `import()` or `require()` with a path that is not a fixed string, or an `import.meta.glob()`;
- types written as `import('...')`;
- `.d.ts` files, for example global type augmentations;
- a `typeof x` in a `.vue` `generic` attribute, in a template expression, or in a JSDoc comment;
- runtime plugins and apps that extend this one.

The report has one line that names the uses that `unused` does not count: test files, `ignore` and
package layers, when they apply. When a layer is outside the project root and is not installed as a
package, a second line names it. When the project uses Nuxt Content, one more line says that every
component is marked "possibly used at runtime". The report lists the files that could not be read
before these lines. The report does not name the other places in this list. Layerscope cannot see
them. Treat the list as a starting point for review, not a delete list.

`why` shows only the uses that `check` reads. A use that only `unused` counts, for example in
`nuxt.config.ts`, does not show in `why`.

## Options

All four commands take `--config`, `--prepare`, `--source` and `--verbose`, like `check`.

| Command   | Formats                            | Exit code                                  |
| --------- | ---------------------------------- | ------------------------------------------ |
| `symbols` | `text` (default), `json`           | `0`, also without a match                  |
| `why`     | `text` (default), `json`           | `0` when the symbol is used, `2` otherwise |
| `graph`   | `mermaid` (default), `dot`, `json` | `0`                                        |
| `unused`  | `text` (default), `json`           | `0`                                        |

See the [CLI reference](../reference/cli) for every option.
