# CLI

The package installs a `layerscope` command. Without installing, run it as
`npx nuxt-layerscope`.

```bash
layerscope <command> [options]
```

| Command                                              | Description                                                                                |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [`init [root]`](#layerscope-init)                    | Write a starter config from today's dependencies                                           |
| [`drift [root]`](#layerscope-drift)                  | Say how many errors the code adds and fixes                                                |
| [`fix [root]`](#layerscope-fix)                      | Print or make the file moves that fix boundary findings (only moves, no other suggestions) |
| [`check [root]`](#layerscope-check)                  | Check layer boundaries, including auto-imports                                             |
| [`layers [root]`](#layerscope-layers)                | List the layers, highest priority first                                                    |
| [`symbols [root]`](#layerscope-symbols)              | Find the components and auto-imports of the layers                                         |
| [`affected [root] [...files]`](#layerscope-affected) | List the layers that a change touches                                                      |
| [`why <symbol> [root]`](#layerscope-why)             | List every use of a symbol and the layers it crosses                                       |
| [`graph [root]`](#layerscope-graph)                  | Print the dependency graph between layers or files                                         |
| [`unused [root]`](#layerscope-unused)                | List components and auto-imports nothing references                                        |
| [`mcp [root]`](#layerscope-mcp)                      | Start an MCP server for coding assistants                                                  |

`root` is the Nuxt project root and defaults to the current directory. `layerscope --help` and
`layerscope <command> --help` print the options.

For a root that starts with `-`, write `./-odd` or put `--` before it: `layerscope unused -- -odd`.
Each argument after `--` is a positional argument, also when it starts with `-`.

## `layerscope init`

```bash
layerscope init [root] [options]
```

Writes `layerscope.config.ts` with every layer and the smallest `allow` map under which the project
passes. It prints the layers, every allowed edge and a readiness report: how many references could
not be resolved, where they cluster, and how many parts of files layerscope could not read. Project
code is never changed. See [Getting started](../guide/getting-started#generate-a-starting-config).

When a [preset](./config#preset) allows every dependency that exists, `init` also names it. It can
suggest a preset with `root` as its base, for example `preset: { name: 'features', base: ['root'] }`,
for the usual shape: shared code in root, and feature layers that use only root. Root is restricted
under such a preset, so it fits only when root uses no other layer. When a plain preset
fits, `init` suggests it, because it is stricter.

| Option            | Default               | Description                                                                                                                                                                                                              |
| ----------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--config <file>` | `layerscope.config.*` | Where to write the config, relative to the root. By default, the existing config file, or `layerscope.config.ts` when there is none                                                                                      |
| `--baseline`      |                       | Also write a baseline with the findings still reported: the file that the `baseline` key of the config names, else `layerscope-baseline.json`                                                                            |
| `--force`         |                       | Replace the existing config file or baseline. The new config keeps the keys of the old one, and the `expose`, `overrides`, `overridable`, `path` and `source` of each layer. It writes a new `allow` list for each layer |
| `--dry-run`       |                       | Print the proposal and write nothing                                                                                                                                                                                     |

Also takes `--prepare`, `--source` and `--verbose`. Without `--force`, `init` exits `2` when a
config already exists, or a baseline with `--baseline`.

With `--force`, `init` writes a new `allow` list for each layer. It keeps the other keys of the old
config, such as `baseline`, `rules` and `ignore`. It keeps their values, not the comments or the
code that made them. A value that is not plain data, such as a function or a RegExp, stops
`init --force` with an error. Remove that key, then run init again. `init` keeps the `expose`,
`overrides`, `overridable`, `path` and `source` keys of each old layer that has them. `init` uses
these keys in its analysis. So it names the layers as `check` does. The baseline has the findings
that `expose` causes. When a layer in the old config has one of these keys and `init` cannot find
that layer, `init` stops and writes nothing. Remove or fix that entry, and run `init` again. An old
layer entry that has none of these keys, for example one that has only `allow`, is not kept. When
the old config does not load, `init` replaces it and prints a note.

With `--force`, `init` replaces the config file that exists, whatever its name. Without `--config`,
it does not write a second config.

`init` makes the folder of the config file and of the baseline file when it does not exist.
`init --baseline` writes the config first. If it then cannot write the baseline, it exits `2` and
the config is already written. Fix the cause, then run the same command again with `--force`,
because `init` does not replace a config without it.

`init` reads Nuxt's data from the build directory. It takes `buildDir` from the layerscope config if
there is one, then from `nuxt.config`, and uses `.nuxt` if neither sets it. When the build directory
is not `.nuxt`, the new config sets `buildDir`, so `check` reads the same place.

`init` also exits `2` when the `layerscope` key of `nuxt.config` sets options, and it names the keys.
It reads the data that Nuxt recorded in the build directory. After you move the keys to `layerscope.config.ts`
and remove the key, run `layerscope init --prepare --dry-run` and copy the layers and edges you
need. `init --force --prepare` keeps the keys that you moved, and the `expose`, `overrides`, `overridable`, `path` and `source`
of each layer. It writes a new `allow` list for each layer.

With `--source auto` (the default), `init` prints a note on stderr after the summary when it finds
no registry file in Nuxt's build directory (by default `.nuxt/layerscope/registry.json`). The module
is not installed or not enabled, or Nuxt did not run since it was added. In most projects both
sources give the same boundary findings, so the config that `init` wrote stays valid. If the
findings change after you install the module, run `layerscope init --dry-run` and compare. See
[Why use it](../guide/nuxt-module#why-use-it).

## `layerscope check`

```bash
layerscope check [root] [files...] [options]
```

| Option              | Default                                                   | Description                                                                                                                                                                                                                                                                              |
| ------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--format <format>` | `text`                                                    | [Output format](./output): `text`, `github`, `json`, `sarif` or `gitlab`                                                                                                                                                                                                                 |
| `--config <file>`   | `layerscope.config.*`                                     | Config file, relative to the root                                                                                                                                                                                                                                                        |
| `--prepare`         |                                                           | Run `nuxi prepare` before checking                                                                                                                                                                                                                                                       |
| `--source <source>` | `auto`                                                    | [Symbol source](#source): `auto`, `registry` or `types`                                                                                                                                                                                                                                  |
| `--baseline <file>` | `baseline` of the config, else `layerscope-baseline.json` | [Baseline](../guide/baseline) file, relative to the root. Overrides the [`baseline`](./config#baseline) key of the config                                                                                                                                                                |
| `--update-baseline` |                                                           | Write every current finding to the baseline file and exit `0`                                                                                                                                                                                                                            |
| `--strict-baseline` |                                                           | Fail when the baseline has fixed entries. With `--staged`, `--changed`, `--since` or file arguments, only the entries of the selected files count. With the `.d.ts` source, entries of the `shadowed-*` rules do not count. Not with `--watch` or `--update-baseline`.                   |
| `--watch`           |                                                           | Check again after each change, until Ctrl+C. See [Watch mode](../guide/editor#watch-mode)                                                                                                                                                                                                |
| `--staged`          |                                                           | Check only the files staged for commit. See [Git hooks](../guide/ci#git-hooks)                                                                                                                                                                                                           |
| `--changed`         |                                                           | Check only the files that changed since the default branch, and untracked files                                                                                                                                                                                                          |
| `--since <ref>`     |                                                           | Check only the files that changed since the merge base with a git ref (implies `--changed`)                                                                                                                                                                                              |
| `--summary <file>`  |                                                           | Write the count and the list of the findings to a file, relative to the current directory, as Markdown, up to 200 findings. Use it only with `--format github`. When there is no finding and no failing baseline entry, the file is empty. The GitHub Action uses it for the job summary |
| `--verbose`         |                                                           | Print where symbols were read from                                                                                                                                                                                                                                                       |

```bash
layerscope check                                  # current directory
layerscope check apps/shop --format github        # another root, GitHub annotations
layerscope check --prepare --source registry      # regenerate, and require the module
layerscope check --update-baseline                # accept the current findings
layerscope check --watch                          # check again after each save
layerscope check --staged                         # only what is staged for commit
layerscope check --since origin/main              # only what changed since a ref
layerscope check src/a.ts src/b.vue               # only these files
layerscope check --format github --summary out.md # also write the list of the findings
layerscope check apps/web apps/web/src/a.ts       # a root first, then files
```

The summary lists errors and warnings. It lists the fixed baseline entries only with
`--strict-baseline`, when they fail the check. `--summary` does not work with `--watch` or
`--update-baseline`. `--strict-baseline` does not work with `--watch` or `--update-baseline`.

### Checking some files

`--staged`, `--changed`, `--since` and file arguments select files. layerscope still loads the
whole project to resolve symbols, but it reads only the selected files, and reports only the
findings in them. That is much less work than a full check, which makes it fit for a pre-commit
hook.

- **Arguments.** A first argument that is a directory is the root, as before, and the rest are
  files. When no argument is a directory, all arguments are files and the root is the working
  directory; this is how `lint-staged` calls a command. Paths may be relative to the working
  directory or absolute.
- **Files outside the project root.** `--staged`, `--changed` and `--since` select only files
  inside the project root. A file in a `srcDir`, `serverDir` or shared dir outside the root is not
  selected by them: give its path as a file argument, or run `layerscope check`.
- **`--staged`** takes the files that are added, copied, modified or renamed in the index.
  **`--changed`** takes the files that differ from the merge base with the default branch
  (`origin/HEAD`, else `main`, else `master`) in the working tree, committed or not, and the
  untracked files. On the default branch itself it takes the uncommitted work and the commits that are not on `origin` yet, so it also fits a pre-push hook. Without a remote it takes only the uncommitted work. **`--since <ref>`**
  uses another ref: the files that differ from the merge base of `HEAD` and the ref, so work that
  landed on the ref after your branch left it is not checked. Without a merge base, the ref itself
  is used. Before the first commit, every file in the index is new. In a repository with several projects, `git` is asked from the project root,
  so only files of that project are selected.
- **A shallow checkout.** `--changed` needs the default branch in the clone. When no default
  branch has a merge base with `HEAD`, as in a CI checkout with `fetch-depth: 1`, the command exits
  `2` with a hint and does not guess. Fetch the base branch (`actions/checkout` with
  `fetch-depth: 0`), or pass `--since <ref>`.
- **Skipped files.** A selected file that is not a source file of a layer (outside the project, in
  no layer, ignored) is skipped, and a note on stderr counts them. When nothing is selected, `check`
  prints a short message and reads the config and the baseline. It exits `2` when it cannot read
  them. Otherwise it exits `0`. It does not check the project, and it does not need `.nuxt`. With
  `--format json`, `sarif` or `gitlab`, it prints a valid report with no findings. When the project
  cannot be read, the report also has a note that says why.
- **The baseline** applies. A fixed baseline entry is reported only for a selected file, because a
  check of some files cannot tell whether the entries of other files are fixed. A `layer-cycle` entry
  is never reported as fixed in such a run, because it is not tied to one file.
- **What it does not see.** A use of a symbol that changed, in a file that is not selected, is not
  found; a full `layerscope check` (in CI) covers it. A check of some files gives no fix
  suggestions either, because they need the dependencies of every file. With the
  [`layer-cycle`](./rules#layer-cycle) rule on, every file is scanned, because a cycle needs every
  dependency, and only the findings in the selected files are shown.
- **Exit codes** are those of a full check. `--staged`, `--changed`, `--since` and file arguments
  cannot be combined with each other, with `--update-baseline` or with `--watch`.

## `layerscope drift`

```bash
layerscope drift [root] [--base origin/main] [--format text|markdown|json] [--fail-on-growth] [--fail-on-loosening]
```

Compares the errors that the code has now with the [baseline](../guide/baseline) committed on the
base ref, and prints `adds 3, fixes 5`, the entries behind both, and the baseline size on the base
and now. A renamed file with accepted violations does not count as added and fixed when `drift`
follows the rename; see [Baseline](../guide/baseline#what-counts-as-the-same-finding) for the
limits. If git skips its rename check because of its rename limit, `drift` prints a note on stderr.
The JSON report does not change.

Only the rules that the current config sets to `error` count, on both sides. Warnings do not
count. Warnings do not fail `check`, so they can get to the base branch without a baseline entry.
`drift` does not analyze the code on the base. So:

- An error counts as added when the base baseline does not have it. This is also true for an error
  that was already on the base, for example when `check` fails on the base, or when the current
  config changes a rule from `warn` to `error`.
- An entry of the base baseline counts as fixed when the code does not have it now. This is also
  true for an entry that was fixed on the base without `--update-baseline`.
- If the current config sets a rule to `warn` or `off`, the entries of that rule do not count as
  added or fixed. `drift` lists this as a [looser config](#a-looser-config).

The baseline size counts all entries, warnings too. So it can change when `adds` and `fixes` do not.
A base without a baseline file counts as empty. Without `--baseline`, the `baseline` key of the
config in the working tree names the file. `drift` reads the same path on the base ref. If you
rename a baseline file in the root and git finds at least 50% of the file the same, `drift` reads
the file at its old path on the base ref. Otherwise, or when the file is outside the root, the base
ref has no file at the new path, and `drift` counts its baseline as empty.
The baseline file must be in the git repository. A baseline that is a symbolic link on the base ref
stops `drift` with an error. A baseline file that is not valid stops `drift` with an error, on the
base ref and in the working tree.

`--fail-on-growth` exits with 1 when the code has errors that the baseline at the base ref does not
have. The text report then ends with a line (red when colors are on) that says so, the markdown
report with two more paragraphs, and with `--format json` the line goes to stderr.

### A looser config

`drift` also compares the config on the base ref with the config now, so a change cannot hide its
own errors. When the config is looser, the text and markdown reports say so:

```text
adds 0, fixes 0 against main
Baseline: 1 → 1 (±0)

Config is looser, and hides 5 errors:
  allow      shop → admin
  allow      shared → shop
  rules      layer-cycle: error → off

Hidden:
  layers/shop/server/api/order-count.get.ts  layer-boundary getOrderStore → admin
  …
```

The config is compared after the preset is applied, so a preset that you write out as the same
lists is not a change. The order of a list does not matter. Names and globs are compared as text,
so a new entry is listed also when a wildcard already covers it. These changes are looser:

| Key           | Looser when                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------- |
| `allow`       | A layer may use more of another layer (not allowed → `only` → allowed), or it lost its list |
| `expose`      | A list has a new entry, or the list is gone                                                 |
| `overrides`   | A new entry                                                                                 |
| `overridable` | A new entry, also in a new list, or the list is gone                                        |
| `rules`       | A rule goes from `error` to `warn` or `off`, or from `warn` to `off`                        |
| `globals`     | A new entry                                                                                 |
| `ignore`      | A new entry                                                                                 |
| `typeImports` | From `check` to `ignore`                                                                    |

A deleted config file is compared as an empty config. A renamed config file is compared by its
content. When the base does not have the file of `--config`, `drift` uses the `layerscope.config.*`
file of the base. A new layer is not looser, but a new `allow` entry that names it is listed. A layer that
is gone is skipped. A base ref without a config has nothing to compare.

The hidden errors are the errors of the current code with the base config, without the errors with
the current config and without the entries of the base baseline. With `--format json`, the report
has `loosened` (a list with `key`, `layer`, `from`, `to`), `hidden` (entries as in `added`) and
`hides` (the number of hidden errors).

`drift` reads the base config from git and writes no file. It runs that config, as it runs the
config of the working tree. If the base config imports a file of the project, that file comes from
the working tree, and `drift` prints a note: the result may not be exact.

`drift` cannot compare the config when the options are in the `layerscope` key of `nuxt.config`
(git has no evaluated value for the base), or when the base config does not load. It prints a note.

`--fail-on-loosening` exits with 1 when the config is looser, also when this hides no error yet.
It exits with `2` when `drift` cannot compare the config. For options in `nuxt.config`, move them to
[`layerscope.config.ts`](./config) first, and turn the flag on after that change is in the base: the
change itself cannot be compared.

Also takes `--baseline`, `--config`, `--prepare` and `--source`. Exits `0`, or `1` with
`--fail-on-growth` when the code has growth or with `--fail-on-loosening` when the config is looser.
Exits `2` for a root that is not in a git work tree, an
unknown ref, git failing to list the renamed files, an invalid baseline, a baseline outside the git
repository, a baseline that is a symbolic link on the base ref, or `--fail-on-loosening` when the
config cannot be compared.

## `layerscope fix`

```bash
layerscope fix [root] (--dry-run | --apply) [options]
```

Prints, or with `--apply` makes, the file moves asked for by the [suggestions](./rules#suggestions)
on boundary findings. For each move it lists the explicit imports that the move breaks, with their
new specifier. Auto-imports and components need no update.

`fix` lists only the imports that must change. A relative specifier is listed with its new
specifier. An alias (such as `#layers/...` or `~~/...`) is listed as "update by hand". This is only
for an alias that points at a file that moves. An alias that points at the same file after the
move is not listed.

Findings that have no move are counted in one line. Run `layerscope check` to see them.

After `--apply`, run `layerscope check --prepare`. After `--dry-run`, make the moves and update the
imports yourself, then run `layerscope check --prepare`. The generated types still point at the old
files. `check` and `fix` do not check the imports in test files, `nuxt.config.*`, the Nuxt
`modules/` dir, files outside the layer source dirs, or files that match `ignore`. Update the
imports of moved files in them by hand. With `typeImports: 'ignore'`, type-only imports are not
listed either.

Baseline entries that name a moved file are counted in one line. A baseline key holds file paths. A
finding in a moved file, or a finding that points at a moved file, gets a new key after the move, so
its old entry no longer matches. A move that clears a finding makes its entry unused. `layer-cycle`
entries are not counted. Update these entries in the baseline file, or run
`layerscope check --update-baseline` if you want to accept all current findings. `fix` does not
change the baseline file.

`--apply` makes the steps in this order: it writes the new text of each file that has an import to
change, then it moves each file. A tracked file moves with `git mv`, so that git keeps its history.
It rewrites the relative imports in the importers and in the moved file. It does not change
aliases: they are listed to update by hand.

Before the first change, `--apply` makes these git checks:

- The root is in a git repository, and the git working tree of the repository has no changes and no
  untracked files.
- Git tracks each file to move and each file to edit, and none is marked assume-unchanged or
  skip-worktree.
- No file to move, file to edit or target path is in a git submodule, and no target path is in
  another git repository.
- Git can make each move of a tracked file. For example, git refuses a target outside a sparse
  checkout.

`--allow-dirty` skips these checks. With it, a file that git does not track, and a move that git
refuses because of a sparse checkout, use a plain rename. Another error of git, such as a lock,
stops the run with `--allow-dirty` too.

It also makes these checks, always:

- Each file to move is still a file.
- Each file to edit can be written and is UTF-8 text. It still has the old import at the place the
  plan says.
- No file to move or edit, and no target dir, has a symbolic link in its path or is outside the
  repository (when there is one).
- No file to move or edit has more than one hard link.
- No target path exists, no two moves have the same target, and no target differs only in letter
  case from another target or from a file in its folder.
- Each new specifier can be written in the quotes of the old one.

If a check fails, nothing is changed, and each reason is listed.

If a step fails (a write or a move), `--apply` stops. It prints the reason, what is done and what is not, and then tells
you to run `git status` and `git diff` and to use git to undo the changes. The check for a clean
tree is there so that `git status` and `git diff` show only the changes of `--apply`. With
`--allow-dirty`, git can also show changes from before, and it can miss some changes of `--apply`.
If the project is not in git, the lists are the only record of the changes.

Use `--dry-run` or `--apply`, not both and not none. `--dry-run` moves nothing. Findings that
the baseline accepts are skipped, as in `check`. Options: `--baseline`, `--config`, `--prepare`,
`--source`, `--verbose` and, with `--apply`, `--allow-dirty`.

## `layerscope layers`

```bash
layerscope layers [root] [options]
```

Lists the layers in the order that Nuxt gives, highest priority first: when two layers define the
same name, the first one wins. In the [example project](https://github.com/hamedniroomand/nuxt-layerscope/tree/main/examples/shop):

```text
Highest priority first: when two layers define the same name, the first one wins.

  #  layer   root           from     files  may use       exposes  replaces
  1  root    .              project      3  every layer   all      0
  2  shop    layers/shop    layers/      5  shared        all      0
  3  shared  layers/shared  layers/      3  nothing       all      0
  4  auth    layers/auth    layers/      4  shared        all      0
  5  admin   layers/admin   layers/      4  shared, auth  all      0

Preset: layered (base: shared)
```

| Column     | Meaning                                                                                                                      |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `#`        | The priority. `1` is the highest                                                                                             |
| `root`     | The layer root, relative to the project root                                                                                 |
| `from`     | `project`, `layers/` (in the `layers/` dir), `extends` (a local or workspace dir), `package` (in `node_modules`) or `remote` |
| `files`    | The files of the layer that `check` reads. `0` for a layer in `node_modules`                                                 |
| `may use`  | The [`allow`](./config#allow) list after the preset. `every layer` without a list, `nothing` for an empty one                |
| `exposes`  | The [`expose`](./config#expose) list: `all` without one                                                                      |
| `replaces` | The number of files of other layers that this layer overrides, as the `shadowed-*` rules see them. `-` without the registry  |

`replaces` also counts a file when its `shadowed-*` rule is off, or when `overrides` or
`overridable` accepts it. A remote layer is a git or other
remote `extends` source that `c12` cloned.

For server utils that Nitro auto-imports, the order in this list does not always say which file
wins: it depends on the Nuxt version. See
[`shadowed-auto-import`](./rules#shadowed-auto-import).

| Option              | Default               | Description                        |
| ------------------- | --------------------- | ---------------------------------- |
| `--format <format>` | `text`                | `text` or `json`                   |
| `--config <file>`   | `layerscope.config.*` | Config file, relative to the root  |
| `--prepare`         |                       | Run `nuxi prepare` first           |
| `--source <source>` | `auto`                | [Symbol source](#source)           |
| `--verbose`         |                       | Print where symbols were read from |

The command only reports: it exits `0`, or `2` for a config or input problem.

`--format json` gives the same data as the `layers` tool of the
[MCP server](../guide/coding-tools#mcp-server):

```json
{
  "layers": [
    {
      "priority": 2,
      "name": "shop",
      "root": "layers/shop",
      "from": "layers/",
      "files": 5,
      "refsIn": 2,
      "refsOut": 5,
      "allow": [{ "layer": "shared" }],
      "expose": null,
      "replaces": 0
    }
  ],
  "preset": { "name": "layered", "base": ["shared"] },
  "rules": { "layer-boundary": "error" }
}
```

`refsIn` and `refsOut` count the references that other layers make into the layer, and that the
layer makes into other layers. `allow`, `expose`, `preset` and `replaces` can be `null`. `rules`
has the severity of every rule; the example shows one.

## `layerscope symbols`

```bash
layerscope symbols [root] [options]
```

Lists the components and auto-imports that your layers have, so you can find one before you write
it again. In the [example project](https://github.com/hamedniroomand/nuxt-layerscope/tree/main/examples/shop):

```bash
layerscope symbols --search cart --from admin
```

```text
  useCart      auto-import  shop  not-allowed  2 uses  layers/shop/app/composables/useCart.ts
  CartSummary  component    shop  not-allowed  1 use   layers/shop/app/components/CartSummary.vue

2 symbols match. "admin" may use none of them.
```

- Only symbols that a layer owns are listed: components, auto-imports (app, server and shared),
  and with the registry also layouts and named middleware. Symbols of Nuxt, Vue and libraries are
  not listed. With `--source types`, there are no layouts and no middleware.
- A component with a `.client` and a `.server` file is one symbol with two files. An overridden
  symbol is listed with the file that Nuxt uses. A name that means another file in the app than in
  the server has a row for each file.
- `uses` is the number of places that [`why`](#layerscope-why) lists for the files of the row.
- A use of an [accepted override](./config#overrides-and-overridable) counts for the replaced
  file. With `--from`, the row then has the layer and the file that this use counts for, and the
  file that Nuxt runs is in `winners` (in text: `Nuxt runs ...`). Without `--from`, the row is the
  file that Nuxt runs, and `uses` counts these uses too.
- The allowed symbols come first, then the ones with more uses, then by name. Symbols that are not
  allowed are listed too: they exist, so do not write a copy.

| Option              | Default               | Description                                                                 |
| ------------------- | --------------------- | --------------------------------------------------------------------------- |
| `--search <text>`   |                       | Each word must be in the name or in the path, without case. No fuzzy search |
| `--from <from>`     |                       | A layer or a file that wants to use the symbols: adds a status              |
| `--kind <kind>`     |                       | `component`, `auto-import`, `layout` or `middleware`                        |
| `--allowed`         |                       | Leave out what `--from` may not use. Needs `--from`                         |
| `--limit <n>`       | `50`                  | The most symbols to list, from 1 to 500                                     |
| `--format <format>` | `text`                | `text` or `json`                                                            |
| `--config <file>`   | `layerscope.config.*` | Config file, relative to the root                                           |
| `--prepare`         |                       | Run `nuxi prepare` first                                                    |
| `--source <source>` | `auto`                | [Symbol source](#source)                                                    |
| `--verbose`         |                       | Print where symbols were read from                                          |

The `status` has the words and the rules of the `can_use` tool of the
[MCP server](../guide/coding-tools#mcp-server): `same-layer`, `unrestricted`, `allowed`,
`not-allowed` or `not-exposed`. A path in `--from` is relative to the current directory, and the
file does not have to exist yet. For a file, only the symbols of its context are listed: a page
does not get server utils. For a layer, `can_use` answers about the app symbol when the server has
another file with the same name.

`symbols` and `can_use` do not list server routes or pages, so they say nothing about a use by URL.
The [`layer-server-route`](./rules#layer-server-route) and [`layer-page`](./rules#layer-page) rules
of `check` report those.

The command only reports: it exits `0`, also without a match, or `2` for a config or input problem.

`--format json` gives the same data as the `symbols` tool. File paths are relative to the project
root. `from` and `mayUse` are `null` without `--from`, and then a symbol has no `status` and no
`allowed`:

```json
{
  "from": { "layer": "admin" },
  "symbols": [
    {
      "name": "useCart",
      "kind": "auto-import",
      "layer": "shop",
      "files": ["layers/shop/app/composables/useCart.ts"],
      "uses": 2,
      "status": "not-allowed",
      "allowed": false
    }
  ],
  "total": 1,
  "mayUse": 0,
  "omitted": 0
}
```

## `layerscope plan`

```bash
layerscope plan <layer> [root] [...files] [options]
```

Shows what happens if the files become the layer `<layer>` in `layers/<layer>`. It writes nothing.
See [Move a feature into a layer](../guide/move-a-feature).

```bash
layerscope plan cart app/components/cart app/composables/useCart.ts
```

- `files` are files, folders or globs, relative to the current directory. They can be in the project
  or in a layer, so the command can also split a layer. The first argument is the root when it is
  the folder of a Nuxt project.
- Each file keeps its path in the same kind of source folder. Nuxt 3 has no `app/` folder in a
  layer.
- A file gets no place when Nuxt would not find it in the new layer (an auto-import or a component
  from a folder that the layer does not scan), when it is not in a source folder, or when
  layerscope does not read it. The plan lists it under "Move by hand", with the reason. It still
  counts as a file of the new layer.
- "Imports to update" also lists the `~` and `@` imports of the moved files: in a layer they mean
  the folders of that layer.
- "Take these too" lists the files that only your files use, step by step. They are not part of the
  plan until you name them.
- The config block has the smallest `allow` and `expose` that pass after the move, also for the
  layers that you have. For these layers it shows only the keys that change. It can accept a dependency that `check` reports today, and the plan says so.
  It covers [`layer-boundary`](./rules#layer-boundary), [`layer-internal`](./rules#layer-internal),
  and [`layer-server-route`](./rules#layer-server-route) and [`layer-page`](./rules#layer-page) when
  they are on, not `layer-cycle`. For a use by URL, an entry is the path of the route file or page
  file in its layer.
- A use by URL is listed by its URL, such as `POST /api/cart`. It gives no import to update. A use
  that reaches a file that moves and a file that stays is left out: after the move, the URL reaches
  two layers and no rule reports it.
- When a moved file is an [intended override](./config#overrides-and-overridable), move its
  `overrides` entry to the new layer by hand. The plan lists the file under "Name conflicts".
- The plan ends with what it cannot see: files with dynamic imports, references that do not resolve,
  components chosen at runtime, and uses by `runtimeConfig` keys, `useNuxtApp().$x`, CSS and i18n
  keys. Asset paths in templates and styles, such as `~/assets/logo.png`, are not read either, and
  nor are URLs in a custom wrapper, `router.push()` or `<a href>`. Without the registry, no use by
  URL is seen. Test files are not read.

| Option              | Default               | Description                              |
| ------------------- | --------------------- | ---------------------------------------- |
| `--format <format>` | `text`                | `text` or [`json`](./output#plan-output) |
| `--config <file>`   | `layerscope.config.*` | Config file, relative to the root        |
| `--prepare`         |                       | Run `nuxi prepare` first                 |
| `--source <source>` | `auto`                | [Symbol source](#source)                 |
| `--verbose`         |                       | Print where symbols were read from       |

The command exits `0`. It exits `2` for a layer name that exists already or is not a folder name,
for a path that matches no file, for a file outside the project, and for a config or input problem.

## `layerscope affected`

```bash
layerscope affected [root] [...files] [options]
```

Lists the layers that a change touches, one name on each line, so a script can run only their
tests. A use counts also when it has no `import` line. It writes nothing.

```text
$ layerscope affected --since origin/main
root
shop
admin
```

`root` is first, then the other layers in their priority order, as
[`layers`](#layerscope-layers) lists them. stdout has only the names. Notes go to stderr. When
nothing changed, stdout is empty.

### The changes

The selection is the one of [`check`](#checking-some-files): `--changed` (the default),
`--since <ref>`, `--staged`, or files as arguments. Unlike `check`, all files count: CSS, JSON,
assets, tests and deleted files too. A rename counts for the old and the new path. The first
argument is the root when it is the folder of a Nuxt project.

A file that you name is taken as changed in every way, because layerscope does not know what
changed in it. A file that is deleted can be named too, when git knows it.

### Which layers are affected

- A layer that owns a changed file is **changed**. A file of the project that is in no layer counts
  for `root`.
- A layer that uses a changed layer is affected, directly or through other layers. The step is by
  layer, not by file: a test that runs with no need is better than one that is skipped by mistake.
  It counts every use that layerscope reads: auto-imports, components, layouts, route middleware,
  imports, type uses, [server routes](./rules#layer-server-route) and [pages](./rules#layer-page)
  by URL, and `nuxt.config` and local modules. A use of an
  [accepted override](./config#overrides-and-overridable) counts for both layers.
- `root` is in the list when anything changed, because the app is built from all layers.
- A file that is added or deleted can change which file wins for a name. Each layer that uses the
  name, or has a file with it, is affected. This covers components, auto-imports, layouts, route
  middleware, pages, server routes and public files. It covers a changed file that adds or removes
  an export too. For a server route or a page, each layer with a URL that the file can answer is
  affected.
- All layers are affected when one of these changes: `nuxt.config.*` or `app.config.*` in any
  layer, or a file that they import; `package.json`, the lockfile, `pnpm-workspace.yaml`,
  `.nuxtrc` or `.nuxtignore` of the project, also above the Nuxt root; a local module in
  `modules/`; a file of a layer folder that is gone.
- All layers are affected too when a default layout, a global route middleware, `app.vue`,
  `error.vue` or `app/router.options` changes, and when the names of an added or deleted file
  cannot be read (an `export * from` a package).
- A layer that renders a component chosen at runtime (`<component :is>`) can render any component,
  so it counts as a user of every layer that has one. A layer with a file that layerscope cannot
  read counts as a user of every layer.

The config and the baseline of layerscope change no part of the app, so they do not count. Files
outside the project that no layer owns do not count either, for example another app of a monorepo,
or a workspace package that is not a layer.

### What is not seen

layerscope does not see these uses, so test more than the list when your code depends on them:
`runtimeConfig` keys, `useNuxtApp().$x`, CSS classes, plugins (also server middleware and server
plugins), i18n keys, and the [uses by URL that are not checked](./rules#uses-by-url-that-are-not-checked),
such as a custom wrapper, `router.push()` or `<a href>`. Uses by URL need the
[Nuxt module](../guide/nuxt-module): without its registry, only a change of a route file or a page
reaches the layers that call it. Test files are not read, so a test that imports from another layer
adds no use. The same is true for files that match `ignore` and for layers installed as packages.
Git does not see a change of a remote layer.

### Options

| Option              | Default               | Description                                                   |
| ------------------- | --------------------- | ------------------------------------------------------------- |
| `--changed`         | yes                   | The files that changed since the default branch, and new ones |
| `--since <ref>`     |                       | The same, since the merge base with a git ref                 |
| `--staged`          |                       | The files staged for commit                                   |
| `--format <format>` | `text`                | `text` or [`json`](./output#affected-output)                  |
| `--config <file>`   | `layerscope.config.*` | Config file, relative to the root                             |
| `--prepare`         |                       | Run `nuxi prepare` first                                      |
| `--source <source>` | `auto`                | [Symbol source](#source)                                      |
| `--verbose`         |                       | Print where symbols were read from                            |

The command exits `0`, also with no change. It exits `2` for an unknown ref, for a file that is not
there and is not deleted in git, outside a git repository without files, and for a config or input
problem. In a shallow clone without a merge base, fetch the history
(`actions/checkout` with `fetch-depth: 0`) or pass `--since <ref>`. See
[Test only the affected layers](../guide/ci#test-only-the-affected-layers).

## `layerscope why`

```bash
layerscope why <symbol> [root] [options]
```

`symbol` is an auto-import (`useCart`), a component (`BaseButton`, `base-button`,
`LazyBaseButton`), an import specifier (`#layers/web/app/composables/useCart`), or a layout or
route middleware name (`shop`). See
[Explore dependencies](../guide/explore#trace-a-symbol-with-why). A use of a server route or a page
by URL is not listed.

| Option              | Default               | Description                        |
| ------------------- | --------------------- | ---------------------------------- |
| `--format <format>` | `text`                | `text` or `json`                   |
| `--config <file>`   | `layerscope.config.*` | Config file, relative to the root  |
| `--prepare`         |                       | Run `nuxi prepare` first           |
| `--source <source>` | `auto`                | Symbol source                      |
| `--verbose`         |                       | Print where symbols were read from |

## `layerscope graph`

```bash
layerscope graph [root] [options]
```

Dependencies between layers or between files inside layers; packages are left out. Edges that
break the layer rules are red, and an edge carrying several references is labelled with the count.

| Option              | Default   | Description                                                  |
| ------------------- | --------- | ------------------------------------------------------------ |
| `--format <format>` | `mermaid` | `mermaid`, `dot` or `json`                                   |
| `--by <level>`      | `layer`   | `layer`, or `file` for files grouped in a subgraph per layer |

Also takes `--config`, `--prepare`, `--source` and `--verbose`. Exits `0`.

```bash
layerscope graph > layers.mmd
layerscope graph --by file --format dot | dot -Tsvg > files.svg
```

## `layerscope mcp`

```bash
layerscope mcp [root] [options]
```

Starts an [MCP server](../guide/coding-tools#mcp-server) over stdio for coding assistants. It reads
JSON-RPC from stdin and writes only JSON-RPC to stdout; notes and errors go to stderr. It ends when
stdin closes or on `SIGINT` and `SIGTERM`, with exit code `0`.

| Option              | Default                                                   | Description                                                                                                               |
| ------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `--config <file>`   | `layerscope.config.*`                                     | Config file, relative to the root                                                                                         |
| `--prepare`         |                                                           | Run `nuxi prepare` once, before the server starts; it writes the generated `.nuxt` files                                  |
| `--source <source>` | `auto`                                                    | [Symbol source](#source): `auto`, `registry` or `types`                                                                   |
| `--baseline <file>` | `baseline` of the config, else `layerscope-baseline.json` | [Baseline](../guide/baseline) file, relative to the root. Overrides the [`baseline`](./config#baseline) key of the config |
| `--verbose`         |                                                           | Print where symbols were read from                                                                                        |

A problem with the project (a config error, a missing registry) does not stop the server: the
tool call that hits it returns the message, and the next call tries again.

## `layerscope unused`

```bash
layerscope unused [root] [options]
```

Components and auto-imports (app, server and shared) registered by the project's own layers that
nothing references. An explicit import of a file counts as using all of its exports. If any file
renders a component chosen at runtime (`<component :is>` bound to a value, `<NuxtIsland :name>`, and
`resolveComponent(x)` or `resolveDynamicComponent(x)` with a value that is not a fixed string),
unused components are marked "possibly used at runtime". `<NuxtIsland name="X">` counts as a use of
the island component `X`. A global component (in `components/global/`, with a `.global` suffix, or
in a dir registered as global) is marked "possibly used at runtime" when it is listed as unused: Vue
can render it by a name that is chosen at runtime. When the project uses Nuxt Content, every
component is marked, because a content file can use any component by its name. With
`--source types`, `unused` does not list island components (in `components/islands/` or with an
`.island.vue` suffix), because the .d.ts files do not have them. With `--source types`, a component
in a dir that a module or config registers as global is not marked, because the .d.ts files do not
have the global setting. Nuxt Content is found only when a `modules` list names it as the string
`'@nuxt/content'`.

`unused` does not count uses in test files, in files that match [`ignore`](./config#ignore), or in
layers installed as packages. Test files are `*.test.*`, `*.spec.*` and `__tests__/`. A file outside
the layer source dirs is not read when it is not in an extra auto-import or component dir and no
counted file imports it. `unused` also counts the uses in `nuxt.config.*`, in the Nuxt `modules/`
dir, in files of extra auto-import and component dirs, and in the project files that counted files
import. It also counts `typeof x` in a type, and `import type` when `typeImports` is `'ignore'`. The
text report has a line that names the uses that it does not count. `unused` does not list the
symbols of layers outside the project root that are not installed as packages, for example workspace
packages, because another app can use them. When such layers exist, a second line names them. When
the project uses Nuxt Content, one more line says that every component is marked "possibly used at
runtime".

After the symbols, it lists each file that it could not read in full. These are files with a parse
error, a template that layerscope does not read (a `lang` other than HTML, a `src` attribute, or an
expression that does not parse), an `import()` or `require()` with a path that is not a fixed
string, or an `import.meta.glob()`. `unused` can miss some uses in these files. When there are such
files, the report does not say that every symbol is referenced. The JSON report has the same data in
`blindSpots` (see [`unused` output](./output#unused-output)). The [explore
guide](../guide/explore#find-unused-code) lists every use that `unused` does not see.

`why` shows only the uses that `check` reads. A use that only `unused` counts, for example in
`nuxt.config.ts`, does not show in `why`.

| Option              | Default | Description      |
| ------------------- | ------- | ---------------- |
| `--format <format>` | `text`  | `text` or `json` |

Also takes `--config`, `--prepare`, `--source` and `--verbose`. Exits `0`.

## `--source`

| Value      | Behavior                                                                                                                                                        |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auto`     | The [module's registry](../guide/nuxt-module) when it exists and is current, otherwise the generated `.d.ts` files                                              |
| `registry` | The registry; exit `2` when it is missing, from an incompatible version, or from an older release that lacks data this release needs (run `nuxi prepare` again) |
| `types`    | The generated `.d.ts` files, even when a registry exists                                                                                                        |

## Exit codes

Every command works with flags only and never prompts, so it is safe in scripts, CI and for
[coding assistants](../guide/coding-tools).

| Code | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0`  | No errors (warnings do not fail), a baseline was written, `why` found the symbol, or `init`/`drift`/`fix`/`layers`/`symbols`/`plan`/`graph`/`unused` ran (`drift` without growth or a failed `--fail-on-loosening`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `1`  | `check`: an error finding is not in the baseline, or `--strict-baseline` and the baseline has fixed entries; `drift --fail-on-growth`: the code has errors that the baseline at the base ref does not have; `drift --fail-on-loosening`: the config is looser than at the base ref                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `2`  | Config or input problem: invalid config, unknown layer, missing or stale generated files, a component or auto-import dir that layerscope cannot open, a file that the generated types refer to that layerscope cannot reach, `why` found no use, invalid baseline file, a `drift` baseline that is outside the git repository or is a symbolic link on the base ref, a `drift` git error while it lists the renamed files, `drift --fail-on-loosening` when the config cannot be compared, `plan` with a layer name that is taken or a path that matches no file, empty `--baseline` value, a `--config` value that is empty, a number, missing or given more than once, a config file or a folder on its path that layerscope cannot read, a config file or a baseline file that layerscope cannot write, `--strict-baseline` with `--update-baseline` or `--watch`, a refused or stopped `fix --apply` |

## Output streams

The report goes to stdout. Everything else goes to stderr, prefixed with `layerscope:`, except the
stop report of `fix --apply`, which has no prefix. This is errors, notes (such as a rule that could
not run or a `nuxt.config` newer than the registry) and the `--verbose` line. Notes are printed
after the report, so they are the last thing on screen.
Redirecting stdout always gives a clean report:

```bash
layerscope check --format json > report.json
```
