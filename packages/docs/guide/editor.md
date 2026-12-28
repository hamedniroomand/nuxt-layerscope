---
description: Get Nuxt layer boundary findings in ESLint and oxlint while you type, from the same analysis as layerscope check.
---

# Editor feedback

`nuxt-layerscope/eslint` reports layer boundary findings while you type, from the same analysis as
`layerscope check`. It works in ESLint and in oxlint.

It reads `.nuxt/layerscope/registry.json`, so the [Nuxt module](./nuxt-module) must be installed.
The linter never starts Nuxt; after adding components or auto-imports, keep `nuxi dev` running or
run `nuxi prepare` so the registry is current. The plugin reloads it when it changes.

## ESLint

```js [eslint.config.js]
import layerscope from 'nuxt-layerscope/eslint';
import vueParser from 'vue-eslint-parser';

export default [
  { files: ['**/*.vue'], languageOptions: { parser: vueParser } },
  layerscope.configs.recommended,
];
```

With `@nuxt/eslint`, add `layerscope.configs.recommended` to the configs you pass to
`withNuxt()`.

| Rule                               | Recommended | Reports                                                                      |
| ---------------------------------- | ----------- | ---------------------------------------------------------------------------- |
| `layerscope/layer-boundary`        | `error`     | [`layer-boundary`](../reference/rules) findings                              |
| `layerscope/layer-internal`        | `error`     | [`layer-internal`](../reference/rules#layer-internal) findings               |
| `layerscope/unresolved-reference`  | `warn`      | [`unresolved-reference`](../reference/rules) findings                        |
| `layerscope/shadowed-component`    | `warn`      | [`shadowed-component`](../reference/rules#shadowed-component) findings       |
| `layerscope/shadowed-layout`       | `warn`      | [`shadowed-layout`](../reference/rules#shadowed-layout) findings             |
| `layerscope/shadowed-middleware`   | `warn`      | [`shadowed-middleware`](../reference/rules#shadowed-middleware) findings     |
| `layerscope/shadowed-page`         | `warn`      | [`shadowed-page`](../reference/rules#shadowed-page) findings                 |
| `layerscope/shadowed-server-route` | `warn`      | [`shadowed-server-route`](../reference/rules#shadowed-server-route) findings |
| `layerscope/shadowed-auto-import`  | `warn`      | [`shadowed-auto-import`](../reference/rules#shadowed-auto-import) findings   |

Severities come from the ESLint config; the `rules` section of `layerscope.config.ts` does not
apply here. Layers, `allow` lists, `ignore`, `globals` and `typeImports` do.

### Overridden files

A `shadowed-*` finding is on a whole file: the one that Nuxt does not use, because a file of
another layer overrides it. The rule reports it at the start of that file, with the message of
`layerscope check`. The file that Nuxt uses has no finding.

- The findings come from the registry, not from the text in the editor. After you add or rename a
  file, new findings show when the registry is written again. When the file that Nuxt uses is gone,
  the finding goes away the next time that ESLint checks the other file.
- As in `check`, `ignore` does not apply to these rules.
- ESLint ignores `node_modules` by default, so it shows no finding on a file of a layer that is
  installed there. `check` reports it.
- Without the registry, for example with only the `.d.ts` files, these rules report nothing.
  `layerscope/layer-boundary` says once per file that the registry is missing.
- When an override is intended, declare it with
  [`overrides` or `overridable`](../reference/config#overrides-and-overridable). Then `check` and
  the linter do not report it.
- A baseline does not apply in the linter.

### Caching

`eslint --cache` keys a cached result on the file and the ESLint config, but layerscope's findings
also depend on the registry and the layer config. `layerscope.configs.recommended` therefore carries
a digest of both, computed when `eslint.config.js` loads, so changing either makes ESLint discard
its cached results.

- Run `nuxi prepare` before linting, or keep `nuxi dev` running, so the registry is current:
  `"lint": "nuxi prepare && eslint . --cache"`.
- The digest looks for the project from the directory ESLint runs in. With a `root` option, or with
  the rules set up by hand instead of `configs.recommended`, delete the cache after changing layers
  or config.
- A cached file is not re-linted when only the files it imports change on disk, for example one is
  moved and the registry stays the same. Lint without `--cache` in CI.

### Finding the project

By default the project is the nearest directory above the linted file that contains
`.nuxt/layerscope/registry.json`. Pass `root` when that is not right, for example for a layer
package that lives outside the app in a monorepo, or a custom `buildDir`:

```js
{
  rules: {
    'layerscope/layer-boundary': ['error', { root: 'apps/shop' }],
  },
}
```

`root` is relative to the directory ESLint runs in.

## oxlint

oxlint loads the same plugin as a JS plugin:

```json [.oxlintrc.json]
{
  "jsPlugins": [{ "name": "layerscope", "specifier": "nuxt-layerscope/eslint" }],
  "rules": {
    "layerscope/layer-boundary": "error",
    "layerscope/unresolved-reference": "warn",
    "layerscope/shadowed-component": "warn"
  }
}
```

Add the other `shadowed-*` rules in the same way.

oxlint hands plugins only the `<script>` of a `.vue` file. layerscope reads the saved file to see
the template too; findings in the template are reported at the start of the script, with the
template line in the message. oxlint does not run JS plugins on a `.vue` file without a
`<script>`, so it shows no finding on such a file, also no `shadowed-*` finding.

## Files outside the layer root

A layer can keep its `srcDir`, `serverDir` or shared dir outside its root, for example
`serverDir: '../api'` in a monorepo. The plugin checks the files in these dirs. It looks for
`.nuxt/layerscope/registry.json` above the linted file, so for these files it finds none, and says
so. Set the `root` option to the Nuxt project dir. The linter resolves it from the directory that
you run the linter in, not from the config file.

ESLint 10 looks for the config file above the linted file, and it does not lint a file outside the
directory of its config file. So `eslint ../api` in the Nuxt project dir fails when `api` has no
config file. When `api` has a config file, that run uses it, and `root` is resolved from the dir
where you run, so it can point to the wrong dir. Run the linter in `api`. oxlint refuses a path with
`..`.

The examples are for a run in `api`, so `root` is relative to `api`.

```js [api/eslint.config.js]
import layerscope from 'nuxt-layerscope/eslint';
import tseslint from 'typescript-eslint';

const root = '../app';

export default [
  { files: ['**/*.ts'], languageOptions: { parser: tseslint.parser } },
  layerscope.configs.recommended,
  {
    rules: {
      'layerscope/layer-boundary': ['error', { root }],
      'layerscope/layer-internal': ['error', { root }],
      'layerscope/unresolved-reference': ['warn', { root }],
      'layerscope/shadowed-component': ['warn', { root }],
      'layerscope/shadowed-layout': ['warn', { root }],
      'layerscope/shadowed-middleware': ['warn', { root }],
      'layerscope/shadowed-page': ['warn', { root }],
      'layerscope/shadowed-server-route': ['warn', { root }],
      'layerscope/shadowed-auto-import': ['warn', { root }],
    },
  },
];
```

oxlint has no `configs.recommended`, so list the same rules:

```json [api/.oxlintrc.json]
{
  "jsPlugins": [{ "name": "layerscope", "specifier": "nuxt-layerscope/eslint" }],
  "rules": {
    "layerscope/layer-boundary": ["error", { "root": "../app" }],
    "layerscope/layer-internal": ["error", { "root": "../app" }],
    "layerscope/unresolved-reference": ["warn", { "root": "../app" }],
    "layerscope/shadowed-component": ["warn", { "root": "../app" }],
    "layerscope/shadowed-layout": ["warn", { "root": "../app" }],
    "layerscope/shadowed-middleware": ["warn", { "root": "../app" }],
    "layerscope/shadowed-page": ["warn", { "root": "../app" }],
    "layerscope/shadowed-server-route": ["warn", { "root": "../app" }],
    "layerscope/shadowed-auto-import": ["warn", { "root": "../app" }]
  }
}
```

Then run `eslint .` or `oxlint .` in `api`. Delete the ESLint cache after you change layers or
config, as with any `root` option.

## Watch mode

`layerscope check --watch` runs a full check, then checks again each time you save a file. It is
the lightest way to get feedback in a terminal while you write code:

```bash
layerscope check --watch
```

```text
12:03:41  214 files  +1 new  -0 fixed  18 ms  watching, Ctrl+C to exit
```

- When the reader of its output pipe closes, the watch stops the next time it writes to stdout.
- A change to one file analyzes that file again. Adding or deleting a file analyzes all files
  again, because it can change what an import resolves to. A change to a config file or to the
  generated files in `.nuxt` also gives a full run. When you change `buildDir`, restart
  `check --watch`.
- It does not run `nuxi prepare` for you. After you add or delete a component or an auto-import
  file, run `nuxi prepare`. If a new file is missing from the generated files, or the generated
  files name a file that is gone, each run stops with an error that names that file. The watch
  reads the registry again when it changes. The option `--prepare` runs `nuxi prepare` once, at
  the start. When `nuxi dev` runs, the error can show for a short time after you add or delete a
  component or an auto-import file. The layerscope module then writes the registry again, and the
  next run is clean. With the registry, a new file that Nuxt ignores, such as
  `composables/useCart.spec.ts`, does not cause the error. Without the registry, this holds for
  component files in the default `components/` dirs. Nitro auto-imports such a file from its
  dirs, such as `server/utils` and `shared/utils`. Under `nuxi dev`, the module does not write the
  registry again for that file. Then each run stops until the module writes the registry again for
  another change, or until you run `nuxi prepare`. If the error stays, run `nuxi prepare`.
- A change to `layerscope.config.*` applies on the next run, in every config format. A local file
  that the config imports is not read again: change the config file as well (for example, add a
  comment), or start the watch again.
- layerscope reads the `exports` and `main` of the `package.json` of each layer only once. A change
  to them applies only after you stop the watch and start it again. A change to the `name` also
  applies when a config file or a generated file in `.nuxt` changes. The MCP server, the ESLint
  plugin and `nuxi dev` (for the DevTools tab) have the same limit.
- Layers in `node_modules` are not watched. A `srcDir`, `serverDir` or shared dir outside the
  layer root is watched. When a run finds such a dir, the watch starts to watch it and runs the
  check again. If the file watcher reports an error, for example for a dir that it cannot read,
  layerscope prints a warning and the watch goes on.
- It never exits with `1`: findings are shown, not counted. Ctrl+C exits with `0`. A run that
  fails, such as a config error, is printed and the watch goes on.
- On a terminal each run clears the screen, and a save that changes nothing only updates the
  status line. Without a terminal, a separator line starts each run. With `--format json`,
  `sarif` or `gitlab`, each run writes one complete document to stdout and the status line goes
  to stderr.

## Unsaved changes

In ESLint the plugin lints the text in the editor, so a new cross-layer call is reported before the
file is saved. The symbol table itself (which composables and components exist) comes from the
registry and only changes when Nuxt regenerates it.
