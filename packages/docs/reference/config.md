# Config

layerscope reads `layerscope.config.ts` from the project root. `.mts`, `.js` and `.mjs` work too.
Another path can be given with [`--config`](./cli#layerscope-check), relative to the root. Without
a config file every layer is unrestricted.

```ts [layerscope.config.ts]
import { defineConfig } from 'nuxt-layerscope';

export default defineConfig({
  layers: {
    shared: { allow: [] },
    auth: { allow: ['shared'] },
    shop: { allow: ['shared', 'auth'] },
    admin: { allow: ['shared', 'auth'] },
    ui: { path: 'node_modules/@acme/ui-layer', allow: [] },
  },
  rules: {
    'layer-boundary': 'error',
    'unresolved-reference': 'warn',
    'shadowed-component': 'warn',
  },
  ignore: ['**/*.stories.ts'],
  globals: ['$analytics', 'VueDatePicker'],
  typeImports: 'check',
});
```

`defineConfig` only adds types. The file is loaded with [jiti](https://github.com/unjs/jiti), so
TypeScript works without a build step, and `nuxt-layerscope` resolves even when layerscope runs
through `npx`.

## In `nuxt.config`

The same options can live in `nuxt.config` instead, under the module's `layerscope` key:

```ts [nuxt.config.ts]
export default defineNuxtConfig({
  modules: ['nuxt-layerscope'],
  layerscope: {
    layers: {
      shared: { allow: [] },
      shop: { allow: ['shared'] },
    },
    rules: { 'shadowed-component': 'error' },
    globals: ['VDropdown'],
  },
});
```

The module records them in the registry on `nuxi prepare`, `dev` and `build`, so the CLI, the ESLint
plugin and the DevTools tab read them without loading Nuxt, and values computed from environment
variables are resolved as Nuxt resolved them. After changing them, run `nuxi prepare` again (or
restart `nuxi dev`); until then layerscope prints a note that `nuxt.config` is newer than the
registry. Setting `layers`, `rules`, `ignore`, `globals` or `typeImports` both there and in
`layerscope.config.ts` is an error; `buildDir` and `baseline` only work in the file.

## `layers`

- Type: `Record<string, { allow?: (string | { layer: string; only: string[] })[]; expose?: string[]; overrides?: string[]; overridable?: string[]; path?: string; source?: string }>`

Keys are [layer names](../guide/layers#layer-names). Every key and every name in an `allow` list
must be a layer of the project, otherwise layerscope exits with `2` and lists the known names.

### `allow`

The layers this layer may depend on.

- Dependencies inside a layer are always allowed.
- Dependencies on packages that are not layers (anything outside every layer) are always allowed.
- A layer without `allow`, or missing from `layers`, is **unrestricted**.
- `allow: []` means the layer may only use itself and packages.

`allow` is not transitive: if `shop` allows `auth` and `auth` allows `shared`, `shop` may still not
use `shared` unless it lists it.

An entry can also be an object that allows only part of a layer:

```ts [layerscope.config.ts]
layers: {
  admin: { allow: ['shared', { layer: 'web', only: ['useCart', 'CartSummary'] }] },
}
```

Here `admin` may use `useCart` and `<CartSummary>` from `web`. Any other use of `web` from `admin`
is a [`layer-boundary`](./rules#layer-boundary) finding that names the entry. `only` takes
[names and globs](#names-and-globs). A scoped entry is a real dependency, so
[`layer-cycle`](./rules#layer-cycle) and the graph count it. Each layer can have one entry in the
list when that entry has `only`; the same layer twice as plain names is fine.

### Root and `shared/`

`root` is the project itself, and it is a layer name. You can put `root` in an `allow` list like
any other layer.

- By default `root` is not restricted: root code may use any layer. A `root` entry with `allow`
  restricts it like any other layer.
- A layer with no `allow` key may use every layer, root too.
- `allow: []` blocks `root` too. To let the layer use the project's code, list `'root'`.
- Files in the `shared/` folder of root belong to `root`. Nothing else owns them.
- A preset does not restrict `root`, unless `root` is in the preset base. Then `root` is the lowest
  base layer, so it may use no other layer. A `root` entry with `allow` replaces that, as for any
  other layer. Put `root` in the preset base to let the layers use it, as shown below. A user `allow`
  replaces the list that a preset gives, so if you write `allow` for a layer, list the base layers
  too, for example `allow: ['core', 'root']`.

The hint and the note show in a full check, not in a check of changed files. In a full check, the
note gives the full text once for each layer, and each finding has a short message. DevTools shows
the full text on each finding.

Under a preset with `root` in its base, root code that uses a feature layer is reported. The fix is
to move the feature code that root uses into root, or to remove the use.

The usual shape has shared code in root and features in `layers/*`. Each feature may use root, and
no feature may use another feature, and root may not use a feature. Put `root` in the base of the
preset:

```ts [layerscope.config.ts]
export default defineConfig({
  preset: { name: 'features', base: ['root'] },
});
```

Without a preset, give each feature layer its own list:

```ts [layerscope.config.ts]
layers: {
  website: { allow: ['root'] },
  admin: { allow: ['root'] },
}
```

When a layer's `allow` does not name `root`, for example `allow: []` or `allow: ['shared']`, and
that layer uses root, `check` reports the `layer-boundary` findings with a hint that names `root`.
When the preset gave the layer its `allow`, the hint changes the preset instead. `features` adds `root` to
its base. `layered` holds one base layer, so with a base the hint suggests `features` with `root` and
that layer as its base, which keeps what `layered` allowed and adds `root`. `stacked` takes no base, so
its hint gives the layer an `allow` list: the list the preset gave, with `root` added. That list replaces
the preset list for the layer.

### `expose`

The public API of this layer. Layers that may use it can use only what `expose` lists:

```ts [layerscope.config.ts]
layers: {
  web: { allow: ['shared'], expose: ['useCart', 'CartSummary'] },
  admin: { allow: ['shared', 'web'] },
}
```

Here `admin` may use `useCart` and `<CartSummary>`. A use of `useCartStorage` from `web` is a
[`layer-internal`](./rules#layer-internal) finding. Without `expose`, all of a layer is public, as
before, and uses inside the layer are never findings. `expose: []` makes nothing public.

`expose` and `allow` both apply: a use must be reachable through `allow` of the using layer
(`only` narrows it) and public through `expose` of the used layer. An `only` entry cannot reach a
symbol that the layer keeps internal: the layer that owns the code decides what is public.

### `overrides` and `overridable`

An override can be the design: a brand layer replaces the header of the base layer. These keys say
so, and the [`shadowed-*` rules](./rules#shadowed-component) do not report it.

- `overrides`: what this layer replaces on purpose. The layer that does it says it, as with `allow`.
- `overridable`: what other layers may replace in this layer. The layer that owns the code decides,
  as with `expose`.

```ts [layerscope.config.ts]
layers: {
  base: { overridable: ['AppHeader', 'app/layouts/**'] }, // others may replace these
  brand: { allow: ['base'], overrides: ['AppHeader', 'AppFooter'] }, // brand replaces these
}
```

Both keys apply to all the `shadowed-*` rules. The owner has the last word:

| `overridable` of the replaced layer | `overrides` of the winner lists it | Result                                                             |
| ----------------------------------- | ---------------------------------- | ------------------------------------------------------------------ |
| not set                             | no                                 | reported                                                           |
| not set                             | yes                                | accepted                                                           |
| lists it                            | yes or no                          | accepted                                                           |
| set, does not list it               | yes or no                          | reported, with `layer "base" does not let other layers replace it` |

`overridable: []` means that nothing may be replaced. Both keys take
[names and globs](#names-and-globs). A glob matches the path of the file in the layer that has the
key. Pages and server routes have no name, so they need a glob, such as
`app/pages/cart/index.vue` or `server/api/hello.get.ts`. `root` can have both keys. The keys say
nothing about a winner that no layer owns, such as a library.

**A use of an accepted override counts for the replaced layer.** Say that `root` replaces
`BaseButton` of `shared`, and `shop` may use `shared` only. Then `<BaseButton>` in `shop` counts as
a use of `shared`: it is no [`layer-boundary`](./rules#layer-boundary) finding and it adds no
[cycle](./rules#layer-cycle). `check`, `graph`, `why`, `fix`, `unused`, DevTools, the MCP server and
the ESLint plugin all see it this way. It works for components, auto-imports, and the layouts and
route middleware that code names. It also works for the server routes and pages that code uses by
URL, in [`layer-server-route`](./rules#layer-server-route) and
[`layer-page`](./rules#layer-page): the ESLint plugin does not run these two rules. When a URL can
reach several files, each one must lead to the same layer, else the use stays on the winners.

- When more than one layer has a replaced file, the use goes to the layer with the highest priority
  that the using layer may use. A layer that has a replaced file itself uses its own.
- When the using layer may use none of them, the use goes to the winner, as without the keys.
- The layer of the winner always uses the winner.
- An import of a file by its path is a use of that file. It does not change.

For `unused`, such a use counts for both files.

An `overrides` entry that replaces nothing gives a note in a full check, for example after the base
layer renamed its file. It is a note, not a finding, so it does not fail the run.

The keys need the registry of the [Nuxt module](../guide/nuxt-module), as the rules do. Without it
they do nothing.

### Names and globs

Entries of `expose`, `only`, `overrides` and `overridable` are names or globs.

- A **name** is an identifier. It matches an auto-import or a Nitro server util by name, and a
  component by its PascalCase name, without a `Lazy` prefix: `CartSummary` also covers
  `<LazyCartSummary>` and `<cart-summary>`. For an explicit import it matches each name that the
  statement imports (`import { useCart } from '...'`). For a default or a namespace import it
  matches the file name without its extension, as Nuxt names a composable. It also matches a
  layout or a route middleware by its name, such as `shop` in `definePageMeta({ layout: 'shop' })`.
  A name must start with a letter, `_` or `$`. For a name such as the middleware `2fa`, use a glob
  of its file, such as `app/middleware/2fa.ts`.
- A **glob** is anything else, such as `app/composables/cart/**`. It matches the path of the file
  in the layer, relative to the layer root, with forward slashes. `*` and `?` stay inside one
  folder, `**` crosses folders, and every other character is literal. A file outside the layer
  root has a path that starts with `../`, for example `../api/utils/**` for `serverDir: '../api'`.

### `path`

The layer's root, relative to the project root. It does two things:

- **Names a Nuxt layer.** The layer at that root gets the key as its name, which helps with layers
  from npm or git and with two layers that share a folder name.
- **Declares layers without Nuxt.** When `@nuxt/kit` cannot be loaded (dependencies not installed)
  and the Nuxt module wrote no registry, the layers are taken from `path` entries. The project root
  is added as `root`. Nuxt's defaults are assumed: `app/` as `srcDir` when it exists, `server/`
  and `shared/`.

### `source`

The `extends` source of a remote layer, exactly as written in `nuxt.config`, such as
`'github:acme/console'`. The layer c12 cloned from it gets the key as its name. The match ignores
the ref, so `github:acme/console#v2` names the same layer. A layer sets either `path` or `source`.

## `preset`

- Type: `'layered' | 'stacked' | 'features' | { name, base? }`

Fills `allow` for every layer that does not set it. `root` is left unrestricted, unless it is in the
base of the preset (see [Root and `shared/`](#root-and-shared)), and a layer's own
`allow` always wins over the preset. A preset does not touch `expose` or `rules`, so they work
together. To turn on a rule, set it in [`rules`](#rules).

| Preset     | Shape                                                                                     | Fits                                         |
| ---------- | ----------------------------------------------------------------------------------------- | -------------------------------------------- |
| `layered`  | `shared` uses nothing; every other layer may use only `shared`, never each other          | Independent feature layers on a common base  |
| `stacked`  | Each layer may use only the layers below it in Nuxt's priority order, as `extends` stacks | Layers that build on each other, base to app |
| `features` | A core and a UI kit that build up; every other layer may use them, and never each other   | Feature layers on a core and a design system |

```ts [layerscope.config.ts]
export default defineConfig({
  preset: 'layered',
  layers: { admin: { allow: ['auth'] } }, // one exception
});
```

### Base layers

`layered` and `features` build on base layers. A base layer may use only the base layers below it.

- **`layered`** has one base layer, `shared`. Without a layer of that name, layers may use nothing.
- **`features`** has up to two. The first is the first layer that exists of `core`, `base`,
  `shared` and `common`, in this order. The second is the first that exists of `ui` and
  `design-system`, and it may use the first. A name that does not exist is skipped.

Use the object form to name the base layers yourself. `base` lists them, lowest first, and every
name must be a layer. `root` may be a base layer. It is always the lowest one, so `base: ['ui', 'root']`
works the same as `base: ['root', 'ui']`. A name may appear once. For `layered` it holds exactly
one name. For `features`, `base: []` means no base layers. `stacked` takes no `base`.

```ts [layerscope.config.ts]
export default defineConfig({
  preset: { name: 'features', base: ['tokens', 'kit'] }, // `kit` may use `tokens`
});
```

The [`layers` tool of the MCP server](../guide/coding-tools) and `layerscope init` show the base
layers that a preset picked, so you do not need to guess what the default chose. `init` also
suggests the strictest preset that allows every dependency that exists today.

## `rules`

- Type: `Record<string, 'off' | 'warn' | 'error'>`

| Rule                                                     | Default |
| -------------------------------------------------------- | ------- |
| [`layer-boundary`](./rules#layer-boundary)               | `error` |
| [`layer-cycle`](./rules#layer-cycle)                     | `off`   |
| [`layer-internal`](./rules#layer-internal)               | `error` |
| [`layer-server-route`](./rules#layer-server-route)       | `warn`  |
| [`layer-page`](./rules#layer-page)                       | `off`   |
| [`unresolved-reference`](./rules#unresolved-reference)   | `warn`  |
| [`shadowed-component`](./rules#shadowed-component)       | `warn`  |
| [`shadowed-layout`](./rules#shadowed-layout)             | `warn`  |
| [`shadowed-middleware`](./rules#shadowed-middleware)     | `warn`  |
| [`shadowed-page`](./rules#shadowed-page)                 | `warn`  |
| [`shadowed-server-route`](./rules#shadowed-server-route) | `warn`  |
| [`shadowed-auto-import`](./rules#shadowed-auto-import)   | `warn`  |

`error` findings fail the check (exit `1`), `warn` findings are reported only, `off` disables
the rule. An unknown rule name is a config error.

## `ignore`

- Type: `string[]`

Globs of files not to check, relative to each scanned directory (a layer's `srcDir`, `serverDir` and
shared dir). `check`, `fix` and `why` always ignore these: `node_modules`, `.nuxt`, `.output`,
`dist`, `.config`, type declarations, `nuxt.config.*` (also in `.config/`), test files (`*.test.*`,
`*.spec.*`, `__tests__`), `layerscope.config.*` in the layer root, and the Nuxt `modules` and
`public` dirs of each layer (`dir.modules` and `dir.public`). When the CLI runs without `@nuxt/kit`,
layerscope uses the default `modules/` and `public/` dirs in the layer root. Other dirs named
`modules`, for example `app/modules/` in Nuxt 4 and `server/modules/`, are checked.

These files are skipped as described above. `layerscope unused` still reads `nuxt.config.*` and the
`modules` dir, so that their uses count. Files that match `ignore` stay skipped in every command.
For a file outside the scanned directories, the patterns are matched from the layer root.

```ts
ignore: ['**/*.stories.ts', 'playground/**'],
```

Ignored files are not scanned, but symbols they define are still resolved.

## `globals`

- Type: `string[]`

Identifiers and component names that exist at runtime without Nuxt knowing about them, so they
are never reported as unresolved: properties from `nuxtApp.provide`, globals set by a script, or
components registered by a plugin.

JavaScript, browser and Node.js globals, Vue's SFC macros (`defineProps`, `defineModel`, …) and
`RouterLink` / `RouterView` are known already.

## `typeImports`

- Type: `'check' | 'ignore'`
- Default: `'check'`

Sets how layerscope treats an import that only has types. A type-only import is removed at build
time, so it adds no code from the other layer to the bundle.

- `'check'`: a type-only import is a dependency, like any other import.
- `'ignore'`: a type-only import makes no dependency. No rule reports it: not
  [`layer-boundary`](./rules#layer-boundary), not [`layer-internal`](./rules#layer-internal) and
  not [`layer-cycle`](./rules#layer-cycle). It is not in the graph, and it does not count in the
  edges of a suggestion.

```ts
typeImports: 'ignore',
```

These imports are type-only:

| Form                                   | Type-only |
| -------------------------------------- | --------- |
| `import type { A } from '...'`         | yes       |
| `import type A from '...'`             | yes       |
| `import { type A, type B } from '...'` | yes       |
| `export type { A } from '...'`         | yes       |
| `export { type A } from '...'`         | yes       |
| `export type * from '...'`             | yes       |
| `import type x = require('...')`       | yes       |
| `import { a, type B } from '...'`      | no        |
| `import A, { type B } from '...'`      | no        |
| `import '...'`, `import {} from '...'` | no        |

An import with both kinds of name is a value import. With `'ignore'`, only the value names are in
the dependency, so [`expose`](#layers) and `only` lists check `a` and not `B`. `import A, { type B }`
has the name `A`. A re-export with both kinds works in the same way.

An import with a `type` keyword on every name is type-only, also when you write it with braces:
`import { type A } from '...'`. With TypeScript `verbatimModuleSyntax`, this form stays in the
output as `import '...'`, which loads the module. layerscope still ignores it. Write
`import type { A } from '...'` if you want it to count as an import without a side effect.

Other things to know:

- A path that does not exist is still reported by
  [`unresolved-reference`](./rules#unresolved-reference), also for a type-only import.
- Types in a `.vue` file come from the same imports, for example `defineProps<Props>()` with an
  imported `Props`. The `<script>` and `<script setup>` blocks follow the same rule.
- `import('...').Type` and `typeof import('...')` are never counted, with either value.
- [`layerscope unused`](./cli#layerscope-unused) counts a type-only import and a `typeof x` in a
  type as a use, with either value.
- Change this value and layerscope reads the files again. `check --watch`, the DevTools tab and
  `layerscope mcp` do this when the config file changes.

## `buildDir`

- Type: `string`
- Default: `'.nuxt'`

Nuxt's build directory, relative to the project root. Set it when `nuxt.config` sets `buildDir`.

## `baseline`

- Type: `string`
- Default: `'layerscope-baseline.json'`

The [baseline](../guide/baseline) file, relative to the project root. `check`, `drift`, `fix`,
`mcp`, `check --watch`, the DevTools tab and the GitHub Action read it, and
`check --update-baseline` and the DevTools tab write it. Both make the folder of the file when it
does not exist. The `--baseline` option and the `baseline` input of the action override it. An
absolute path is used as it is. A path can be outside the root, but `drift` and the action need it
in the git repository. A value that is not a non-empty string is a config error (exit code `2`).
`init --baseline` writes the file that the `baseline` key of the config names. It also makes the
folder. Without the key, it writes `layerscope-baseline.json`.
